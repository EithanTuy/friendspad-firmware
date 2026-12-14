// FriendsPad PCB5 | XIAO RA4M1 | Seeeduino:renesas_uno:XIAO_RA4M1 1.2.0
#include <Arduino.h>
#include <Wire.h>
#include <EEPROM.h>
#include "analog.h"
#include "boot.h"
#include "DataFlashBlockDevice.h"
#include "UsbPad.h"
#include "Display.h"
#include "Indicator.h"
#include "TapJournal.h"

static_assert(FLASH_BLOCK_SIZE==fp::TapJournal::BankBytes && FLASH_TOTAL_SIZE>=8192,"Unexpected data flash layout");
fp::Pad pad;
fp::Display screen;
fp::Indicator indicator;
fp::Output output;
fp::Console consolePort;
fp::LocalMenu localMenu;
struct BoardAdc {
  // The XIAO variant maps A0/P014 to AN009, A1/P000 to AN000 and A2/P001 to AN001.
  static constexpr unsigned Left=9,Right=0,Dial=1;
  struct Sample {int left=-1,right=-1,dial=-1;};
  bool ready=false;
  void begin() {
    constexpr uint16_t mask=(1u<<Left)|(1u<<Right)|(1u<<Dial);
    analogReadResolution(14);
    // Use the core-owned ADC controller. The first read configures the whole scan group.
    if(analogAddPinToGroup(A0)&&analogAddPinToGroup(A1)&&analogAddPinToGroup(A2)&&analogRead(A0)>=0)
      ready=(R_ADC0->ADANSA[0]&mask)==mask;
  }
  Sample read() const {
    if(!ready||R_ADC0->ADCSR_b.ADST)return {};
    analogStartScan();
    const uint32_t start=micros();
    while(R_ADC0->ADCSR_b.ADST)if(micros()-start>=100)return {};
    return {R_ADC0->ADDR[Left],R_ADC0->ADDR[Right],R_ADC0->ADDR[Dial]};
  }
} boardAdc;
struct JournalStorage {
  template<class T> void get(int address,T &record) {
    // Take one SDK data-flash read per record during USB startup.
    if(DataFlashBlockDevice::getInstance().read(&record,address,sizeof(record))!=FSP_SUCCESS)
      memset(static_cast<void*>(&record),0,sizeof record);
  }
  template<class T> void put(int address,const T &record) {EEPROM.put(address,record);}
} storage;
fp::Journal<JournalStorage> legacy(storage);
fp::FullJournal<JournalStorage> records(storage,pad.staging);

struct CounterFlash {
  static constexpr unsigned Size=fp::TapJournal::Banks*fp::TapJournal::BankBytes;
  static_assert(Size==fp::FullJournal<JournalStorage>::address(0),"Counter flash overlaps the profile journal");
  bool read(unsigned address,void *out,unsigned bytes) const {
    if(address>=Size||bytes>Size-address)return false;
    const auto *from=reinterpret_cast<const volatile uint8_t*>(uintptr_t(FLASH_BASE_ADDRESS)+address);
    auto *to=static_cast<uint8_t*>(out);
    for(unsigned i=0;i<bytes;++i)to[i]=from[i];
    return true;
  }
  bool program(unsigned address,const void *data,unsigned bytes) const {
    if(address>=Size||!bytes||bytes>Size-address)return false;
    return DataFlashBlockDevice::getInstance().program(data,address,bytes)==FSP_SUCCESS;
  }
  bool erase(unsigned address,unsigned bytes) const {
    if(address>=Size||address%fp::TapJournal::BankBytes||bytes!=fp::TapJournal::BankBytes)return false;
    return DataFlashBlockDevice::getInstance().erase(address,bytes)==FSP_SUCCESS;
  }
  bool recycle(unsigned bank) const {
    return fp::recycleTapBank(*this,bank,[]{
      if(records.slot>=0)return true;
      // Save the loaded legacy settings in the separate profile journal before
      // recycling a block that holds the newest legacy copy.
      fp::LabelRecord names;
      return records.save(pad.saved,pad.savedExt,names);
    });
  }
};

uint8_t readBootUsbOptions() {
  static bool loaded=false;
  if(!loaded){
    if(!records.load(pad.saved,pad.savedExt))legacy.load(pad.saved);
    loaded=true;
  }
  return pad.savedExt.usbOptions;
}
void waitBeforeUsb() {
  // Core startup has initialized the clocks, but the Arduino millisecond timer starts after USB.
  R_BSP_SoftwareDelay(500,BSP_DELAY_UNITS_MILLISECONDS);
}
struct Board {
  CounterFlash counterFlash;
  fp::TapJournal tapJournal;
  fp::TapSchedule tapSchedule;

  void loadTapCounts(fp::Pad &p){
    if(tapJournal.load(counterFlash)){
      p.totalTaps[0]=tapJournal.saved[0];p.totalTaps[1]=tapJournal.saved[1];
    }
  }
  void checkpoint(const fp::Pad &p,uint32_t now){
    tapSchedule.lastAttempt=now;
    tapJournal.save(counterFlash,p.totalTaps);
  }
  bool resetTapCounts(fp::Pad &p,uint32_t now){
    const uint32_t cleared[2]={};
    tapSchedule.lastAttempt=now;
    if(!tapJournal.save(counterFlash,cleared))return false;
    p.totalTaps[0]=p.totalTaps[1]=0;
    return true;
  }
  void pollTapCounts(const fp::Pad &p,const fp::Output &usb,uint32_t now){
    if(!tapJournal.loaded||!tapJournal.changed(p.totalTaps)||!p.ready)return;
    bool busy=p.hasRest||p.key[0].down||p.key[1].down;
    for(unsigned i=0;i<2;++i){
      busy|=p.raw[i]<16||p.raw[i]>fp::Full-16||p.cfg.travel(i,p.raw[i])>50;
    }
    if(usb.online){
      busy|=usb.count||usb.release||usb.batch.active||usb.testing||usb.lockAction.active()||usb.actions.runningScripts()||
            usb.pendingScriptLocks!=fp::UnknownLocks||usb.pointerPending||usb.radialPressQueued||usb.queuedRotation;
      for(const int movement:usb.movement)busy|=movement!=0;
      for(const auto &key:usb.actions.advanced)for(const auto &slot:key.slots)busy|=slot.program.id>=0;
    }
    if(tapSchedule.due(now,busy,tapJournal.needsErase(),p.outputPaused()))checkpoint(p,now);
  }
  int oled() const { return screen.addr; }
  bool readLabels(fp::LabelRecord &titles) { return records.readLabels(titles); }
  bool commit(const fp::Settings &s,const fp::Extended &e,fp::LabelRecord &titles) { return records.save(s,e,titles); }
  void bootloader() { checkpoint(pad,millis());goBootloader(); }
  void capture(fp::Capture &c) {
    for (int i=0;i<64;++i) {
      const auto sample=boardAdc.read();
      c.add(sample.left,sample.right);
      delay(1);
    }
  }
} board;

void setup() {
  boardAdc.begin();
  readBootUsbOptions();
  pad.activeHid=fp::enumeratedHid;
  pad.activeUsbDelay=fp::enumeratedWithDelay;
  pad.session(false,millis());
  board.loadTapCounts(pad);
  screen.begin();
  indicator.begin();
  pad.volume(boardAdc.read().dial,false);
}

void loop() {
  static fp::HallSampleClock clock;
  static uint32_t pot=0;
  uint32_t now=micros();
  if(clock.due(now,pad.fastHallSampling())){
    const auto sample=boardAdc.read();
    pad.sampleHall(sample.left,sample.right,now);
    if(now-pot>=2000){
      pot=now;
      pad.volume(sample.dial,tud_ready()&&!localMenu.guardDial());
    }
  }
  uint32_t ms=millis();
  consolePort.tick(pad,board,ms);
  localMenu.tick(pad,board,ms);
  output.tick(pad,millis());
  screen.tick(pad,millis(),micros(),&localMenu);
  indicator.tick(pad,ms);
  board.pollTapCounts(pad,output,ms);
}
