#pragma once
#include <Arduino.h>
#include "tusb.h"
#include "Protocol.h"
#include "Actions.h"
#include "LockAction.h"

#ifndef ARDUINO_XIAO_RA4M1
#error Select Seeed Studio XIAO RA4M1 under Seeed Renesas Board 1.2.0
#endif

namespace fp {
static constexpr uint8_t keyboardDescriptor[]={TUD_HID_REPORT_DESC_KEYBOARD(HID_REPORT_ID(1))};
static constexpr uint8_t consumerDescriptor[]={TUD_HID_REPORT_DESC_CONSUMER(HID_REPORT_ID(2))};
static constexpr uint8_t mouseDescriptor[]={TUD_HID_REPORT_DESC_MOUSE(HID_REPORT_ID(3))};
// Gamepad report 4: six signed axes, one nullable hat and 128 buttons.
static constexpr uint8_t gamepadDescriptor[]={
    0x05,0x01,0x09,0x05,0xa1,0x01,0x85,0x04,
    0x09,0x30,0x09,0x31,0x09,0x32,0x09,0x33,0x09,0x34,0x09,0x35,
    0x15,0x81,0x25,0x7f,0x75,0x08,0x95,0x06,0x81,0x02,
    0x09,0x39,0x15,0x01,0x25,0x08,0x75,0x08,0x95,0x01,0x81,0x42,
    0x05,0x09,0x19,0x01,0x2a,0x80,0x00,0x15,0x00,0x25,0x01,0x75,0x01,0x95,0x80,0x81,0x02,0xc0
};
// Absolute pointer report 5: 1 button byte and two 16-bit coordinates.
static constexpr uint8_t absoluteDescriptor[]={
    0x05,0x01,0x09,0x02,0xa1,0x01,0x85,0x05,0x09,0x01,0xa1,0x00,
    0x05,0x09,0x19,0x01,0x29,0x03,0x15,0x00,0x25,0x01,
    0x75,0x01,0x95,0x03,0x81,0x02,0x75,0x05,0x95,0x01,0x81,0x03,
    0x05,0x01,0x09,0x30,0x09,0x31,0x15,0x00,0x26,0xff,0x7f,
    0x75,0x10,0x95,0x02,0x81,0x02,0xc0,0xc0
};
// Radial controller report 6: one button and a signed 15-bit rotation in tenths of degrees.
static constexpr uint8_t radialDescriptor[]={
  0x05,0x01,0x09,0x0e,0xa1,0x01,0x85,0x06,
  0x05,0x0d,0x09,0x21,0xa1,0x00,
  0x05,0x09,0x09,0x01,0x15,0x00,0x25,0x01,0x75,0x01,0x95,0x01,0x81,0x02,
  0x05,0x01,0x09,0x37,0x16,0xf0,0xf1,0x26,0x10,0x0e,0x36,0xf0,0xf1,0x46,0x10,0x0e,
  0x55,0x0f,0x65,0x14,0x75,0x0f,0x95,0x01,0x81,0x06,0xc0,0xc0
};
static uint8_t hidDescriptor[sizeof(keyboardDescriptor)+sizeof(consumerDescriptor)+sizeof(mouseDescriptor)+
                             sizeof(gamepadDescriptor)+sizeof(absoluteDescriptor)+sizeof(radialDescriptor)]={};
static size_t hidDescriptorLength=0;
static uint8_t enumeratedHid=HidDefault;
static bool enumeratedWithDelay=false;

inline void buildHidDescriptor(uint8_t features) {
  enumeratedHid=features&HidOptional;
  hidDescriptorLength=0;
  const auto append=[](const uint8_t *source,size_t length){
    memcpy(hidDescriptor+hidDescriptorLength,source,length);
    hidDescriptorLength+=length;
  };
  append(keyboardDescriptor,sizeof(keyboardDescriptor));
  if(enumeratedHid&HidConsumer)append(consumerDescriptor,sizeof(consumerDescriptor));
  if(enumeratedHid&HidRelative)append(mouseDescriptor,sizeof(mouseDescriptor));
  if(enumeratedHid&HidGamepad)append(gamepadDescriptor,sizeof(gamepadDescriptor));
  if(enumeratedHid&HidAbsolute)append(absoluteDescriptor,sizeof(absoluteDescriptor));
  if(enumeratedHid&HidRadial)append(radialDescriptor,sizeof(radialDescriptor));
}
} // namespace fp

uint8_t* __USBGetHIDReport(size_t* size) {
  if(!fp::hidDescriptorLength)fp::buildHidDescriptor(fp::HidDefault);
  *size=fp::hidDescriptorLength;
  return fp::hidDescriptor;
}
extern uint8_t readBootUsbOptions();
extern void waitBeforeUsb();
extern void __SetupUSBDescriptor();
void configure_usb_mux() {
  // Seeed calls this hook before __SetupUSBDescriptor and tud_init. Commit the
  // report layout first, so the core advertises the matching descriptor length.
  const uint8_t options=readBootUsbOptions();
  fp::buildHidDescriptor(fp::enabledHid(options));
  fp::enumeratedWithDelay=(options&fp::UsbPowerOnDelay)!=0;
  if(fp::enumeratedWithDelay)waitBeforeUsb();
  __SetupUSBDescriptor();
  uint8_t *cfg=const_cast<uint8_t*>(tud_descriptor_configuration_cb(0));
  if (!cfg || cfg[0]!=9 || cfg[1]!=2) return;
  int end=cfg[2]+256*cfg[3];
  bool hid=false;
  for (int i=9;i+2<=end;) {
    uint8_t *d=cfg+i;
    if (d[0]<2 || i+d[0]>end) break;
    if (d[1]==4 && d[0]>=9) hid=d[5]==3;
    if (hid && d[1]==5 && d[0]>=7 && (d[2]&128) && (d[3]&3)==3) d[6]=1;
    i+=d[0];
  }
}

namespace fp {
static volatile uint8_t reportedLocks=UnknownLocks;
}

extern "C" void tud_hid_set_report_cb(uint8_t instance,uint8_t id,hid_report_type_t type,
                                      const uint8_t *data,uint16_t length) {
  // TinyUSB strips the report ID byte from SET_REPORT before invoking this callback.
  if(instance==0&&id==1&&type==HID_REPORT_TYPE_OUTPUT&&data&&length)
    fp::reportedLocks=data[0]&(fp::NumLockBit|fp::CapsLockBit|fp::ScrollLockBit);
}

namespace fp {
constexpr unsigned GamepadReportBytes=GamepadAxes+1+GamepadButtonBytes;
constexpr uint8_t HidKeyboard=1;
#ifdef CFG_TUD_HID_EP_BUFSIZE
static_assert(GamepadReportBytes+1<=CFG_TUD_HID_EP_BUFSIZE,"HID endpoint must hold a full gamepad report");
#endif
struct Output {
  uint8_t latest[8]={}, queue[8][8]={};
  uint8_t head=0,count=0;
  bool mute=true, online=false, release=false, testing=false;
  uint32_t when=0,lastReport=0;
  Actions actions;
  LockAction lockAction;
  uint8_t pendingScriptLocks=UnknownLocks;
  uint16_t heldMedia=0;
  uint8_t buttons=0;
  int16_t movement[MouseAxes]={};
  int8_t sayoMovement[MousePan]={};
  uint8_t lastPad[GamepadReportBytes]={};
  uint8_t lastAbsolute[5]={};
  bool absoluteActive=false, padReported=false;
  bool pointerPending=false;
  uint16_t pendingPointerX=0,pendingPointerY=0;
  bool radialPressed=false, radialPressQueued=false;
  int8_t queuedRotation=0;
  uint32_t radialDownAt=0;
  uint8_t nextReport=0;
  // A script update owns these bytes until the endpoint drains them. Later
  // changes go to the normal keyboard and motion queues.
  struct ReportBatch {
    uint8_t keys[8], gamepad[GamepadReportBytes], pointer[5];
    int16_t motion[MouseAxes];
    uint16_t media;
    uint8_t buttons, pending=0, priorKeys=0;
    int8_t rotation;
    bool active=false, absolute, radial;
    void clear(){active=false;pending=priorKeys=0;}
  } batch{};

  static void gamepadPacket(const HidState &state,uint8_t *data){
    memcpy(data,state.axes,GamepadAxes);
    data[GamepadAxes]=state.hat();
    memcpy(data+GamepadAxes+1,state.gamepad,GamepadButtonBytes);
  }
  void pointerPacket(const HidState &state,uint8_t *data) const {
    if(state.absolute||pointerPending){
      const uint16_t x=pointerPending?pendingPointerX:state.absoluteX;
      const uint16_t y=pointerPending?pendingPointerY:state.absoluteY;
      data[0]=state.absolute?state.absoluteButtons:0;
      data[1]=x;data[2]=x>>8;data[3]=y;data[4]=y>>8;
    }else{
      memcpy(data,lastAbsolute,sizeof(lastAbsolute));data[0]=0;
    }
  }
  static bool sendRadial(int steps,bool pressed){
    const uint16_t packed=uint16_t(steps*100)|unsigned(pressed); // Five degrees per step.
    const uint8_t data[]={uint8_t(packed),uint8_t(packed>>8)};
    return tud_hid_report(6,data,sizeof(data));
  }
  void captureReports(const HidState &state,Pad &p,bool endpointReady,uint32_t ms){
    const bool force=state.reportRequest==AllReports;
    const unsigned enabled=state.reportRequest==KeyboardReports?0:p.activeHid&HidOptional;
    batch.pending=force?(HidKeyboard|enabled):0;
    batch.priorKeys=count;
    if(force||memcmp(state.keys,latest,8)){
      batch.pending|=HidKeyboard;
      memcpy(batch.keys,state.keys,8);
      memcpy(latest,state.keys,8);
    }
    if(enabled&HidConsumer){
      const auto *repeat=actions.mediaRepeat(ms);
      batch.media=repeat&&repeat->keyboard.stage!=KeyboardPattern::MediaWaiting?heldMedia:state.media;
      if(batch.media!=heldMedia||(release&&batch.media))batch.pending|=HidConsumer;
    }
    if(enabled&HidRelative){
      batch.buttons=state.buttons;
      if(batch.buttons!=buttons)batch.pending|=HidRelative;
      for(unsigned i=0;i<MouseAxes;++i){
        batch.motion[i]=pendingMotion(i);
        if(batch.motion[i])batch.pending|=HidRelative;
      }
      clearMotion();
    }
    if(enabled&HidGamepad){
      gamepadPacket(state,batch.gamepad);
      if(!padReported||memcmp(batch.gamepad,lastPad,sizeof(lastPad)))batch.pending|=HidGamepad;
    }
    if(enabled&HidAbsolute){
      batch.absolute=state.absolute;
      pointerPacket(state,batch.pointer);
      if(pointerPending||batch.absolute!=absoluteActive||memcmp(batch.pointer,lastAbsolute,sizeof(lastAbsolute)))
        batch.pending|=HidAbsolute;
      pointerPending=false;
    }
    if(enabled&HidRadial){
      batch.radial=state.radialButton||radialPressQueued;
      const int knob=p.dial.pending;
      const int rotation=limit(queuedRotation,-72-knob,72-knob);
      batch.rotation=knob+rotation;
      if(batch.radial!=radialPressed||batch.rotation)batch.pending|=HidRadial;
      p.dial.pending-=knob;queuedRotation-=rotation;radialPressQueued=false;
    }
    batch.active=batch.pending||batch.priorKeys||release||!endpointReady;
  }
  void sendBatch(uint32_t ms){
    uint8_t feature=0;
    if(batch.pending&HidKeyboard){
      if(!tud_hid_report(1,batch.keys,sizeof(batch.keys)))return;
      feature=HidKeyboard;
    }else if(batch.pending&HidConsumer){
      if(!tud_hid_report(2,&batch.media,2))return;
      heldMedia=batch.media;feature=HidConsumer;
    }else if(batch.pending&HidRelative){
      uint8_t data[1+MouseAxes]={batch.buttons};
      for(unsigned i=0;i<MouseAxes;++i)data[i+1]=uint8_t(limit(batch.motion[i],-127,127));
      if(!tud_hid_report(3,data,sizeof(data)))return;
      buttons=batch.buttons;feature=HidRelative;
      for(unsigned i=0;i<MouseAxes;++i){
        batch.motion[i]-=signedDelta(data[i+1]);
        if(batch.motion[i])feature=0;
      }
    }else if(batch.pending&HidGamepad){
      if(!tud_hid_report(4,batch.gamepad,sizeof(batch.gamepad)))return;
      memcpy(lastPad,batch.gamepad,sizeof(lastPad));padReported=true;feature=HidGamepad;
    }else if(batch.pending&HidAbsolute){
      if(!tud_hid_report(5,batch.pointer,sizeof(batch.pointer)))return;
      memcpy(lastAbsolute,batch.pointer,sizeof(lastAbsolute));absoluteActive=batch.absolute;feature=HidAbsolute;
    }else if(batch.pending&HidRadial){
      if(!batch.radial&&radialPressed&&ms-radialDownAt<24)return;
      if(!sendRadial(batch.rotation,batch.radial))return;
      if(batch.radial&&!radialPressed)radialDownAt=ms;
      radialPressed=batch.radial;feature=HidRadial;
    }else return;
    batch.pending&=~feature;
    lastReport=ms;
  }

  int pendingMotion(unsigned axis) const {
    return movement[axis]+(axis<MousePan?sayoMovement[axis]:0);
  }
  void clearMotion(){
    memset(movement,0,sizeof movement);
    memset(sayoMovement,0,sizeof sayoMovement);
  }
  bool sendOtherReport(const HidState &state,Pad &p,uint32_t ms) {
    for(unsigned tried=0;tried<5;++tried){
      const unsigned report=(nextReport+tried)%5;
      switch(report){
        case 0:{
          if(!(p.activeHid&HidRelative))continue;
          uint8_t data[1+MouseAxes]={state.buttons};
          bool pending=buttons!=state.buttons;
          for(unsigned i=0;i<MouseAxes;++i){
            data[i+1]=uint8_t(limit(pendingMotion(i),-127,127));
            pending|=data[i+1]!=0;
          }
          if(!pending){clearMotion();continue;}
          if(!tud_hid_report(3,data,sizeof(data)))return true;
          buttons=state.buttons;
          for(unsigned i=0;i<MouseAxes;++i)movement[i]=pendingMotion(i)-signedDelta(data[i+1]);
          memset(sayoMovement,0,sizeof sayoMovement);
          break;
        }
        case 1:{
          if(!(p.activeHid&HidConsumer))continue;
          auto *repeat=actions.mediaRepeat(ms);
          if(repeat&&(!state.media||repeat->keyboard.stage!=KeyboardPattern::MediaWaiting)){
            auto &pulse=repeat->keyboard;
            if(!pulse.mediaReady(repeat->action.mods,ms))continue;
            // Finish each USB edge before advancing the pulse timer or count.
            const bool clearExisting=pulse.stage==KeyboardPattern::MediaWaiting&&heldMedia;
            const uint16_t usage=(clearExisting||pulse.stage==KeyboardPattern::MediaPressed)?0:MediaUsages[repeat->action.code];
            if(!tud_hid_report(2,&usage,2))return true;
            heldMedia=usage;
            if(!clearExisting)pulse.mediaSent(ms);
            break;
          }
          if(heldMedia!=state.media){
            if(!tud_hid_report(2,&state.media,2))return true;
            heldMedia=state.media;
          }else{
            if(mute||heldMedia||(p.activeHid&HidRadial)||!p.dial.pending||ms-when<14)continue;
            const int direction=p.dial.pending>0?1:-1;
            const uint16_t usage=MediaUsages[direction>0?p.ext.mediaUp:p.ext.mediaDown];
            if(usage&&!tud_hid_report(2,&usage,2))return true;
            when=ms;p.dial.pending-=direction;
            if(!usage)continue;
            release=true;
          }
          break;
        }
        case 2:{
          if(!(p.activeHid&HidAbsolute))continue;
          uint8_t data[5];
          pointerPacket(state,data);
          if(!pointerPending&&absoluteActive==state.absolute&&!memcmp(data,lastAbsolute,sizeof(data)))continue;
          if(!tud_hid_report(5,data,sizeof(data)))return true;
          memcpy(lastAbsolute,data,sizeof(data));absoluteActive=state.absolute;pointerPending=false;
          break;
        }
        case 3:{
          if(!(p.activeHid&HidGamepad))continue;
          uint8_t data[GamepadReportBytes];
          gamepadPacket(state,data);
          if(padReported&&!memcmp(data,lastPad,sizeof(data)))continue;
          if(!tud_hid_report(4,data,sizeof(data)))return true;
          memcpy(lastPad,data,sizeof(data));padReported=true;
          break;
        }
        case 4:{
          if(!(p.activeHid&HidRadial))continue;
          const bool pressed=(!mute||testing)&&(state.radialButton||radialPressQueued||(radialPressed&&ms-radialDownAt<24));
          const int knob=mute?0:p.dial.pending;
          const int script=limit(queuedRotation,-72-knob,72-knob);
          const int steps=knob+script;
          if(!steps&&pressed==radialPressed){p.dial.pending-=knob;queuedRotation-=script;continue;}
          if(!sendRadial(steps,pressed))return true;
          p.dial.pending-=knob;queuedRotation-=script;
          if(pressed&&!radialPressed)radialDownAt=ms;
          radialPressed=pressed;radialPressQueued=false;
          break;
        }
      }
      nextReport=(report+1)%5;
      lastReport=ms;
      return true;
    }
    return false;
  }

  HidState testSequence(Pad &p,uint32_t ms){
    HidState state;
    auto &test=p.sequenceTest;
    auto &program=actions.programs[test.key];
    auto &threads=actions.threads;
    actions.scriptGlobals.threads=&threads;
    const auto &profile=p.staging.extra;
    const bool down=p.key[test.key].down;
    const uint32_t presses=p.key[0].taps+p.key[1].taps;
    const bool lockBusy=lockAction.active()||pendingScriptLocks!=UnknownLocks;
    if(test.stage==SequenceTest::Queued){
      const auto &first=profile.step(test.slot,0);
      if(ms-test.since<SequenceTest::FocusDelay||lockBusy||
         (!down&&first.key==ScriptMode&&first.mods==2))return state;
      const auto &binding=profile.maps[test.layer][test.key];
      ScriptArguments args;
      if(binding.mode==SequenceWithParameters&&binding.sequence==test.slot)
        args={{binding.code,binding.mods,binding.extraCode,binding.extraMods}};
      program.start(test.slot,ms,presses,args,&actions.scriptGlobals,test.key);
      test.stage=SequenceTest::Running;
    }
    if(!actions.runningScripts()){
      if(!lockBusy&&!batch.active&&!count)test.stage=SequenceTest::Finished;
      return state;
    }
    ScriptKeyboard keyboard{actions.mode,-1};
    keyboard.active=actions.runningScripts();
    for(unsigned i=0;i<2;++i){
      auto &current=actions.programs[i];
      if(current.id<0||(keyboard.stops&(1u<<i)))continue;
      const bool held=p.key[i].down;
      if(lockBusy||keyboard.lockTarget!=UnknownLocks){
        if(current.momentaryReleased(profile,held))current.stop(&actions.scriptGlobals);
        else {current.publish(state);threads.publish(current,state);}
        continue;
      }
      const bool programMayCompose=!state.composing&&!actions.programs[i^1].composing();
      const ScriptInput input{presses,held,p.hostLocks,&actions.scriptGlobals,batch.active,
        nullptr,&keyboard,!current.composing()&&!threads.composing()&&!state.composing,&p,i};
      current.read(profile,state,ms,held,programMayCompose&&!threads.composing(),input);
      threads.run(profile,current,state,ms,held,programMayCompose,input);
    }
    actions.applyScriptKeyControls(profile,keyboard,ms,presses);
    state.scriptLocks=keyboard.lockTarget;
    state.textReport();
    return state;
  }

  void tick(Pad &p,uint32_t ms) {
    if (!tud_ready()) {
      p.scriptLight=NoScriptLight;
      if(p.sequenceTest.active())p.sequenceTest.stage=SequenceTest::Stopped;
      if (online) p.resetKeys();
      if(p.oneShot.stage!=OneShot::Empty)p.oneShot.clear();
      lockAction.cancel(ms);
      pendingScriptLocks=UnknownLocks;
      batch.clear();
      if(!tud_mounted()){
        reportedLocks=p.hostLocks=UnknownLocks;
        if(lockAction.active())p.lockResult=LockCancelled;
        lockAction=LockAction{};
        radialPressed=false;radialPressQueued=false;
      }
      online=false;
      return;
    }
    p.hostLocks=reportedLocks;
    const bool testActive=p.editing&&p.sequenceTest.active();
    if (!online) {p.resetKeys();padReported=false;}  // A key may have moved while the PC was asleep.
    if (!online || mute!=p.outputPaused() || testing!=testActive) {
      if(testing&&!testActive)p.resetKeys();
      online=true;
      mute=p.outputPaused();
      const bool cancellingTest=testing&&!testActive;
      testing=testActive;
      if(mute)lockAction.cancel(ms);
      // Forget pending presses and send a complete neutral report on each transition.
      p.dial.sync();
      head=0; count=1;
      batch.clear();
      pendingScriptLocks=UnknownLocks;
      memset(latest,0,8);
      memset(queue,0,8);
      release=(p.activeHid&HidConsumer)!=0;
      radialPressQueued=false;
      queuedRotation=0;pointerPending=false;
      if(cancellingTest)radialDownAt=ms-24;
      actions.reset(testing?p.sequenceTest.layer:p.ext.layerBoot);
      clearMotion();
    }
    const bool endpointReady=tud_hid_ready();
    if(batch.active&&!batch.pending&&!batch.priorKeys&&!release&&endpointReady)batch.clear();
    if(pendingScriptLocks!=UnknownLocks&&!lockAction.active()&&!batch.active&&!count&&endpointReady&&
       p.oneShot.stage!=OneShot::Armed){
      if(pendingScriptLocks==p.hostLocks)p.lockResult=LockCompleted;
      else{
        lockAction.startStatus(pendingScriptLocks,ms);
        p.lockResult=LockUnused;
        memset(latest,0,sizeof(latest));
      }
      pendingScriptLocks=UnknownLocks;
    }
    HidState state;
    uint8_t secretReport[8]={};
    const unsigned physical=(p.key[0].down?1u:0u)|(p.key[1].down?2u:0u);
    if(p.oneShot.expired(ms)&&mute)p.oneShot.clear();
    const bool armed=p.oneShot.stage==OneShot::Armed;
    const auto web=(!mute&&!testing&&!lockAction.active())?
      p.oneShot.webOutput(physical,ms,secretReport):OneShot::WebIdle;
    if(testing)state=testSequence(p,ms);
    else if(web!=OneShot::WebIdle){
      if(armed){
        actions.cancelPrograms();batch.clear();pendingScriptLocks=UnknownLocks;
        head=count=0;clearMotion();
        queuedRotation=0;radialPressQueued=pointerPending=false;
      }
      p.dial.sync();
    }else if(!mute && !lockAction.active() && p.oneShot.output(physical,ms,secretReport)){
      // An interrupted macro must not resume after a vault entry finishes.
      if(armed){actions.cancelPrograms();batch.clear();pendingScriptLocks=UnknownLocks;}
      if(p.hostLocks!=UnknownLocks&&(p.hostLocks&CapsLockBit))p.oneShot.adjustCapsLock(secretReport);
      memcpy(state.keys,secretReport,8);
    }else state=actions.tick(p,ms,lockAction.active()||pendingScriptLocks!=UnknownLocks,batch.active);
    p.playLayer=actions.layer();
    for(unsigned i=0;i<state.deviceCount;++i)p.control(state.deviceActions[i]);
    if(state.requestsLocks){
      actions.cancelPrograms();
      pendingScriptLocks=UnknownLocks;
      lockAction.start(state.lockMapping,ms);
      head=count=0;
      batch.clear();
      memset(latest,0,sizeof(latest));
    }else if(state.scriptLocks!=UnknownLocks)pendingScriptLocks=state.scriptLocks;
    p.scriptLight=actions.scriptGlobals.light.color;
    const bool locksBusy=lockAction.active();
    if(p.activeHid&HidRadial){
      const bool pressInBatch=batch.active&&(batch.pending&HidRadial)&&batch.radial;
      if(state.radialButton&&!radialPressed&&!pressInBatch)radialPressQueued=true;
      queuedRotation=limit(queuedRotation+state.radialSteps,-72,72);
    }
    if((p.activeHid&HidAbsolute)&&state.scriptAbsolute){
      pointerPending=true;pendingPointerX=state.absoluteX;pendingPointerY=state.absoluteY;
    }
    if(p.activeHid&HidRelative){
      for(unsigned i=0;i<MouseAxes;++i)movement[i]=limit(movement[i]+state.motion[i],-508,508);
      // Stock travel replaces an unsent delta on its axis as another one arrives.
      for(unsigned i=0;i<MousePan;++i)if(state.sayoMotion[i])sayoMovement[i]=state.sayoMotion[i];
    }
    if(!locksBusy&&!batch.active&&state.reportRequest!=NoReportRequest)captureReports(state,p,endpointReady,ms);
    else if(web==OneShot::WebIdle&&!locksBusy&&memcmp(state.keys,latest,8)) {
      memcpy(latest,state.keys,8);
      if (count==8) { head=0; count=0; batch.priorKeys=0; }
      memcpy(queue[(head+count)%8],state.keys,8);
      ++count;
    }
    if (!endpointReady || ms-lastReport<p.playbackProfile().reportDelay) return;
    if(web==OneShot::WebReport){
      if(p.hostLocks!=UnknownLocks&&(p.hostLocks&CapsLockBit))p.oneShot.adjustCapsLock(secretReport);
      // Advance only after USB takes this report so Enter follows every URL character.
      if(tud_hid_report(1,secretReport,sizeof secretReport)){
        p.oneShot.webSent(ms);lastReport=ms;
        memcpy(latest,secretReport,sizeof latest);
      }
      return;
    }
    if(locksBusy){
      const bool sent=lockAction.tick(ms,p.hostLocks,[&](uint8_t code,uint8_t mods){
        HidState report;
        report.key(code,mods);
        if(!tud_hid_report(1,report.keys,sizeof(report.keys)))return false;
        lastReport=ms;
        return true;
      });
      if(!lockAction.active())p.lockResult=lockAction.result;
      if(sent)return;
    }
    if (!locksBusy && count && (!batch.active||batch.priorKeys)) {
      if (tud_hid_report(1,queue[head],8)) {
        head=(head+1)%8;
        --count;
        if(batch.priorKeys)--batch.priorKeys;
        lastReport=ms;
      }
    } else if (release) {
      uint16_t none=0;
      if (tud_hid_report(2,&none,2)) {release=false;heldMedia=0;lastReport=ms;}
    } else if(batch.active) {
      sendBatch(ms);
    } else {
      sendOtherReport(state,p,ms);
    }
  }
};

struct Console {
  Line line;
  char reply[Packet]={};
  bool opened=false;
  template<class IO> void tick(Pad &p, IO &hw, uint32_t ms) {
    bool online=tud_cdc_connected();
    p.watch(ms,online);
    if (!online) {
      if (opened) { line=Line{}; reply[0]=0; opened=false; }
      return;
    }
    opened=true;
    for (int n=0;n<64 && !reply[0] && tud_cdc_available();++n) {
      int c=tud_cdc_read_char();
      if (c>=0 && line.feed(c)) {
        command(p,hw,line.data,reply,ms);
        if(!strncmp(line.data,"FP1 V",5)){
          volatile char *data=line.data;
          for(unsigned i=0;i<Packet;++i)data[i]=0;
        }
      }
    }
    if (*reply) {
      size_t len=strlen(reply);
      if (tud_cdc_write_available()>=len) {
        size_t sent=tud_cdc_write(reply,len);
        tud_cdc_write_flush();
        memmove(reply,reply+sent,len-sent+1);
      }
    }
  }
};
} // namespace fp
