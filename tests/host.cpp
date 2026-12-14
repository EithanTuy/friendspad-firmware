#include "../FriendsPad/UsbPad.h"
#include "../FriendsPad/Display.h"
#include "../FriendsPad/Indicator.h"
#include "../FriendsPad/TapJournal.h"
#include <assert.h>
#include <stdlib.h>
#ifdef NDEBUG
#error Compile the host tests with assertions enabled.
#endif
using namespace fp;

struct Flash {
  Record cells[2]={};
  bool fail=false;
  unsigned writes=0;
  void get(int n,Record &r) { assert(n==0 || n==1024); r=cells[n/1024]; }
  void put(int n,const Record &r) {
    assert(n==0 || n==1024);
    cells[n/1024]=r;
    if (fail) cells[n/1024].crc^=1;
    ++writes;
  }
};
struct Device {
  Pad p;
  Flash data;
  Journal<Flash> flash{data};
  Extended savedExt;
  LabelRecord savedLabels;
  uint32_t savedTaps[2]={};
  bool countWriteFailed=false;
  bool bootRequested=false;
  int oledAddress=60;
  int x=8200,y=8100,kn=7330;
  uint32_t ms=100;
  char out[Packet]={};
  void boot() {
    p=Pad{};
    flash.load(p.saved);
    p.savedExt=savedExt;
    p.totalTaps[0]=savedTaps[0];p.totalTaps[1]=savedTaps[1];
    p.activeHid=enabledHid(savedExt.usbOptions);
    p.activeUsbDelay=(savedExt.usbOptions&UsbPowerOnDelay)!=0;
    p.session(false,ms);
  }
  int oled() const { return oledAddress; }
  void bootloader(){bootRequested=true;}
  bool resetTapCounts(Pad &pad,uint32_t){
    if(countWriteFailed)return false;
    savedTaps[0]=savedTaps[1]=pad.totalTaps[0]=pad.totalTaps[1]=0;
    return true;
  }
  void capture(Capture& c) {
    for (int i=0;i<64;++i) c.add(x+(i%3)-1,y+1-(i%3));
  }
  bool readLabels(LabelRecord &titles){titles=savedLabels;return true;}
  bool commit(const Settings &s,const Extended &e,LabelRecord &titles) {
    if(!flash.save(s))return false;
    savedExt=e;
    savedLabels=titles;
    return true;
  }
  void step() {
    p.watch(ms,true);
    for(int i=0;i<30;++i) {
      p.sampleHall(x,y,ms*1000+unsigned(i)*1000/30);
      p.volume(kn,true);
    }
    ++ms;
  }
  const char *run(const char *s) {
    step();
    command(p,*this,s,out,ms);
    return out;
  }
  void expect(const char* s,const char* reply) {
    if (strncmp(run(s),reply,strlen(reply))) {
      fprintf(stderr,"Request %s expected %s, received %s",s,reply,out);
      abort();
    }
  }
};

void check() {
  Device d;
  d.boot();
  assert(!d.p.ready);
  d.expect("FP1 GET","FP1 ERR EXPIRED");
  d.expect("FP1 OPEN","FP1 READY");
  d.expect("FP1 SAVE","FP1 ERR CALIBRATE");
  d.expect("FP1 SET 1 2","FP1 ERR RANGE");
  d.expect("FP1 SET 29 25 8 8 29 25 8 8 0 70 0 0","FP1 ERR RANGE");
  d.expect("FP1 SET 29 25 8 256 27 25 8 8 0 70 0 0","FP1 ERR RANGE");
  d.expect("FP1 SET 29 25 8 8 27 25 8 8 0 70 0 0 x","FP1 ERR RANGE");
  d.expect("FP1 SET 29 25 8 0 27 25 8 8 0 70 0 0","FP1 ERR RANGE");
  d.expect("FP1 DOWN","FP1 ERR REST_FIRST");
  d.x=0; d.expect("FP1 REST","FP1 ERR RAIL");
  d.x=8200; d.expect("FP1 REST","FP1 OK");
  d.expect("FP1 DOWN","FP1 ERR SHORT_L");
  d.x=10200; d.expect("FP1 DOWN","FP1 ERR SHORT_R");
  d.y=6100; d.expect("FP1 DOWN","FP1 CFG");
  assert(d.p.ready);
  d.expect("FP1 SAVE","FP1 CFG");
  d.expect("FP1 SAVE","FP1 CFG"); assert(d.data.writes==1);
  d.expect("FP1 PLAY","FP1 OK");
  d.step();
  assert(!d.p.key[0].down && !d.p.key[1].down);
  d.x=8200; d.y=8100; d.step();
  d.x=9800; d.y=6500; d.step();
  uint8_t kb[8]; d.p.keyboard(kb);
  assert(kb[2]==29 && kb[3]==27);
  d.x=9650; d.step(); assert(d.p.key[0].down);
  d.x=9640; d.step(); assert(!d.p.key[0].down && d.p.key[1].down);
  d.x=8440; d.step(); d.x=8600; d.step(); assert(d.p.key[0].down);
  d.x=8200; d.step(); d.x=8610; d.step(); assert(!d.p.key[0].down);
  d.expect("FP1 OPEN","FP1 READY"); d.p.keyboard(kb); assert(!kb[0] && !kb[2]);
  d.expect("FP1 SET 225 25 0 0 82 25 8 8 1 35 1 2","FP1 OK");
  d.expect("FP1 SAVE","FP1 CFG");
  assert(d.data.writes==2);
  d.boot(); assert(d.p.ready && d.p.cfg.v[0]==225 && d.p.cfg.v[11]==2);
  d.x=8200; d.y=8100; d.step(); d.x=8700; d.y=6700; d.step();
  d.p.keyboard(kb); assert(kb[0]==2 && kb[2]==82 && !kb[3]);
  d.x=8630; d.step(); assert(d.p.key[0].down);
  d.x=8620; d.step(); assert(!d.p.key[0].down);
  d.x=0; d.step(); assert(!d.p.key[0].armed);
  d.data.cells[1].settings.v[0]^=1;
  d.boot(); assert(d.p.cfg.v[0]==29);
  d.data.fail=true;
  d.expect("FP1 OPEN","FP1 READY");
  d.expect("FP1 SET 4 20 7 7 5 20 7 7 1 0 0 1","FP1 OK");
  d.expect("FP1 SAVE","FP1 ERR FLASH");
  d.p.watch(d.ms+Lease,true); assert(!d.p.editing && d.p.cfg.v[0]==29);
  d.p.session(true,0xfffffff0u);
  d.p.watch(55,true); assert(d.p.editing);
  d.p.watch(65,false); assert(!d.p.editing);
  d.boot(); assert(d.p.cfg.v[0]==29);
  Capture noisy;
  for(int i=0;i<64;++i) noisy.add(7900+i*10,8000);
  assert(!strcmp(noisy.check(),"UNSTABLE"));
  Line line;
  for (int i=0;i<300;++i) line.feed('A');
  assert(!line.feed('\n')); line.feed('B'); line.feed('\r');
  assert(line.feed('\n') && !strcmp(line.data,"B"));
  Dial v;
  v.tick(0,false); assert(v.pending==0);
  for(int i=1;i<=Full;++i) v.tick(i,false);
  assert(v.pending==50);
  v.tick(0,false); assert(!v.pending);
  v.sync(); v.tick(0,true); v.tick(Full,true); assert(v.pending==-50);
  v.sync(); for(int i=0;i<500;++i) v.tick(8180+(i%20),false);
  assert(!v.pending);
  configure_usb_mux(); assert(testDescriptor[49]==1 && testDescriptor[24]==10);
  Output o;
  d.x=8200; d.y=8100; o.tick(d.p,100); d.step(); o.tick(d.p,101);
  hidFree=false; d.x=9800; d.step(); o.tick(d.p,102); d.x=8200; d.step(); o.tick(d.p,103);
  hidFree=true; o.tick(d.p,104); assert(lastID==1 && lastHid[2]==29);
  o.tick(d.p,105); assert(lastID==1 && lastHid[2]==0);
  d.p.dial.pending=2; o.tick(d.p,110); assert(lastID==2 && lastHid[0]==0xe9);
  o.tick(d.p,111); assert(lastHid[0]==0 && d.p.dial.pending==1);
  hidOnline=false;o.tick(d.p,112);d.step();d.x=9800;d.step();
  hidOnline=true;o.tick(d.p,113);d.step();assert(!d.p.key[0].armed && !d.p.key[0].down);
  d.x=8200; d.step(); assert(d.p.key[0].armed);
  d.p.session(true,114); o.tick(d.p,114); assert(!d.p.dial.pending && lastID==1 && !lastHid[2]);
  Display panel;
  panel.begin();assert(panel.addr==0x3d && Wire.speed==400000 && Wire.writes==2);
  for (unsigned i=1;i<220;++i) panel.tick(d.p,i,i*1000);
  assert(!memcmp(panel.pix,panel.sent,1024));
  d.p.cfg.v[8]=1; d.p.cfg.v[9]=0; panel.tick(d.p,222,222000);
  assert(Wire.payload[1]==0xa1 && Wire.payload[2]==0xc8 && Wire.payload[5]==0xae);
  d.p.cfg.v[9]=25; panel.tick(d.p,223,223000);
  assert(panel.contrast==25);
  for(int u=4;u<=231;++u) if(allowed(u)){
    char tmp[8]; assert(strlen(panel.label(u,tmp))>0);
  }
  Wire.display=0; d.p.cfg.v[9]=30; panel.tick(d.p,224,224000);
  assert(!panel.addr);
  int before=Wire.writes;panel.tick(d.p,225,225000);assert(Wire.writes==before);
  panel.begin();assert(!panel.addr);
  Wire.display=0x3c;panel.begin();assert(panel.addr==0x3c);
  // Exercise every actuation and legal delta at the boundary, including the top rest band.
  for (int a=5;a<=95;++a) for (int t=2;t<=50;++t) {
    Key key;
    uint16_t k[]={4,uint16_t(a),uint16_t(t),uint16_t(t)};
    key.tick(k,0); key.tick(k,10*a-1); assert(!key.down);
    key.tick(k,10*a); assert(key.down);
    key.tick(k,1000); key.tick(k,1001-10*t); assert(key.down);
    key.tick(k,1000-10*t); assert(!key.down);
    key.tick(k,1000); assert(key.down);
    key.tick(k,0); assert(!key.active && !key.down && key.taps==2);
  }
  puts("PASS 4459 RT pairs, hysteresis, dual polarity, capture, USB, volume, OLED, journal, parser and timeout");
}

struct RawFlash {
  uint8_t bytes[8192]={};
  bool corrupt=false,dropLabels=false;
  template<typename Item> void get(int offset,Item &value) {
    assert(offset>=0&&unsigned(offset)+sizeof value<=sizeof bytes);
    memcpy(&value,bytes+offset,sizeof value);
  }
  template<typename Item> void put(int offset,const Item &value) {
    assert(offset>=0&&unsigned(offset)+sizeof value<=sizeof bytes);
    if(dropLabels&&sizeof value==sizeof(LabelRecord))return;
    memcpy(bytes+offset,&value,sizeof value);
    if(corrupt)bytes[offset+sizeof value-1]^=1;
  }
};
void checkSequenceLabels(){
  RawFlash data;
  FullRecord staging={};
  FullJournal<RawFlash> storage(data,staging);
  Settings cfg;
  cfg.rest[0]=cfg.rest[1]=8000;cfg.floor[0]=10000;cfg.floor[1]=6000;
  Extended original, updated;
  updated.ledR=99;
  LabelRecord titles;
  assert(storage.save(cfg,original)&&storage.readLabels(titles)&&titles.labels.empty());
  memcpy(titles.labels.data,"Rapid spam",10);
  memcpy(titles.labels.data+24,"\xe9\x9f\xb3\xe9\x87\x8f",6);
  memset(titles.labels.data+72,'a',24);
  assert(titles.labels.valid());
  const auto names=titles.labels;
  assert(storage.save(cfg,updated,titles)&&storage.named&&storage.slot==1);
  FullJournal<RawFlash> reopen(data,staging);
  Settings restoredCfg;
  Extended restored;
  assert(reopen.load(restoredCfg,restored)&&restored.ledR==99&&reopen.named);
  assert(reopen.readLabels(titles)&&!memcmp(names.data,titles.labels.data,sizeof names.data));

  // A reset between writes or a damaged name trailer must leave the preceding profile readable.
  updated.ledR=101;
  data.dropLabels=true;
  assert(!reopen.save(cfg,updated,titles));
  assert(storage.load(restoredCfg,restored)&&restored.ledR==99&&storage.slot==1);
  data.dropLabels=false;
  assert(storage.save(cfg,updated)); // An older configurator's SAVE retains the labels.
  assert(storage.readLabels(titles)&&!memcmp(names.data,titles.labels.data,sizeof names.data));
  assert(storage.slot==0);
  const int footer=storage.address(storage.slot)+sizeof(FullRecord);
  data.bytes[footer+1]^=1;
  assert(reopen.load(restoredCfg,restored)&&restored.ledR==99&&reopen.slot==1);
  assert(reopen.readLabels(titles)&&!memcmp(names.data,titles.labels.data,sizeof names.data));
  titles=LabelRecord{};
  assert(reopen.save(cfg,updated,titles)&&!reopen.named);
  assert(storage.load(restoredCfg,restored)&&restored.ledR==101&&storage.readLabels(titles)&&titles.labels.empty());

  auto malformed=names;
  malformed.data[24]=0xf0;malformed.data[25]=0x80;malformed.data[26]=0x80;malformed.data[27]=0x80;
  assert(!malformed.valid());
  malformed=names;malformed.data[7]=0;
  assert(!malformed.valid());
  malformed=names;malformed.data[95]=0xe3;
  assert(!malformed.valid());

  char line[Packet],result[Packet];
  describeSequenceLabels(result,names);
  assert(strlen(result)==LabelEncodedBytes+11);
  LabelRecord value;
  result[10+LabelEncodedBytes]=0;
  assert(readSequenceLabels(result+10,value.labels)&&!memcmp(names.data,value.labels.data,sizeof names.data));
  snprintf(line,sizeof line,"FP1 SAVE NAMES %s",result+10);
  Device peer;
  peer.p.saved=cfg;
  peer.p.session(true,peer.ms);
  peer.expect(line,"FP1 CFG");
  peer.boot();
  peer.expect("FP1 OPEN","FP1 READY 1.53.0 PCB5");
  peer.expect("FP1 NAMES",result);
  peer.expect("FP1 SAVE NAMES invalid","FP1 ERR RANGE");
  puts("PASS sequence names, Unicode and packet bounds, persistence, legacy saves and interrupted writes");
}
void checkExtended() {
  RawFlash data;
  FullRecord staging={};
  FullJournal<RawFlash> storage(data,staging);
  Settings cfg;
  cfg.rest[0]=cfg.rest[1]=8000;cfg.floor[0]=10000;cfg.floor[1]=6000;
  Extended extra;
  assert(valid(extra));
  struct LegacyFullFixture {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t prefix[LegacyExtBytes];
    uint32_t crc;
  } legacy={FullRecord::LegacySignature,10,cfg,{},0};
  extra.bitmap[123]=0x5c;
  memcpy(legacy.prefix,&extra,LegacyExtBytes);
  legacy.crc=crc32(reinterpret_cast<const uint8_t*>(&legacy),offsetof(LegacyFullFixture,crc));
  data.put(2048,legacy);
  memset(data.bytes+2048+sizeof(legacy),0xba,sizeof(FullRecord)-sizeof(legacy));
  Settings legacyBasic;
  Extended migrated;
  assert(storage.load(legacyBasic,migrated)&&storage.seq==10&&storage.slot==0);
  assert(migrated.bitmap[123]==0x5c&&!requiresFlowProfile(migrated));
  assert(!memcmp(&migrated,&extra,sizeof(extra)));
  data.corrupt=true;
  assert(!storage.save(cfg,extra)&&storage.load(legacyBasic,migrated)&&storage.slot==0);
  data.corrupt=false;
  assert(storage.save(cfg,extra));
  extra.socd=LastInput;
  extra.bitmap[598]=0x66;
  extra.maps[0][0].mode=Sequence;
  extra.sequence[0][0]=Step{6,1,3};
  extra.sequence[0][1]=Step{25,1,2};
  assert(storage.save(cfg,extra));
  FullJournal<RawFlash> reopen(data,staging);
  Settings reloaded;
  Extended recover;
  assert(reopen.load(reloaded,recover));
  assert(!memcmp(&extra,&recover,sizeof extra));
  data.corrupt=true;
  extra.ledMode=3;assert(!reopen.save(cfg,extra));
  assert(storage.load(reloaded,recover) && recover.ledMode==0);
  assert(recover.bitmap[598]==0x66);
  extra.analog[0].rtEnd=101;assert(!valid(extra));
  assert(shape(500,1)==750&&shape(500,2)==250);
  Arbitration s;
  assert(s.enter(true,false,410,0,LastInput)==1);
  assert(s.enter(true,true,560,460,LastInput)==2);
  assert(s.enter(true,true,560,460,FirstInput)==1);
  assert(s.enter(true,true,560,460,Neutral)==0);
  assert(s.enter(true,true,560,460,Deeper)==1);
  assert(s.enter(true,false,510,0,LastInput)==1);
  Pad p;
  p.cfg=cfg;p.ready=true;p.ext=recover;p.outputs=1;
  Actions act;
  assert(act.tick(p,100).keys[2]==6 && act.tick(p,110).keys[0]==1);
  assert(act.tick(p,130).keys[2]==0);
  assert(act.tick(p,142).keys[2]==25);
  assert(act.tick(p,163).keys[2]==0);
  act.reset(0);
  p.ext.maps[0][0]=Action{TapHold,4,0,225,0,70,18,0};
  assert(act.tick(p,500).keys[0]==0);
  p.outputs=0;assert(act.tick(p,530).keys[2]==4);
  assert(act.tick(p,553).keys[2]==4);assert(act.tick(p,554).keys[2]==0);
  p.outputs=1;act.tick(p,620);assert(act.tick(p,800).keys[0]==2);
  p.outputs=0;assert(act.tick(p,801).keys[2]==0);
  p.ext.maps[0][0]=Action{Toggle,4,1,0,0,70,18,0};
  p.outputs=1;assert(act.tick(p,900).keys[2]==4);
  p.outputs=0;assert(act.tick(p,920).keys[2]==4);
  p.outputs=1;assert(act.tick(p,940).keys[2]==0);
  act.reset(0);
  p.ext.maps[0][0]=Action{LayerHold,0,0,0,0,70,18,0};
  p.ext.maps[1][1]=Action{Gamepad,32,0,0,0,70,18,0};
  assert(act.tick(p,1080).gamepad[3]==0);
  p.outputs=3;assert(act.tick(p,1110).gamepad[3]==128);
  p.outputs=0;assert(act.tick(p,1120).gamepad[3]==0);
  act.reset(0);
  p.ext.maps[0][0]=Action{Depth,4,0,5,0,70,18,0};
  p.ext.depthUp[0][0]={6,0,7,0};
  p.outputs=1;p.key[0].at=400;
  assert(act.tick(p,1200).keys[2]==4);
  p.key[0].at=720;assert(act.tick(p,1220).keys[3]==5);
  p.key[0].at=625;assert(act.tick(p,1230).keys[3]==7);
  p.outputs=0;assert(act.tick(p,1240).keys[3]==6);
  act.reset(0);
  p.ext.maps[0][0]=Action{Absolute,1,0,0,0,70,18,0};
  p.ext.pointer[0][0]={23,38};
  p.outputs=1;
  const HidState pointer=act.tick(p,1300);
  assert(pointer.absolute&&pointer.absoluteButtons==1&&pointer.absoluteX==23*32767/100&&pointer.absoluteY==38*32767/100);
  assert(!act.tick(p,1325).absolute);
  SequencePlayer player;
  p.ext.sequence[1][0]=Step{MediaStep,4,2};
  p.ext.sequence[1][1]=Step{Repeat,0,1};
  assert(valid(p.ext));
  player.start(1,1400);
  HidState seqState=HidState{};
  player.read(p.ext,seqState,1400,true);assert(seqState.media==0xcd);
  seqState=HidState{};player.read(p.ext,seqState,1420,true);assert(!seqState.media);
  player.read(p.ext,seqState,1432,true);player.read(p.ext,seqState,1442,true);
  player.read(p.ext,seqState,1443,true);assert(seqState.media==0xcd);
  Device d;
  d.p.saved=cfg;d.p.session(true,d.ms);
  d.expect("FP1 XINFO","FP1 XINFO 1 ");
  d.x=8180;d.y=8150;
  d.expect("FP1 REST L","FP1 OK");
  d.x=10200;
  d.expect("FP1 DOWN","FP1 CFG");
  assert(d.p.cfg.rest[1]==cfg.rest[1] && d.p.cfg.floor[1]==cfg.floor[1]);
  d.expect("FP1 XGET 1","FP1 XDATA 1 ");
  d.expect("FP1 XBEGIN","FP1 OK");
  d.expect("FP1 XPUT 1 00","FP1 ERR RANGE");
  d.expect("FP1 XPUT 0 zzz","FP1 ERR RANGE");
  d.expect("FP1 XPUT 0 00","FP1 OK");
  d.expect("FP1 SAVE","FP1 CFG");
  assert(!d.p.uploaded);
  d.expect("FP1 XEND","FP1 ERR RANGE");
  d.p.ext.step(1,24)={EndProgram,0,0};
  d.expect("FP1 XBEGIN","FP1 ERR FLOW_UPDATE");
  d.expect("FP1 XINFO 2","FP1 XINFO 2 2300\n");
  d.expect("FP1 XBEGIN","FP1 OK");
  recover.step(1,24)={EndProgram,0,0};
  const auto *encoded=reinterpret_cast<const uint8_t*>(&recover);
  for(size_t address=0;address<ScriptExtBytes;){
    char line[Packet];
    char *ptr=line+snprintf(line,Packet,"FP1 XPUT %u ",unsigned(address));
    const size_t end=address+56<ScriptExtBytes?address+56:ScriptExtBytes;
    while(address<end){
      *ptr++=HexChars[encoded[address]>>4];*ptr++=HexChars[encoded[address]&15];
      ++address;
    }
    *ptr=0;d.expect(line,"FP1 OK");
  }
  d.expect("FP1 XEND","FP1 OK");
  assert(!memcmp(&d.p.ext,&recover,sizeof recover));
  d.expect("FP1 SAVE","FP1 CFG");
  d.expect("FP1 PLAY","FP1 OK");
  d.boot();
  assert(!memcmp(&d.p.ext,&recover,sizeof recover));
  puts("PASS legacy journal migration, compatible extension negotiation, full profile save, CRC fallback and legacy input actions");
}

void checkScriptSequence(){
  Extended ext;
  auto &script=ext.sequence[0];
  script[0]={ScriptMode,1,0};
  script[1]={SetModifiers,1,0};
  script[2]={KeyDown,4,0};
  script[3]={KeyDown,5,35};
  script[4]={KeyUp,4,20};
  script[5]={SetButtons,1,0};
  script[6]={SetMedia,4,30};
  assert(valid(ext));
  SequencePlayer player;
  const auto report=[&](uint32_t ms,bool held=true){HidState state;player.read(ext,state,ms,held);return state;};
  player.trigger(ext,0,100);
  const auto chord=report(100);
  assert(chord.keys[0]==1&&chord.keys[2]==4&&chord.keys[3]==5);
  assert(report(134).keys[2]==4);
  const auto partial=report(135);
  assert(partial.keys[0]==1&&partial.keys[2]==5&&!partial.keys[3]);
  const auto combined=report(155);
  assert(combined.keys[2]==5&&combined.buttons==1&&combined.media==0xcd);
  player.trigger(ext,0,160);
  const auto cancelled=report(160);
  assert(!cancelled.keys[0]&&!cancelled.keys[2]&&!cancelled.buttons&&!cancelled.media);
  script[0]={ScriptMode,2,0};
  player.trigger(ext,0,200);
  assert(report(200).keys[3]==5);
  assert(!report(220,false).keys[2]);
  assert(!report(250).keys[0]);
  script[0]={ScriptMode,3,0};
  player.trigger(ext,0,300);
  assert(report(300).keys[3]==5);
  player.trigger(ext,0,320);
  assert(report(335).keys[2]==5); // One-shot mode ignores a second press while running.
  assert(report(355).media==0xcd);
  assert(!report(385).media); // Natural completion clears every held report.

  auto &loop=ext.sequence[1];
  loop[0]={ScriptMode,1,0};
  loop[1]={KeyDown,6,15};
  loop[2]={KeyUp,6,15};
  loop[3]={Jump,1,0};
  player.trigger(ext,1,400);
  assert(report(400).keys[2]==6);
  assert(!report(415).keys[2]);
  assert(!report(430).keys[2]);
  assert(!report(440).keys[2]);
  assert(report(441).keys[2]==6);
  loop[3]={Jump,3,0};assert(!valid(ext));
  loop[3]={0,0,0};

  ext.sequence[2][0]={UnicodeHex,0x2d,0x4e};
  ext.sequence[2][1]={UnicodeHex,0x61,0}; // U+0061 encodes a zero high byte.
  assert(valid(ext));
  player.start(2,500);
  const unsigned usages[]={0,87,0,92,0,8,0,90,0,7,0,0}; // Alt + keypad +, 4 E 2 D.
  for(unsigned n=0;n<12;++n){
    const auto stroke=report(500+20*n);
    assert(stroke.composing&&stroke.textMods==(n<11?4:0)&&stroke.textKey==usages[n]);
  }
  assert(report(740).composing);
  assert(report(760).textKey==87);
  assert(report(761,false).textKey==87); // Releasing the key leaves a normal sequence running.
  ext.sequence[2][1]={UnicodeHex,0,0xd8};assert(!valid(ext)); // Surrogates are rejected at upload.
  ext.sequence[2][1]={};

  Pad pad;
  pad.ready=true;pad.editing=false;pad.ext=ext;
  pad.ext.maps[0][0].mode=Sequence;pad.ext.maps[0][0].sequence=2;
  pad.ext.maps[0][1].mode=Direct;pad.ext.maps[0][1].code=27;
  Actions actions;
  pad.outputs=3;
  const auto isolated=actions.tick(pad,850);
  assert(isolated.keys[0]==4&&!isolated.keys[2]);
  assert(actions.tick(pad,870).keys[2]==87); // X from the other switch cannot alter the Alt code.
  actions.reset(0);pad.outputs=2;
  assert(actions.tick(pad,900).keys[2]==27);
  pad.oneShot.stage=OneShot::Armed;
  pad.outputs=1;
  assert(!actions.tick(pad,920).composing); // Keep the keyboard neutral before a vault entry.
  pad.oneShot.clear();
  assert(actions.tick(pad,940).composing);
  Output usb;
  usb.online=true;usb.mute=false;
  usb.actions.programs[0].start(1,950);
  assert(pad.oneShot.begin(0,1,10,950));
  pad.oneShot.strokes[0]=7;pad.oneShot.bytes=2;
  assert(pad.oneShot.end(950));pad.oneShot.arm(950);
  pad.key[0].down=true;
  usb.tick(pad,960);
  assert(usb.actions.programs[0].id<0&&lastID==1&&lastHid[2]==7);
  puts("PASS Sayo source event actions, script modes, jump timing, Unicode HID phases and input isolation");
}

void checkScriptFlow(){
  Extended ext;
  const Step doubleClick[]={
    {ScriptMode,3,0}, {WaitForKey,0,0}, {LoadLow+6,12,0}, {SleepMs,1,0},
    {JumpIfZero,TriggerIO,8}, {DecrementJump,6,3}, {KeyDown,4,20}, {EndProgram,0,0},
    {KeyDown,5,20}, {EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(doubleClick)/sizeof(Step);++i)ext.step(0,i)=doubleClick[i];
  assert(valid(ext)&&requiresFlowProfile(ext));
  SequencePlayer player;
  player.trigger(ext,0,100,1);
  for(uint32_t ms=100;ms<118;++ms){
    HidState state;
    player.read(ext,state,ms,false,true,{1,ms<106,0});
    assert(!state.keys[2]);
  }
  HidState state;
  player.read(ext,state,118,false,true,{1,false,0});assert(state.keys[2]==4);
  state=HidState{};player.read(ext,state,138,false,true,{1,false,0});assert(!state.keys[2]);

  player.trigger(ext,0,200,2);
  for(uint32_t ms=200;ms<212;++ms){
    state=HidState{};player.read(ext,state,ms,ms<206,true,{2,ms<206,0});
    assert(!state.keys[2]);
  }
  player.trigger(ext,0,212,3); // MODE_JOG keeps the script running through the second click.
  state=HidState{};player.read(ext,state,212,true,true,{3,true,0});assert(state.keys[2]==5);

  ext.step(1,0)={FlowJump,93,0};
  ext.step(1,93)={KeyDown,7,15};
  ext.step(1,94)={EndIfKey,2,0};
  ext.step(1,95)={WaitForKey,0,0};
  player.start(1,300,4);
  state=HidState{};player.read(ext,state,300,true,true,{4,true,0});assert(state.keys[2]==7);
  state=HidState{};player.read(ext,state,315,true,true,{5,true,0});assert(!state.keys[2]&&player.id<0);

  const Step calculate[]={
    {LoadLow,0x56,0x34},{LoadHigh,0x12,0},{CopyRegister,6,0},{LoadLow+7,10,0},{DivideAB,0,0},
    {LoadLow+1,4,0},{KeyDownRegister,1,0},{SleepMs,25,0},{KeyUpRegister,1,0},{EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(calculate)/sizeof(Step);++i)ext.step(2,i)=calculate[i];
  player.start(2,400);
  state=HidState{};player.read(ext,state,400,true);assert(state.keys[2]==4);
  assert(player.registers[0]==0x123456&&player.registers[6]==0x123456/10&&player.registers[7]==0x123456%10);
  state=HidState{};player.read(ext,state,425,true);assert(!state.keys[2]&&player.id<0);

  ext.step(3,0)={Increment,0,0};ext.step(3,1)={FlowJump,0,0};
  player.start(3,500);state=HidState{};player.read(ext,state,500,true);
  assert(player.id==3&&player.registers[0]==16); // Even a data-only loop yields to scanning and USB.
  ext.step(3,1)={FlowJump,97,0};assert(!valid(ext));
  puts("PASS 96-step slots, physical wait, single/double-click branches, register arithmetic and bounded execution");
}

void checkScriptMath(){
  Extended ext;
  const Step program[]={
    {LoadLow,4,0}, {CallProgram,9,0}, {CompareRegisters,0,1}, {CompareUnequal,0,0},
    {JumpCarry,6,0}, {EndProgram,0,0},
    {KeyDownRegister,1,0}, {SleepMs,20,0}, {EndProgram,0,0},
    {PushRegister,0,0}, {LiteralLow,0,1}, {LiteralHigh,0x80,0}, {MathLiteral+OrValue,0,0},
    {LoadOperand,0,0}, {MathTriple+XorValue,1,0}, {MathImmediate+ShiftRight,1,8},
    {MathRegister+AddValue,1,0}, {MathImmediate+AndValue,1,255}, {MathImmediate+OrValue,1,1},
    {PopRegister,0,0}, {ReturnProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(program)/sizeof(Step);++i)ext.step(0,i)=program[i];
  // On return, R0 is 4 and R1 is 5. The unsigned comparison takes the carry branch.
  assert(valid(ext)&&requiresMathProfile(ext));
  SequencePlayer player;
  player.start(0,100);
  HidState state;
  player.read(ext,state,100,true);
  assert(state.keys[2]==5&&player.registers[0]==4&&player.registers[1]==5&&player.stackSize==0);
  assert(player.carry&&!player.different); // CJNE leaves carry alone for equal inputs.
  state=HidState{};player.read(ext,state,120,true);
  assert(!state.keys[2]&&player.id<0);

  const Step edges[]={
    {LoadLow,0x80,0}, {SignExtend8,1,0}, {SignExtend16,2,1}, {SwapRegisters,1,2}, {InvertRegister,1,0},
    {MathImmediate+ShiftLeft,1,32}, {SleepMs,10,0}, {KeyDown,4,10}, {MathRegister+DivValue,0,Zero}
  };
  for(unsigned i=0;i<sizeof(edges)/sizeof(Step);++i)ext.step(1,i)=edges[i];
  player.start(1,200);state=HidState{};player.read(ext,state,200,true);
  assert(player.registers[0]==0x80&&player.registers[1]==0&&player.registers[2]==0xffffff80u);
  player.read(ext,state,210,true);assert(state.keys[2]==4);
  state=HidState{};player.read(ext,state,220,true);assert(!state.keys[2]&&player.id<0);

  ext.step(2,0)={CallProgram,0,0};
  player.start(2,300);state=HidState{};player.read(ext,state,300,true);
  assert(player.id<0&&player.stackSize==16);
  ext.step(2,0)={ReturnProgram,0,0};
  player.start(2,400);player.read(ext,state,400,true);assert(player.id<0);
  ext.step(2,0)={CallProgram,SeqSteps,0};assert(!valid(ext));
  ext.step(2,0)={MathRegister+OrValue,0,RegisterOperandLimit};assert(!valid(ext));
  ext.step(2,0)={};
  Device device;
  device.p.session(true,device.ms);
  device.p.ext=ext;
  device.expect("FP1 XINFO 2","FP1 XINFO 2 2300\n");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_MATH_UPDATE");
  device.expect("FP1 XINFO 3","FP1 XINFO 3 2300\n");
  device.expect("FP1 XBEGIN","FP1 OK");
  puts("PASS subroutine stack, wide arithmetic, compare branches, sign extension, bounded failures and protocol versioning");
}

void checkScriptRegisters(){
  Pad p;
  p.ready=true;
  p.ext.maps[0][0]={SequenceWithParameters,4,5,0,0,70,18,0};
  p.ext.maps[0][1]={SequenceWithParameters,5,9,0,255,70,18,0};
  const Step playerProgram[]={
    {ScriptMode,3,0}, {KeyDownRegister,ParameterFirst,0}, {SleepRegister,ParameterFirst+1,0},
    {KeyUpRegister,ParameterFirst,0}, {EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(playerProgram)/sizeof(Step);++i)p.ext.step(0,i)=playerProgram[i];
  assert(valid(p.ext)&&requiresRegisterProfile(p.ext));
  Actions actions;
  p.outputs=3;
  auto output=actions.tick(p,100);
  assert(output.keys[2]==4&&output.keys[3]==5);
  output=actions.tick(p,105);
  assert(output.keys[2]==5&&!output.keys[3]);
  output=actions.tick(p,109);
  assert(!output.keys[2]);
  assert(actions.programs[1].arguments.value[3]==255&&actions.programs[0].arguments.value[3]==0);

  constexpr unsigned lastGlobal=RegisterLimit-1;
  const Step writeProgram[]={
    {AddImmediate,ParameterFirst,1}, {JumpIfZero,ParameterFirst,3}, {EndProgram,0,0},
    {ReloadParameter,ParameterFirst,0}, {CopyRegister,lastGlobal,ParameterFirst}, {Increment,lastGlobal,0},
    {EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(writeProgram)/sizeof(Step);++i)p.ext.step(1,i)=writeProgram[i];
  const Step readProgram[]={
    {CopyRegister,0,lastGlobal}, {LiteralLow,4,0}, {StoreOperand,GlobalSize,0},
    {CopyRegister,1,GlobalSize}, {LiteralLow,64,0}, {StoreOperand,GlobalSize,0},
    {CopyRegister,2,lastGlobal}, {EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(readProgram)/sizeof(Step);++i)p.ext.step(2,i)=readProgram[i];
  assert(valid(p.ext));
  ScriptGlobals shared;
  const ScriptInput input={0,false,UnknownLocks,&shared};
  SequencePlayer writer,reader;
  writer.start(1,100,0,{{255,0,0,0}});
  output=HidState{};
  writer.read(p.ext,output,100,false,true,input);
  assert(writer.arguments.value[0]==255&&shared.read(lastGlobal)==256);
  reader.start(2,101);
  reader.read(p.ext,output,101,false,true,input);
  assert(reader.registers[0]==256&&reader.registers[1]==4&&reader.registers[2]==0);
  shared.write(GlobalSize,65);
  assert(shared.count==64);
  p.ext.step(3,0)={ReloadParameter,0,0};
  assert(!valid(p.ext));
  p.ext.step(3,0)={CopyRegister,KeyboardLEDs,0};
  assert(valid(p.ext)&&requiresScriptKeyboardProfile(p.ext));
  p.ext.step(3,0)={CopyRegister,0,KeyboardLEDs};
  assert(valid(p.ext)&&!requiresScriptKeyboardProfile(p.ext));
  p.ext.step(3,0)={CopyRegister,0,RegisterOperandLimit};
  assert(!valid(p.ext));
  p.ext.step(3,0)={};
  Extended previous;
  previous.step(0,0)={LoadLow,255,255};
  previous.step(0,1)={MathImmediate+XorValue,0,255};
  assert(valid(previous)&&!requiresRegisterProfile(previous));

  Device d;
  d.p.session(true,d.ms);
  d.p.ext=p.ext;
  d.expect("FP1 XINFO 3","FP1 XINFO 3 2300\n");
  d.expect("FP1 XBEGIN","FP1 ERR SCRIPT_REGISTER_UPDATE");
  d.expect("FP1 XINFO 4","FP1 XINFO 4 2300\n");
  d.expect("FP1 XBEGIN","FP1 OK");
  puts("PASS per-switch argument isolation, byte wrapping, parameter reload, shared registers, and older protocol protection");
}

void checkScriptHid(){
  Extended ext;
  const Step script[]={
    {LiteralLow,0x34,0x12},{LiteralHigh,0x78,0x56},{PointerLiteral,0,0},
    {MouseMoveImmediate,MouseX,251},{LoadLow+4,253,0},{MouseMoveRegister,MouseWheel,4},
    {LiteralLow,0,0x80},{GamepadAxisLiteral,4,0},{LoadLow+1,255,255},{GamepadAxisRegister,5,1},
    {LoadLow+2,127,0},{HidControlRegister,ControllerDown,2},
    {LoadLow+3,10,0},{HidControlRegister,ConsumerDown,3},
    {LoadLow+5,2,0},{HidControlRegister,ModifierDown,5},{HidControlRegister,MouseButtonDown,5},
    {DialImmediate,1,0},{DialRegister,5,0},{SleepMs,30,0},
    {PointerRegister,1,3},{DialImmediate,3,0},{EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(script)/sizeof(Step);++i)ext.step(0,i)=script[i];
  assert(valid(ext)&&requiresScriptHidProfile(ext));
  SequencePlayer player;
  player.start(0,100);
  HidState first;
  player.read(ext,first,100,true);
  assert(first.scriptAbsolute&&first.absoluteX==0x1234&&first.absoluteY==0x5678);
  assert(first.motion[MouseX]==-5&&first.motion[MouseWheel]==-3);
  assert(first.axes[4]==0&&first.axes[5]==127&&first.mappedAxes==0x30&&first.gamepad[15]==128);
  assert(first.buttons==2&&first.keys[0]==2&&first.media==0xe9&&first.radialButton&&first.radialSteps==1);
  HidState held;
  player.read(ext,held,121,true);
  assert(!held.scriptAbsolute&&!held.motion[MouseX]&&!held.radialSteps&&held.radialButton);
  assert(held.axes[5]==127&&held.buttons==2);
  HidState ended;
  player.read(ext,ended,130,true);
  assert(ended.scriptAbsolute&&ended.absoluteX==0&&ended.absoluteY==10&&ended.radialSteps==-1);
  assert(!ended.axes[5]&&!ended.gamepad[15]&&!ended.radialButton&&!ended.keys[0]&&!ended.buttons&&!ended.media);
  ext.step(2,0)={GamepadAxisRegister,GamepadAxes,0};assert(!valid(ext));ext.step(2,0)={};

  const Step motionOnly[]={
    {MouseMoveImmediate,MouseX,251},{LiteralLow,0x34,0x12},{LiteralHigh,0x78,0x56},
    {PointerLiteral,0,0},{DialImmediate,2,0},{EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(motionOnly)/sizeof(Step);++i)ext.step(1,i)=motionOnly[i];
  Pad pad;
  pad.ext=ext;
  pad.ext.maps[0][0]={Sequence,0,0,0,0,70,18,1};
  pad.ready=true;pad.editing=false;pad.activeHid=HidRelative|HidAbsolute|HidRadial;
  Output usb;
  usb.online=true;usb.mute=false;
  hidFree=false;
  pad.outputs=1;
  usb.tick(pad,200);
  assert(usb.pointerPending&&usb.queuedRotation==1&&usb.movement[MouseX]==-5);
  pad.outputs=0;
  usb.tick(pad,205); // The sequence has ended while the endpoint is busy.
  hidFree=true;
  usb.tick(pad,210);
  assert(lastID==3&&lastHid[1]==251);
  usb.tick(pad,211);
  assert(lastID==5&&lastHid[0]==0&&lastHid[1]==0x34&&lastHid[2]==0x12&&lastHid[3]==0x78&&lastHid[4]==0x56);
  pad.dial.pending=1;
  usb.tick(pad,212);
  assert(lastID==6&&lastHid[0]==200&&!lastHid[1]&&!pad.dial.pending&&!usb.queuedRotation);
  const unsigned absoluteCount=hidReportCount[5];
  pad.outputs=1;
  usb.tick(pad,220);usb.tick(pad,221);usb.tick(pad,222);
  assert(hidReportCount[5]==absoluteCount+1); // An identical point is a new positional event.
  pad.outputs=0;usb.tick(pad,223);
  pad.activeHid=0;pad.outputs=1;
  usb.tick(pad,230);
  assert(!usb.pointerPending&&!usb.queuedRotation&&!usb.movement[MouseX]);

  Device d;
  d.p.session(true,d.ms);d.p.ext=ext;
  d.expect("FP1 XINFO 4","FP1 XINFO 4 2300\n");
  d.expect("FP1 XBEGIN","FP1 ERR SCRIPT_HID_UPDATE");
  d.expect("FP1 XINFO 5","FP1 XINFO 5 2300\n");
  d.expect("FP1 XBEGIN","FP1 OK");
  puts("PASS scripted mouse, absolute coordinates, controller axes, buttons, media, Dial and queued USB delivery");
}

void checkHidExpansion(){
  // Parse the gamepad collection independently of the payload writer.
  size_t size=0;
  const uint8_t *descriptor=__USBGetHIDReport(&size);
  const uint8_t UsageGamepad[]={0x05,1,0x09,5,0xa1,1,0x85,4};
  size_t cursor=0;
  for(;cursor+sizeof(UsageGamepad)<=size;++cursor)if(!memcmp(descriptor+cursor,UsageGamepad,sizeof(UsageGamepad)))break;
  assert(cursor+sizeof(UsageGamepad)<=size);
  cursor+=sizeof(UsageGamepad);
  unsigned page=1,count=0,bits=0,minUsage=0,maxUsage=0,offset=0,inputs=0;
  const unsigned inputBits[]={48,8,128};
  for(;cursor<size&&descriptor[cursor]!=0xc0;){
    const unsigned prefix=descriptor[cursor++],length=prefix&3;
    assert(length<=2&&cursor+length<=size);
    unsigned value=0;
    for(unsigned n=0;n<length;++n)value|=unsigned(descriptor[cursor++])<<(8*n);
    if(prefix==0x05)page=value;
    if(prefix==0x75)bits=value;
    if(prefix==0x95)count=value;
    if(prefix==0x19)minUsage=value;
    if(prefix==0x2a)maxUsage=value;
    if(prefix==0x81){
      assert(inputs<3&&count*bits==inputBits[inputs]);
      if(inputs==1)assert(page==1&&value==0x42); // Nullable hat.
      if(inputs==2)assert(page==9&&minUsage==1&&maxUsage==128);
      offset+=bits*count;++inputs;
    }
  }
  assert(inputs==3&&offset==8*GamepadReportBytes&&GamepadReportBytes==23);

  Pad pad;
  pad.ready=true;pad.editing=false;
  pad.ext.maps[0][0]={Gamepad,128,0,0,0,70,18,0};
  pad.ext.maps[0][1]={Gamepad,33,0,0,0,70,18,0};
  pad.outputs=3;
  assert(valid(pad.ext));
  Actions actions;
  const auto buttons=actions.tick(pad,100);
  assert(buttons.gamepad[15]==128&&buttons.gamepad[4]==1&&buttons.gamepad[3]==0);
  pad.outputs=0;assert(actions.tick(pad,110).gamepad[15]==0);
  pad.ext.maps[0][0]={GamepadHat,1,0,0,0,70,18,0};
  pad.ext.maps[0][1]={GamepadHat,3,0,0,0,70,18,0};
  pad.outputs=3;assert(actions.tick(pad,120).hat()==2);
  pad.outputs=2;assert(actions.tick(pad,130).hat()==3);
  pad.outputs=0;assert(actions.tick(pad,140).hat()==0);

  pad.ext.maps[0][0]={TravelAxis,5,NegativePositive,12,0,70,50,0};
  pad.ext.maps[0][1]={TravelAxis,7,CenterPositive,16,0,70,50,0};
  assert(valid(pad.ext));
  pad.key[0].armed=true;pad.ext.analog[0].rest=0;
  pad.key[1].at=500;
  assert(!actions.tick(pad,146).motion[MouseY]); // A key held at connection must return to rest first.
  pad.key[1].armed=true;pad.key[1].at=25;
  assert(!actions.tick(pad,147).motion[MouseY]); // The configured deadzone blocks resting noise.
  pad.ext.analog[1].rest=0;
  pad.key[0].at=0;assert(actions.tick(pad,150).axes[5]==-127);
  pad.key[0].at=500;pad.key[1].at=500;
  const auto middle=actions.tick(pad,160);
  assert(middle.axes[5]==0&&middle.motion[MouseY]==-8); // No digital actuation needed.
  pad.key[0].at=1000;assert(actions.tick(pad,180).axes[5]==127);
  assert(actions.tick(pad,210).motion[MouseY]==-8);
  pad.key[1].at=0;assert(!actions.tick(pad,215).motion[MouseY]);
  pad.ext.maps[0][1].mods=NegativePositive;assert(!valid(pad.ext));

  pad.ext.maps[0][0]={RelativeMouse,17,127,4,253,6,5,0};
  pad.ext.maps[0][1]={TravelAxis,2,CenterPositive,12,0,70,50,0};
  pad.ext.reportDelay=10;
  pad.key[1].at=1000;
  pad.outputs=1;
  const auto mouse=actions.tick(pad,260);
  assert(mouse.buttons==17&&mouse.motion[MouseX]==127&&mouse.motion[MouseY]==-4);
  assert(mouse.motion[MouseWheel]==-3&&mouse.motion[MousePan]==6);
  assert(!actions.tick(pad,264).motion[MouseX]);
  assert(actions.tick(pad,265).motion[MouseX]==127);
  assert(valid(pad.ext));
  pad.ext.maps[0][0].mods=128;assert(!valid(pad.ext));
  pad.ext.maps[0][0].mods=127;
  Output usb;
  usb.online=true;usb.mute=false;
  pad.dial.pending=1;
  usb.tick(pad,300);
  assert(lastID==3&&lastHidLength==5&&lastHid[0]==17&&lastHid[1]==127&&lastHid[2]==252&&lastHid[3]==253&&lastHid[4]==6);
  usb.tick(pad,310);assert(lastID==2&&lastHid[0]==0xe9&&pad.dial.pending==0);
  usb.tick(pad,320);assert(lastID==2&&lastHid[0]==0);
  usb.tick(pad,330);assert(lastID==4&&lastHidLength==GamepadReportBytes&&lastHid[2]==127);
  usb.tick(pad,340);assert(lastID==3&&lastHid[1]==127&&usb.movement[MouseX]>0);

  SequencePlayer script;
  pad.ext.sequence[0][0]={GamepadDown,128,20};
  pad.ext.sequence[0][1]={GamepadUp,128,0};
  script.start(0,400);
  HidState state;
  script.read(pad.ext,state,400,true);assert(state.gamepad[15]==128);
  state=HidState{};script.read(pad.ext,state,420,true);assert(state.gamepad[15]==0);
  puts("PASS 128-button HID descriptor and payload, hat, six travel axes, relative mouse, and report arbitration");
}

void checkSelectableHid(){
  for(unsigned variant=0;variant<32;++variant){
    const unsigned disabled=(variant&15)<<1;
    const unsigned dial=(variant&16)?HidRadial:0;
    testBootUsbOptions=disabled|dial|LegacyTravelAxes;
    configure_usb_mux();
    size_t length=0;
    const uint8_t *bytes=__USBGetHIDReport(&length);
    assert(length==unsigned(testDescriptor[41])+256u*testDescriptor[42]);
    assert(testDescriptor[4]==2&&testDescriptor[49]==1);
    unsigned reports=0;
    for(size_t i=0;i<length;){
      const unsigned item=bytes[i++];
      const unsigned count=(item&3)==3?4:item&3;
      assert(i+count<=length);
      if(item==0x85){
        assert(bytes[i]>=1&&bytes[i]<=6);
        reports|=1u<<(bytes[i]-1);
      }
      i+=count;
    }
    assert(reports==(1u|enabledHid(disabled)|(dial?32u:0u)));
  }
  testBootUsbOptions=0;
  configure_usb_mux();
  assert(enumeratedHid==HidDefault&&!enumeratedWithDelay&&!testUsbDelayCalls);
  testBootUsbOptions=HidRelative|UsbPowerOnDelay;
  configure_usb_mux();
  assert(enumeratedHid==(HidDefault&~HidRelative)&&enumeratedWithDelay&&testUsbDelayCalls==1);
  testBootUsbOptions=0;
  configure_usb_mux();

  Pad pad;
  pad.ready=true;pad.editing=false;
  pad.activeHid=0;
  Output output;
  HidState all;
  all.media=0xe9;all.buttons=1;all.motion[MouseX]=18;
  all.absolute=true;all.absoluteX=40*32767/100;all.absoluteY=50*32767/100;
  all.axis(0,50);all.button(128);
  output.mute=false;
  pad.dial.pending=1;
  assert(!output.sendOtherReport(all,pad,100));
  pad.volume(5000,true);assert(!pad.dial.pending);
  output.tick(pad,101);
  assert(lastID==1&&!output.release);
  unsigned count[sizeof(hidReportCount)/sizeof(hidReportCount[0])];memcpy(count,hidReportCount,sizeof(count));
  for(uint32_t ms=102;ms<120;++ms)output.tick(pad,ms);
  assert(!memcmp(count,hidReportCount,sizeof(count)));
  pad.activeHid=HidAbsolute;
  assert(output.sendOtherReport(all,pad,120)&&lastID==5);
  pad.activeHid=HidGamepad;
  assert(output.sendOtherReport(all,pad,121)&&lastID==4&&lastHid[22]==128);
  pad.activeHid=HidConsumer;
  assert(output.sendOtherReport(all,pad,122)&&lastID==2&&lastHid[0]==0xe9);
  pad.activeHid=HidRelative;
  assert(output.sendOtherReport(all,pad,123)&&lastID==3&&lastHid[0]==1);

  Device device;
  device.savedExt.usbOptions=LegacyTravelAxes|HidConsumer|UsbPowerOnDelay;
  device.boot();
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 HIDINFO","FP1 HIDINFO 28 1\n");
  device.p.ext.usbOptions=HidDefault|HidRadial;
  device.expect("FP1 HIDINFO","FP1 HIDINFO 28 1\n");
  assert(valid(device.p.ext));
  device.p.ext.usbOptions=AzertyText;
  assert(valid(device.p.ext)&&enabledHid(device.p.ext.usbOptions)==HidDefault);
  device.expect("FP1 HIDINFO","FP1 HIDINFO 28 1\n");
  puts("PASS all USB collection combinations, descriptor lengths, keyboard availability and live output gating");
}

void checkRadialDial(){
  testBootUsbOptions=HidRadial;
  configure_usb_mux();
  assert(enumeratedHid==(HidDefault|HidRadial));
  size_t length=0;
  const uint8_t *bytes=__USBGetHIDReport(&length);
  const uint8_t application[]={0x05,1,0x09,0x0e,0xa1,1,0x85,6};
  size_t cursor=0;
  for(;cursor+sizeof(application)<=length;++cursor)if(!memcmp(bytes+cursor,application,sizeof(application)))break;
  assert(cursor+sizeof(application)<=length);
  cursor+=sizeof(application);
  unsigned page=1,usage=0,size=0,count=0,logicalMin=0,logicalMax=0,physicalMin=0,physicalMax=0;
  unsigned unit=0,unitExponent=0,fields=0;
  for(;cursor<length&&bytes[cursor]!=0xc0;){
    const unsigned tag=bytes[cursor++],sizeCode=tag&3;
    assert(sizeCode<=2&&cursor+sizeCode<=length);
    unsigned value=0;
    for(unsigned i=0;i<sizeCode;++i)value|=unsigned(bytes[cursor++])<<(8*i);
    switch(tag){
      case 0x05:page=value;break;
      case 0x09:usage=value;break;
      case 0x75:size=value;break;
      case 0x95:count=value;break;
      case 0x16:logicalMin=value;break;
      case 0x26:logicalMax=value;break;
      case 0x36:physicalMin=value;break;
      case 0x46:physicalMax=value;break;
      case 0x65:unit=value;break;
      case 0x55:unitExponent=value;break;
      case 0x81:
        ++fields;
        if(fields==1)assert(page==9&&usage==1&&size==1&&count==1&&value==2);
        else {
          assert(fields==2&&page==1&&usage==0x37&&size==15&&count==1&&value==6);
          assert(logicalMax==3600&&logicalMin==65536-3600&&physicalMax==logicalMax&&physicalMin==logicalMin);
          assert(unit==0x14&&unitExponent==15);
        }
        break;
      default:break;
    }
  }
  assert(fields==2);

  Pad pad;
  pad.editing=false;pad.ready=true;
  pad.ext.maps[0][0]={RadialButton,0,0,0,0,70,18,0};
  pad.ext.maps[0][1]={Media,3,0,0,0,70,18,0};
  pad.activeHid=HidRadial|HidConsumer;
  assert(valid(pad.ext));
  Output device;
  device.online=true;device.mute=false;
  pad.volume(0,true);
  for(unsigned i=0;i<128;++i)pad.volume(Full,true);
  assert(pad.dial.pending==50);
  pad.outputs=2;
  device.tick(pad,100);
  assert(lastID==2&&lastHid[0]==0xe2&&pad.dial.pending==50); // Media key, independent of the knob.
  device.tick(pad,102);
  assert(lastID==6&&lastHidLength==2&&lastHid[0]==0x88&&lastHid[1]==0x13&&!pad.dial.pending);

  pad.outputs=3;
  hidFree=false;
  for(unsigned i=0;i<128;++i)pad.volume(0,true);
  device.tick(pad,105);assert(pad.dial.pending==-50);
  pad.outputs=2;
  device.tick(pad,106);
  hidFree=true;
  device.tick(pad,110);
  assert(lastID==6&&lastHid[0]==0x79&&lastHid[1]==0xec&&!pad.dial.pending);
  const unsigned packets=hidReportCount[6];
  device.tick(pad,133);assert(hidReportCount[6]==packets);
  device.tick(pad,134);assert(lastID==6&&lastHid[0]==0&&lastHid[1]==0&&hidReportCount[6]==packets+1);

  pad.cfg.v[10]=1;
  pad.dial.sync();pad.pot=Filter{};
  pad.volume(Full,true);
  assert(!pad.dial.pending);
  for(unsigned i=0;i<128;++i)pad.volume(0,true);
  assert(pad.dial.pending==50);
  device.tick(pad,140);assert(lastID==6&&lastHid[0]==0x88&&lastHid[1]==0x13);
  pad.editing=true;
  for(unsigned i=0;i<128;++i)pad.volume(Full,true);
  assert(!pad.dial.pending);
  testBootUsbOptions=0;
  configure_usb_mux();
  puts("PASS Windows Dial descriptor, direction, queued button click, exclusive dial routing and unchanged media key");
}

void checkKeyboardLocks(){
  Pad pad;
  pad.ready=true;pad.editing=false;
  pad.ext.maps[0][0]={NumLockLayer,4,0,5,2,70,18,0};
  assert(valid(pad.ext));
  Actions actions;
  pad.outputs=1;
  assert(actions.tick(pad,10).keys[2]==4); // Until the OS reports a state, use the off binding.
  pad.hostLocks=NumLockBit;
  assert(actions.tick(pad,15).keys[2]==4); // A binding stays latched during a press.
  pad.outputs=0;assert(!actions.tick(pad,20).keys[2]);
  pad.outputs=1;
  const auto on=actions.tick(pad,25);
  assert(on.keys[2]==5&&on.keys[0]==2);
  actions.reset(0);
  pad.ext.maps[0][0]={LockShortcut,0,0,0,0,70,18,0};
  assert(!actions.tick(pad,30).requestsLocks);

  tud_hid_set_report_cb(0,2,HID_REPORT_TYPE_OUTPUT,reinterpret_cast<const uint8_t*>("\x07"),1);
  assert(reportedLocks==UnknownLocks);
  uint8_t host=0xe0;
  tud_hid_set_report_cb(0,1,HID_REPORT_TYPE_OUTPUT,&host,1);
  assert(reportedLocks==0);
  host=0;
  const Action settings={LockShortcut,6,1,7,15,70,18,0}; // Toggle Num, turn Caps on, tap Ctrl+C, restore both.
  pad.ext.maps[0][0]=settings;
  assert(valid(pad.ext));
  Output output;
  output.online=true;output.mute=false;
  const unsigned expected[]={0,83,0,57,0,0x100,0x106,0,83,0,57,0};
  unsigned encountered=0;
  for(uint32_t ms=100;ms<750;++ms){
    hidFree=ms!=100&&ms%7!=0;
    output.tick(pad,ms);
    if(lastID==1&&output.lastReport==ms){
      const unsigned key=lastHid[2], word=key|(unsigned(lastHid[0])<<8);
      assert(encountered<sizeof(expected)/sizeof(expected[0])&&word==expected[encountered++]);
      if(key==83||key==57){
        host^=key==83?NumLockBit:CapsLockBit;
        tud_hid_set_report_cb(0,1,HID_REPORT_TYPE_OUTPUT,&host,1);
      }
    }
  }
  hidFree=true;
  assert(encountered==sizeof(expected)/sizeof(expected[0]));
  assert(pad.lockResult==LockCompleted&&!host&&!output.lockAction.active());

  LockAction lock;
  lock.start(settings,0);
  unsigned pressed=0;
  for(uint32_t ms=0;ms<600;++ms)lock.tick(ms,UnknownLocks,[&](uint8_t key,uint8_t){pressed+=key!=0;return true;});
  assert(lock.result==LockUnavailable&&!pressed&&!lock.active());
  lock.start(settings,0);
  unsigned numToggles=0,capsToggles=0;
  for(uint32_t ms=0;ms<900;++ms){
    lock.tick(ms,host,[&](uint8_t key,uint8_t){
      if(key==83){host^=NumLockBit;++numToggles;}
      if(key==57)++capsToggles; // The OS failed to acknowledge Caps Lock.
      assert(key!=6);
      return true;
    });
  }
  assert(lock.result==LockUnconfirmed&&numToggles==2&&capsToggles==1&&!host&&!lock.active());

  lock.start(settings,0);
  numToggles=capsToggles=0;
  for(uint32_t ms=0;ms<300;++ms){
    lock.tick(ms,host,[&](uint8_t key,uint8_t){
      if(key==83){host^=NumLockBit;++numToggles;}
      if(key==57)++capsToggles;
      assert(key!=6);
      return true;
    });
    if(numToggles==1)lock.cancel(ms);
  }
  assert(lock.result==LockCancelled&&numToggles==2&&!capsToggles&&!host&&!lock.active());

  // The vault types letters correctly with Caps Lock on, without toggling it or altering Ctrl+L.
  Pad vaultPad;
  vaultPad.ready=true;vaultPad.key[0].down=true;
  assert(vaultPad.oneShot.begin(0,3,10,1000));
  const uint8_t shots[]={4,0,4,2,15,1};
  memcpy(vaultPad.oneShot.strokes,shots,sizeof(shots));vaultPad.oneShot.bytes=sizeof(shots);
  assert(vaultPad.oneShot.end(1000));vaultPad.oneShot.arm(1000);
  host=CapsLockBit;tud_hid_set_report_cb(0,1,HID_REPORT_TYPE_OUTPUT,&host,1);
  Output vaultUsb;
  vaultUsb.online=true;vaultUsb.mute=false;
  vaultUsb.tick(vaultPad,1010);assert(lastID==1&&lastHid[2]==4&&lastHid[0]==2);
  vaultUsb.tick(vaultPad,1030);assert(lastHid[2]==0);
  vaultUsb.tick(vaultPad,1042);assert(lastHid[2]==4&&lastHid[0]==0);
  vaultUsb.tick(vaultPad,1062);assert(lastHid[2]==0);
  vaultUsb.tick(vaultPad,1074);assert(lastHid[2]==15&&lastHid[0]==1&&reportedLocks==CapsLockBit);
  reportedLocks=UnknownLocks;
  puts("PASS host LED reception, latched Num Lock layer, acknowledged lock changes, timeout, rollback and vault Caps Lock correction");
}

void checkOneShot(){
  Device d;d.boot();
  d.expect("FP1 OPEN","FP1 READY");
  d.expect("FP1 VBEGIN 0 2 45","FP1 ERR CALIBRATE");
  d.p.cfg.rest[0]=d.p.cfg.rest[1]=8000;
  d.p.cfg.floor[0]=10000;d.p.cfg.floor[1]=6000;
  d.p.saved=d.p.cfg;d.p.resetKeys();
  d.expect("FP1 VBEGIN 0 2 45","FP1 OK");
  d.expect("FP1 VPUT 1 04020700","FP1 ERR RANGE");
  d.expect("FP1 VEND","FP1 ERR RANGE");
  d.expect("FP1 VBEGIN 0 2 45","FP1 OK");
  d.expect("FP1 VPUT 0 04100700","FP1 ERR RANGE");
  d.expect("FP1 VBEGIN 0 2 45","FP1 OK");
  d.expect("FP1 VPUT 0 04020700","FP1 OK");
  d.expect("FP1 VEND","FP1 OK");
  uint8_t keyboard[8]={};
  assert(!d.p.oneShot.output(1,d.ms,keyboard)); // Muted configuration has no armed shot.
  d.expect("FP1 PLAY","FP1 OK");
  assert(!d.p.oneShot.output(0,d.ms,keyboard));
  assert(!d.p.oneShot.output(2,d.ms,keyboard)); // The other switch cannot trigger it.
  assert(!d.p.oneShot.output(3,d.ms,keyboard));
  assert(d.p.oneShot.output(1,d.ms,keyboard)&&keyboard[2]==4&&keyboard[0]==2);
  assert(d.p.oneShot.output(1,d.ms+20,keyboard)&&!keyboard[2]);
  assert(d.p.oneShot.output(1,d.ms+32,keyboard)&&keyboard[2]==7);
  assert(d.p.oneShot.output(1,d.ms+70,keyboard)&&!keyboard[2]);
  for(auto value:d.p.oneShot.strokes)assert(!value);
  assert(d.p.oneShot.output(0,d.ms+90,keyboard)&&!keyboard[2]);
  assert(!d.p.oneShot.output(1,d.ms+100,keyboard)); // Only once.
  d.expect("FP1 OPEN","FP1 READY");
  d.expect("FP1 VBEGIN 1 1 2","FP1 OK");
  d.expect("FP1 VPUT 0 1d00","FP1 OK");
  d.expect("FP1 VEND","FP1 OK");
  d.expect("FP1 PLAY","FP1 OK");
  assert(!d.p.oneShot.output(2,d.ms+2100,keyboard)); // The deadline wins.
  d.expect("FP1 OPEN","FP1 READY");
  d.expect("FP1 VBEGIN 1 1 2","FP1 OK");
  d.expect("FP1 VPUT 0 1d00","FP1 OK");
  d.expect("FP1 VEND","FP1 OK");
  d.expect("FP1 PLAY","FP1 OK");
  assert(d.p.oneShot.output(2,d.p.oneShot.expiry-10,keyboard)&&keyboard[2]==29);
  assert(d.p.oneShot.output(2,d.p.oneShot.expiry+5,keyboard)&&!keyboard[2]);
  assert(d.p.oneShot.output(2,d.p.oneShot.expiry+100,keyboard)&&!keyboard[2]); // Suppress until release.
  assert(d.p.oneShot.output(0,d.p.oneShot.expiry+110,keyboard));
  d.expect("FP1 OPEN","FP1 READY");
  d.expect("FP1 VBEGIN 0 1 45","FP1 OK");
  d.expect("FP1 VPUT 0 1d00","FP1 OK");
  d.expect("FP1 VEND","FP1 OK");
  d.p.watch(d.ms,false);
  assert(d.p.oneShot.stage==OneShot::Empty);
  for(auto value:d.p.oneShot.strokes)assert(!value);
  assert(!d.data.writes);
  puts("PASS one-shot queue isolation, physical trigger, timeout, disconnect, memory zeroing and no data-flash writes");
}

void checkWindowsWebShot(){
  Device device;
  device.boot();
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 VWEB 0 19 45","FP1 ERR CALIBRATE");
  device.expect("FP1 REST","FP1 OK");
  device.x=10200;device.y=6100;
  device.expect("FP1 DOWN","FP1 CFG");
  device.x=8200;device.y=8100;
  device.expect("FP1 SAVE","FP1 CFG");
  const auto flashWrites=device.data.writes;
  auto &pad=device.p;
  auto &shot=pad.oneShot;
  const auto upload=[&](const char *address,bool french,bool accepted){
    const unsigned size=strlen(address);
    char line[Packet];
    snprintf(line,sizeof line,"FP1 VWEB 0 %u 45%s",size,french?" 1":"");
    device.expect(line,"FP1 OK");
    for(unsigned offset=0;offset<size;offset+=48){
      int pos=snprintf(line,sizeof line,"FP1 VPUT %u ",offset);
      for(unsigned i=offset;i<size&&i<offset+48;++i)
        pos+=snprintf(line+pos,sizeof line-pos,"%02x",unsigned(uint8_t(address[i])));
      device.expect(line,accepted?"FP1 OK":"FP1 ERR RANGE");
    }
  };
  const char *unsafe[]={"https://example.test/A&B","https://example.test/%TEMP%","https://example.test/ bad",
                        "https://example.test/\"","https://user@example.test/","https://example.test/|",
                        "https://example.test/\r\n"};
  for(const char *address:unsafe){
    upload(address,false,false);
    assert(shot.stage==OneShot::Empty);
  }
  const char *malformed[]={"http://example.test/","https:///not-a-host","https://example.test:65536/",
                           "https://example.test:/"};
  for(const char *address:malformed){
    upload(address,false,true);
    device.expect("FP1 VEND","FP1 ERR RANGE");
    assert(shot.stage==OneShot::Empty);
  }
  char maximum[OneShot::Max+1];
  const char root[]="https://example.test/";
  memcpy(maximum,root,sizeof root-1);
  memset(maximum+sizeof root-1,'a',sizeof maximum-sizeof root);
  maximum[sizeof maximum-1]=0;
  upload(maximum,false,true);
  device.expect("FP1 VEND","FP1 OK");
  device.expect("FP1 VCLEAR","FP1 OK");
  assert(shot.stage==OneShot::Empty);

  const char address[]="https://example.test/A?x=1#q";
  upload(address,false,true);
  device.expect("FP1 VEND","FP1 OK");
  device.expect("FP1 PLAY","FP1 OK");
  assert(shot.stage==OneShot::Armed&&shot.windows);
  const auto keyInput=[&](unsigned mask){
    pad.key[0].down=mask&1;pad.key[1].down=mask&2;pad.outputs=mask;
  };
  Output usb;
  usb.online=true;usb.mute=false;usb.count=1;usb.queue[0][2]=44;
  pad.ext.reportDelay=10;
  pad.dial.pending=2;
  const unsigned begin=device.ms+20;
  const auto priorLocks=reportedLocks;
  reportedLocks=CapsLockBit;
  hidOnline=hidFree=hidAccept=true;
  keyInput(1);
  unsigned delivered=0,openedAt=0,previousAt=0;
  char typed[sizeof address]={};
  for(unsigned elapsed=0;elapsed<4000;++elapsed){
    const unsigned now=begin+elapsed;
    hidAccept=(delivered!=2||elapsed>=400)&&(delivered!=15||elapsed>=1300);
    hidFree=elapsed%97<70;
    const unsigned before=hidReportCount[1];
    usb.tick(pad,now);
    if(hidReportCount[1]==before)continue;
    assert(lastHidLength==8&&lastID==1);
    const unsigned usage=lastHid[2],mods=lastHid[0];
    if(delivered==1)assert(usage==21&&mods==8);
    else if(delivered==3)assert(usage==4&&mods==1&&now-openedAt>=500);
    else if(delivered==5+2*strlen(address))assert(usage==40&&!mods);
    else if(delivered%2){
      char c=0;
      if(usage>=4&&usage<=29)c=char(((mods&2)?'a':'A')+usage-4); // Caps Lock remains on.
      else if(usage==56)c=mods?'?':'/';
      else if(usage==51&&mods==2)c=':';
      else if(usage==55&&!mods)c='.';
      else if(usage==46&&!mods)c='=';
      else if(usage==30&&!mods)c='1';
      else if(usage==32&&mods==2)c='#';
      assert(c);typed[(delivered-5)/2]=c;
    }else{
      assert(!usage&&!mods);
      if(delivered==2)openedAt=now;
    }
    if(delivered)assert(now-previousAt>=((delivered&1)?13:19));
    previousAt=now;++delivered;
  }
  assert(delivered==7+2*strlen(address)&&!strcmp(typed,address));
  assert(shot.stage==OneShot::WaitForRelease&&!shot.bytes&&!pad.dial.pending);
  for(auto byte:shot.strokes)assert(!byte);
  hidFree=hidAccept=true;
  keyInput(2);usb.tick(pad,begin+4010);
  assert(shot.stage==OneShot::WaitForRelease);
  keyInput(0);usb.tick(pad,begin+4020);
  assert(shot.stage==OneShot::Empty&&device.data.writes==flashWrites);
  reportedLocks=priorLocks;

  uint8_t usage=0,mods=0;
  assert(OneShot::webStroke('a',true,usage,mods)&&usage==20&&mods==0);
  assert(OneShot::webStroke('m',true,usage,mods)&&usage==51&&mods==0);
  assert(OneShot::webStroke('/',true,usage,mods)&&usage==55&&mods==2);
  assert(OneShot::webStroke('#',true,usage,mods)&&usage==32&&mods==64);

  device.ms=UINT32_MAX-220;
  device.expect("FP1 OPEN","FP1 READY");
  upload(address,true,true);
  device.expect("FP1 VEND","FP1 OK");
  device.expect("FP1 PLAY","FP1 OK");
  const unsigned wrap=device.ms+20;
  shot.expiry=wrap+820; // The chosen key is pressed close to the deadline.
  Output aborted;
  aborted.online=true;aborted.mute=false;
  keyInput(1);
  unsigned last=0;
  for(unsigned elapsed=0;elapsed<1100;++elapsed){
    hidAccept=elapsed<760||elapsed>=920;
    const unsigned before=hidReportCount[1];
    aborted.tick(pad,wrap+elapsed);
    if(hidReportCount[1]==before)continue;
    assert(lastHid[2]!=40); // An expired launch never submits a partially entered link.
    last=elapsed;
  }
  assert(lastHid[2]==0&&last>=920&&shot.stage==OneShot::WaitForRelease&&!shot.bytes);
  for(auto byte:shot.strokes)assert(!byte);
  hidAccept=true;keyInput(0);aborted.tick(pad,wrap+1100);
  assert(shot.stage==OneShot::Empty);
  puts("PASS Windows web shot, HTTPS-only payloads, cold USB stalls, Caps Lock, expiry and rollover");
}

void checkAzerty(){
  Device device;device.boot();
  device.expect("FP1 OPEN","FP1 READY 1.53.0 PCB5");
  device.expect("FP1 REST","FP1 OK");
  device.x=10200;device.y=6100;
  device.expect("FP1 DOWN","FP1 CFG");
  device.x=8200;device.y=8100;
  const auto profile=[](){
    Extended result;
    result.usbOptions=HidRadial|AzertyText;
    return result;
  }();
  assert(valid(profile)&&enabledHid(profile.usbOptions)==(HidDefault|HidRadial));
  auto &pad=device.p;
  device.expect("FP1 XINFO 24","FP1 XINFO 24 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.expect("FP1 XINFO 25","FP1 XINFO 25 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 SAVE","FP1 CFG");
  device.boot();
  assert(pad.ext.usbOptions==(HidRadial|AzertyText));
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 XINFO 24","FP1 XINFO 24 2472");
  device.expect("FP1 XGET 0","FP1 ERR TEXT_LAYOUT_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR TEXT_LAYOUT_UPDATE");

  device.expect("FP1 VBEGIN 0 1 45","FP1 OK");
  device.expect("FP1 VPUT 0 2740","FP1 ERR RANGE");
  device.expect("FP1 VBEGIN 0 1 45 2","FP1 ERR RANGE");
  device.expect("FP1 VBEGIN 0 1 45 1","FP1 OK");
  device.expect("FP1 VPUT 0 0440","FP1 ERR RANGE");
  device.expect("FP1 VBEGIN 0 7 45 1","FP1 OK");
  device.expect("FP1 VPUT 0 0f011e0227403300100235006402","FP1 OK");
  device.expect("FP1 VEND","FP1 OK");
  device.expect("FP1 PLAY","FP1 OK");
  const uint32_t start=device.ms;
  const uint8_t expected[][2]={{15,1},{30,0},{39,64},{51,2},{16,0},{53,0},{100,2}};
  uint8_t report[8]={};
  for(unsigned i=0;i<7;++i){
    assert(pad.oneShot.output(1,start+i*32,report));
    pad.oneShot.adjustCapsLock(report);
    assert(report[2]==expected[i][0]&&report[0]==expected[i][1]);
  }
  assert(pad.oneShot.output(1,start+224,report)&&!report[2]&&!report[0]);
  assert(pad.oneShot.output(0,start+225,report)&&!pad.oneShot.azerty);
  puts("PASS French keyboard settings, legacy protocol gating, AltGr and ISO typing, Caps Lock and one-shot erase");
}

template<class Tick> void printKeyChanges(Tick tick){
  uint8_t last=0;
  fputs("reports",stdout);
  for(uint32_t ms=0;ms<=512;++ms){
    const HidState report=tick(ms);
    if(report.keys[2]!=last){
      last=report.keys[2];
      printf(" %u",unsigned(last));
    }
  }
  puts("");
}

void checkRtMatch(){
  constexpr uint16_t control[]={4,25,8,8};
  constexpr unsigned duration=2000;
  Key key;
  Analog full;
  const auto move=[&](int travel,uint32_t us) {key.tick(control,travel,full,duration,us,travel>=990);};
  move(1000,0);assert(!key.down);
  move(0,250);move(600,500);assert(key.down);
  move(500,750);assert(!key.down); // Ordinary rapid trigger never waits for RT Match.
  move(1000,1000);assert(key.down);
  move(900,1250);move(985,1500);move(945,3000);
  assert(key.down&&key.holdingRebound);
  move(940,3250);assert(key.down&&!key.holdingRebound&&key.extreme==940);
  move(861,3500);assert(key.down);
  move(860,3750);assert(!key.down);
  move(1000,4000);move(930,4250);
  assert(key.down&&key.holdingRebound);
  move(0,4500);assert(!key.down&&!key.holdingRebound); // Neutral releases immediately.
  move(1000,0xfffff900);move(940,0xffffff00);
  move(920,1743);assert(key.down&&key.holdingRebound);
  move(910,1744);assert(key.down&&!key.holdingRebound&&key.extreme==910);
  key.reset();full.rtEnd=95;
  move(0,0);move(1000,250);move(850,500);
  assert(!key.down&&!key.holdingRebound);
  key.reset();full.rtEnd=100;
  key.tick(control,0,full,0,0,false);
  key.tick(control,1000,full,0,250,true);
  key.tick(control,850,full,0,500,false);
  assert(!key.down&&!key.holdingRebound);

  RawFlash data;
  FullRecord staging={};
  FullJournal<RawFlash> journal(data,staging);
  Settings cfg;
  cfg.rest[0]=8200;cfg.rest[1]=8100;cfg.floor[0]=10200;cfg.floor[1]=6100;
  Extended ext;
  ext.step(1,30)={EndProgram,0,0};
  struct ScriptRecordFixture {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[ScriptExtBytes];
    uint32_t crc;
  } previous={FullRecord::ScriptSignature,7,cfg,{},0};
  memcpy(previous.extension,&ext,ScriptExtBytes);
  previous.crc=crc32(reinterpret_cast<const uint8_t*>(&previous),offsetof(ScriptRecordFixture,crc));
  data.put(2048,previous);
  Settings restored;
  Extended profile;
  assert(journal.load(restored,profile)&&journal.seq==7);
  assert(!memcmp(&profile,&ext,sizeof ext));
  assert(!memcmp(&restored,&cfg,sizeof cfg));
  ext.rtMatchUs[0]=1200;
  assert(journal.save(cfg,ext)&&journal.load(restored,profile)&&journal.seq==8);
  assert(profile.rtMatchUs[0]==1200&&profile.rtMatchUs[1]==0&&profile.step(1,30).key==EndProgram);
  ext.rtMatchUs[1]=MaxRtMatchUs+1;
  assert(!journal.save(cfg,ext)&&journal.load(restored,profile)&&journal.seq==8);

  Device d;
  d.p.saved=cfg;d.p.savedExt=profile;
  d.p.session(true,d.ms);
  d.expect("FP1 XINFO 5","FP1 XINFO 5 2300\n");
  d.expect("FP1 XGET 2300","FP1 ERR RANGE");
  d.expect("FP1 XBEGIN","FP1 ERR RT_MATCH_UPDATE");
  d.expect("FP1 XINFO 6","FP1 XINFO 6 2304\n");
  d.expect("FP1 XGET 2300","FP1 XDATA 2300 b0040000\n");
  d.expect("FP1 XBEGIN","FP1 OK");
  puts("PASS full-stroke rebound timing, immediate neutral release, clock rollover, profile migration and versioned RT Match settings");
}

void checkGlobalRapidTrigger(){
  uint16_t control[]={4,40,7,8};
  Analog global{3,18,30,65,uint8_t(Analog::GlobalRt|1),1};
  assert(global.ok()&&global.globalRt()&&global.responseCurve()==1);
  Analog bad=global;
  bad.curve|=2;
  assert(!bad.ok());

  Key key;
  const auto move=[&](int depth){key.tick(control,depth,global);};
  move(180);move(410);assert(!key.armed&&!key.down);
  move(0);move(399);assert(key.armed&&!key.down);
  move(400);move(461);move(382);assert(key.down&&key.taps==1);
  move(381);assert(!key.down&&key.active);
  move(450);assert(!key.down);
  move(451);assert(key.down&&key.taps==2);
  move(181);assert(!key.down&&key.active);
  move(180);assert(!key.down&&!key.active);
  move(399);assert(!key.down);
  move(400);assert(key.down&&key.taps==3);

  // Fixed reset also overrides an unmet relative release distance.
  control[3]=40;
  move(0);move(400);move(181);assert(key.down);
  move(180);assert(!key.down&&!key.active);
  // Global release cannot be shallower than the re-press distance.
  control[3]=2;
  move(400);move(341);assert(key.down);
  move(330);assert(!key.down&&key.active);
  // Bottom-out filtering leaves the fixed reset point effective during the timer.
  key.tick(control,0,global,2000,0,false);
  key.tick(control,1000,global,2000,250,true);
  key.tick(control,860,global,2000,500,false);
  assert(key.down&&key.holdingRebound);
  key.tick(control,180,global,2000,750,false);
  assert(!key.down&&!key.active&&!key.holdingRebound);

  // Millimeter tuning applies the fractional fixed release in Global mode.
  FineHall fine{FineHall::Enabled|(2u<<4)};
  control[3]=40;
  key.tick(control,400,global,0,0,false,fine);
  key.tick(control,183,global,0,0,false,fine);
  assert(key.down);
  key.tick(control,182,global,0,0,false,fine);
  assert(!key.down&&!key.active);

  Pad pad;
  pad.ready=true;pad.cfg.rest[0]=2000;pad.cfg.floor[0]=12000;
  pad.cfg.rest[1]=12000;pad.cfg.floor[1]=2000;
  pad.cfg.v[1]=40;
  pad.ext.analog[0]=global;
  pad.scan(2000,12000);pad.scan(4300,12000);
  assert(pad.key[0].at==407&&pad.key[0].down);
  assert(valid(pad.ext)&&usesGlobalRt(pad.ext));

  RawFlash storage;
  FullRecord staging={};
  FullJournal<RawFlash> journal(storage,staging);
  Settings saved;
  Extended restored;
  assert(journal.save(pad.cfg,pad.ext)&&journal.load(saved,restored));
  assert(restored.analog[0].globalRt()&&restored.analog[0].responseCurve()==1);
  Device wire;
  wire.p.session(true,wire.ms);
  wire.expect("FP1 XINFO 29","FP1 XINFO 29 2480");
  wire.expect("FP1 XBEGIN","FP1 OK");
  wire.p.staging.extra=pad.ext;wire.p.uploaded=FineHallExtBytes;
  wire.expect("FP1 XEND","FP1 ERR RANGE");
  wire.p.ext=pad.ext;
  wire.expect("FP1 XGET 12","FP1 ERR GLOBAL_RT_UPDATE");
  wire.expect("FP1 XBEGIN","FP1 ERR GLOBAL_RT_UPDATE");
  wire.expect("FP1 XINFO 30","FP1 XINFO 30 2480");
  wire.expect("FP1 XGET 12","FP1 XDATA 12 8101");
  puts("PASS Global RT enter and fixed reset, fractional release, neutral guard, rebound, flash and wire compatibility");
}

void checkHallMultiSampling(){
  HallSampleClock clock;
  assert(!clock.due(249,false)&&clock.due(250,false));
  assert(clock.due(251,true));
  assert(!clock.due(312,true)&&clock.due(313,true));
  assert(!clock.due(375,true)&&clock.due(376,true));
  clock.last=UINT32_MAX-30;
  assert(!clock.due(30,true)&&clock.due(31,true));
  assert(clock.due(32,false)&&!clock.due(281,false)&&clock.due(282,false));

  HallSampleAverage average;
  int sample=0;
  for(unsigned i=0;i<40;++i){
    sample=i<30?16360:16200;
    assert(average.add(sample,40,true)==(i==39));
  }
  assert(sample==16320&&!average.count&&!average.sum);
  sample=5000;
  assert(!average.add(sample,4,true));
  sample=0;
  assert(average.add(sample,4,true)&&!average.count);
  for(unsigned i=0;i<4;++i){
    sample=i==3?2000:9000;
    assert(average.add(sample,0,true)==(i==3));
  }
  assert(sample==2000); // Standard uses its fourth sample, without averaging.

  Pad pad;
  pad.cfg.rest[0]=2000;pad.cfg.floor[0]=12000;
  pad.cfg.rest[1]=12000;pad.cfg.floor[1]=2000;
  auto &left=pad.ext.analog[0];
  auto &right=pad.ext.analog[1];
  left.curve=4u<<2;left.smoothing=1;
  right.curve=1u<<2;right.smoothing=1;
  pad.resetKeys();
  assert(pad.fastHallSampling()&&left.samples()==4&&right.samples()==1&&valid(pad.ext));
  for(unsigned i=0;i<4;++i)pad.sampleHall(2000,12000,63*i);
  assert(pad.key[0].armed&&pad.key[1].armed);
  pad.sampleHall(7000,9200,252);
  assert(!pad.key[0].down&&pad.key[1].down&&pad.outputs==2);
  pad.sampleHall(7000,9200,315);
  pad.sampleHall(2000,9200,378);
  assert(!pad.key[0].down);
  pad.sampleHall(2000,9200,441);
  assert(pad.raw[0]==4500&&pad.key[0].at==250&&pad.key[0].down);
  pad.sampleHall(0,9200,504);
  assert(!pad.key[0].armed&&!pad.key[0].down&&pad.key[1].down&&pad.outputs==2);

  // A pending average is discarded when the window changes.
  pad.sampleHall(10000,12000,567);
  left.curve=2u<<2;
  pad.sampleHall(2000,12000,630);
  assert(!pad.key[0].armed);
  pad.sampleHall(2000,12000,693);
  assert(pad.key[0].armed&&pad.raw[0]==2000&&pad.outputs==0);

  left.curve=Analog::GlobalRt|(8u<<2)|2;
  left.smoothing=Analog::SampleHighBit|8;
  assert(left.samples()==40&&left.globalRt()&&left.responseCurve()==2&&left.smoothingDivisor()==8&&valid(pad.ext));
  left.curve+=4;
  assert(!valid(pad.ext));
  left.curve-=4;
  RawFlash flash;
  FullRecord staging={};
  FullJournal<RawFlash> journal(flash,staging);
  Settings saved;
  Extended restored;
  assert(journal.save(pad.cfg,pad.ext)&&journal.load(saved,restored));
  assert(restored.analog[0].samples()==40&&restored.analog[1].samples()==1);
  Device wire;
  wire.p.session(true,wire.ms);
  wire.expect("FP1 XINFO 30","FP1 XINFO 30 2480");
  wire.expect("FP1 XBEGIN","FP1 OK");
  wire.p.staging.extra=restored;wire.p.uploaded=FineHallExtBytes;
  wire.expect("FP1 XEND","FP1 ERR RANGE");
  wire.p.ext=restored;
  wire.expect("FP1 XGET 12","FP1 ERR HALL_SAMPLING_UPDATE");
  wire.expect("FP1 XBEGIN","FP1 ERR HALL_SAMPLING_UPDATE");
  wire.expect("FP1 XINFO 31","FP1 XINFO 31 2480");
  wire.expect("FP1 XGET 12","FP1 XDATA 12 a288");
  puts("PASS Hall multi-sampling clock, independent windows, rails, flash and wire compatibility");
}

void checkSayoRtRange(){
  uint16_t control[]={4,40,7,8};
  Analog tune{3,10,uint8_t(Analog::RangedRt|20),65,0,1};
  Key key;
  const auto move=[&](int depth){key.tick(control,depth,tune);};
  move(360);assert(!key.armed&&!key.down);
  move(0);move(269);assert(!key.down);
  move(270);assert(key.down&&key.taps==1);
  move(960);move(571);assert(key.down);
  move(570);assert(!key.down);
  move(220);move(289);assert(!key.down);
  move(290);assert(key.down);
  move(100);assert(!key.down&&!key.active);
  move(269);assert(!key.down);
  move(270);assert(key.down&&key.taps==3);

  // The fixed actuation point is outside this range and works on a downward crossing.
  control[1]=10;
  tune.fixedRelease=5;tune.rtStart=Analog::RangedRt|30;tune.rtEnd=60;
  key.reset();
  move(0);move(99);assert(!key.down);
  move(100);assert(key.down);
  move(400);move(320);assert(!key.down);
  move(299);move(299);assert(!key.down);
  move(370);assert(key.down);
  move(50);assert(!key.down&&!key.active);
  tune.rest=12;tune.fixedRelease=2;control[1]=5;
  key.reset();move(0);move(120);assert(!key.down);
  move(121);assert(key.down);
  tune.rest=3;
  tune.fixedRelease=5;

  // Sweeps through the whole window count only the distance inside the window.
  control[1]=45;tune.fixedRelease=10;
  key.reset();
  move(0);move(980);assert(key.down);
  move(319);assert(!key.down);
  move(369);assert(!key.down);
  move(389);assert(key.down);
  // Narrow windows keep release at least as deep as re-press.
  control[3]=2;
  move(500);move(431);assert(key.down);
  move(430);assert(!key.down);

  // A wide end deadzone and a fractional start stay inside the configured limits.
  tune.rtStart=Analog::RangedRt|85;tune.rtEnd=95;
  control[1]=90;control[3]=8;
  FineHall fine{FineHall::Enabled|(4u<<(4*HallStart))};
  key.reset();
  key.tick(control,0,tune,0,0,false,fine);
  key.tick(control,923,tune,0,0,false,fine);
  assert(!key.down);
  key.tick(control,924,tune,0,0,false,fine);
  assert(key.down);
  key.tick(control,1000,tune,8000,100,true,fine);
  key.tick(control,870,tune,8000,200,false,fine);
  assert(!key.down&&!key.holdingRebound);

  // A zero-width range uses fixed actuation even when its boundary equals actuation.
  tune.rtStart=Analog::RangedRt|90;tune.rtEnd=90;
  key=Key{};move(0);move(899);assert(!key.down);
  move(900);move(100);assert(!key.down&&key.taps==1);

  Pad pad;
  pad.cfg.rest[0]=2000;pad.cfg.floor[0]=12000;
  pad.cfg.rest[1]=12000;pad.cfg.floor[1]=2000;
  tune.rtStart=Analog::RangedRt|75;tune.rtEnd=95;
  pad.ext.analog[0]=tune;
  assert(tune.ok()&&valid(pad.ext)&&usesExtendedRtRange(pad.ext));
  pad.ext.analog[0].curve=Analog::GlobalRt;
  assert(!valid(pad.ext));
  pad.ext.analog[0].curve=0;
  pad.ext.analog[0].rtEnd=74;
  assert(!valid(pad.ext));
  pad.ext.analog[0]=tune;
  RawFlash storage;
  FullRecord staging={};
  FullJournal<RawFlash> journal(storage,staging);
  Settings saved;
  Extended restored;
  assert(journal.save(pad.cfg,pad.ext)&&journal.load(saved,restored));
  assert(restored.analog[0].rangedRt()&&restored.analog[0].rangeStart()==75&&restored.analog[0].rtEnd==95);
  Device wire;
  wire.p.session(true,wire.ms);
  wire.expect("FP1 XINFO 31","FP1 XINFO 31 2480");
  wire.expect("FP1 XBEGIN","FP1 OK");
  wire.p.staging.extra=restored;wire.p.uploaded=FineHallExtBytes;
  wire.expect("FP1 XEND","FP1 ERR RANGE");
  wire.p.ext=restored;
  wire.expect("FP1 XGET 10","FP1 ERR RANGED_RT_UPDATE");
  wire.expect("FP1 XBEGIN","FP1 ERR RANGED_RT_UPDATE");
  wire.expect("FP1 XINFO 32","FP1 XINFO 32 2480");
  wire.expect("FP1 XGET 10","FP1 XDATA 10 cb5f");
  puts("PASS Sayo range entry, clipped delta tracking, fixed actuation and release, precision, persistence and wire compatibility");
}

void checkDks(){
  Pad pad;
  pad.ready=true;
  pad.key[0].armed=true;
  pad.ext.maps[0][0].mode=DynamicKeystrokes;
  auto &profile=pad.ext.dynamic[0][0];
  profile.shallow=250;profile.deep=750;
  profile.rows[0]={1,{4,5,0},43};
  profile.rows[1]={0,{6,0,0},4};
  profile.rows[2]={0,{7,0,0},48};
  profile.rows[3]={0,{8,0,0},64};
  Actions actions;
  const auto enter=[&](int at,uint32_t ms){pad.key[0].at=at;return actions.tick(pad,ms);};
  const auto matches=[](const HidState &out,uint8_t mods,uint8_t a=0,uint8_t b=0,uint8_t c=0){
    assert(out.keys[0]==mods&&out.keys[2]==a&&out.keys[3]==b&&out.keys[4]==c&&out.keys[5]==0);
  };
  matches(enter(800,0),0);
  matches(enter(0,1),0);
  matches(enter(249,2),0);
  matches(enter(250,3),1,4,5);
  matches(enter(750,4),1,4,5,6);
  matches(enter(800,28),1,4,5);
  matches(enter(749,29),1,4,5,7);
  matches(enter(250,30),1,4,5,7);
  matches(enter(249,31),0,8);
  matches(enter(0,55),0);
  matches(enter(900,56),1,4,5,6);
  pad.key[0].armed=false;
  matches(enter(900,57),0);
  pad.key[0].armed=true;
  matches(enter(800,58),0);
  pad.outputs=1;pad.key[1].armed=true;pad.key[1].down=true;
  matches(enter(0,59),0,27);

  RawFlash data;
  FullRecord staging={};
  FullJournal<RawFlash> journal(data,staging);
  Settings cfg;
  cfg.rest[0]=8200;cfg.rest[1]=8100;cfg.floor[0]=10200;cfg.floor[1]=6100;
  Extended ext;
  ext.rtMatchUs[1]=4500;
  struct MatchRecordFixture {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[MatchExtBytes];
    uint32_t crc;
  } previous={FullRecord::MatchSignature,9,cfg,{},0};
  memcpy(previous.extension,&ext,MatchExtBytes);
  previous.crc=crc32(reinterpret_cast<const uint8_t*>(&previous),offsetof(MatchRecordFixture,crc));
  data.put(2048,previous);
  Settings settings;
  Extended restored;
  assert(journal.load(settings,restored)&&!memcmp(&ext,&restored,sizeof ext));
  assert(journal.save(cfg,pad.ext)&&journal.load(settings,restored)&&!memcmp(&pad.ext,&restored,sizeof restored));
  assert(usesDynamicProfile(restored));
  Device device;
  device.p.savedExt=restored;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 6","FP1 XINFO 6 2304");
  device.expect("FP1 XBEGIN","FP1 ERR DKS_UPDATE");
  device.expect("FP1 XINFO 7","FP1 XINFO 7 2400");
  device.expect("FP1 XGET 2304","FP1 XDATA 2304 fa00ee02");
  puts("PASS dynamic keystroke travel crossings, chord holds and taps, neutral arming, profile migration and version gating");
}

void checkDksOutputs(){
  Pad pad;
  pad.ready=true;
  pad.key[0].armed=true;
  pad.ext.maps[0][0].mode=DynamicKeystrokes;
  auto &profile=pad.ext.dynamic[0][0];
  profile.deep=750;
  profile.rows[0]={1,{4,250,2},11};
  profile.rows[1]={1,{0,0,0},4};
  profile.rows[2]={128,{0,0,0},48};
  profile.rows[3]={5,{31,0,0},64};
  auto &kinds=pad.ext.dynamicOutput[0][0];
  kinds[0]=DksMouse;kinds[1]=DksMedia;kinds[2]=DksGamepad;kinds[3]=DksSequenceFirst+3;
  assert(valid(pad.ext)&&usesDksOutputs(pad.ext));
  const Step script[]={{ScriptMode,3,0},{KeyDownRegister,ParameterFirst,0},
    {SleepRegister,ParameterFirst+1,0},{KeyUpRegister,ParameterFirst,0},{EndProgram,0,0}};
  for(unsigned i=0;i<sizeof script/sizeof *script;++i)pad.ext.step(3,i)=script[i];
  Actions actions;
  const auto enter=[&](int at,uint32_t ms){pad.key[0].at=at;return actions.tick(pad,ms);};
  (void)enter(0,0);
  auto state=enter(260,1);
  assert(state.buttons==1&&state.motion[MouseX]==4&&state.motion[MouseY]==6&&state.motion[MouseWheel]==2);
  state=enter(300,2);
  assert(state.buttons==1&&!state.motion[MouseX]);
  state=enter(750,51);
  assert(state.buttons==1&&state.motion[MouseX]==4&&state.media==MediaUsages[1]);
  state=enter(740,77);
  assert(!state.buttons&&!state.media&&state.gamepad[GamepadButtonBytes-1]==128);
  state=enter(0,81);
  assert(!state.gamepad[GamepadButtonBytes-1]&&state.keys[2]==5);
  assert(enter(0,111).keys[2]==5);
  assert(!enter(0,112).keys[2]);
  (void)enter(900,120);
  assert(enter(0,124).keys[2]==5);
  actions.cancelPrograms();
  assert(!enter(0,125).keys[2]);
  kinds[1]=DksOutputEnd;
  assert(!valid(pad.ext));
  kinds[1]=DksMedia;

  RawFlash data;
  FullRecord staging={};
  FullJournal<RawFlash> journal(data,staging);
  Settings cfg;
  cfg.rest[0]=8200;cfg.rest[1]=8100;cfg.floor[0]=10200;cfg.floor[1]=6100;
  struct KeyboardDksRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[KeyboardDksExtBytes];
    uint32_t crc;
  } previous={FullRecord::DksSignature,9,cfg,{},0};
  Extended keyboard;
  keyboard.maps[0][0].mode=DynamicKeystrokes;
  keyboard.dynamic[0][0].rows[0]={0,{4,0,0},3};
  keyboard.rtMatchUs[1]=4500;
  memcpy(previous.extension,&keyboard,KeyboardDksExtBytes);
  previous.crc=crc32(reinterpret_cast<const uint8_t*>(&previous),offsetof(KeyboardDksRecord,crc));
  data.put(2048,previous);
  Settings settings;
  Extended restored;
  assert(journal.load(settings,restored)&&!memcmp(&keyboard,&restored,sizeof restored));
  assert(journal.save(cfg,pad.ext)&&journal.load(settings,restored)&&!memcmp(&pad.ext,&restored,sizeof restored));
  Device device;
  device.p.savedExt=restored;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 7","FP1 XINFO 7 2400");
  device.expect("FP1 XBEGIN","FP1 ERR DKS_OUTPUT_UPDATE");
  device.expect("FP1 XINFO 8","FP1 XINFO 8 2416");
  device.expect("FP1 XGET 2400","FP1 XDATA 2400 03010207000000000000000000000000");
  puts("PASS dynamic mouse, media, gamepad and parameterized sequence outputs, prior profile migration and new wire format");
}

void checkDeviceControls(){
  Pad pad;
  pad.saved.rest[0]=8200;pad.saved.rest[1]=8100;
  pad.saved.floor[0]=10200;pad.saved.floor[1]=6100;
  pad.savedExt.socd=Neutral;
  pad.savedExt.analog[0].smoothing=pad.savedExt.analog[1].smoothing=1;
  pad.savedExt.ledMode=3;pad.savedExt.ledLevel=70;pad.savedExt.ledRate=45;
  pad.session(false,0);
  pad.scan(8200,8100);pad.scan(10000,6500);
  assert(pad.outputs==0);
  pad.control(ToggleSocd);pad.scan(10000,6500);
  assert(pad.outputs==3&&pad.ext.socd==Neutral);
  pad.control(ToggleSocd);pad.scan(10000,6500);
  assert(pad.outputs==0);
  pad.control(LedOff);assert(!pad.ext.ledMode);
  pad.control(LedOn);assert(pad.ext.ledMode==3);
  pad.control(LedNextEffect);assert(pad.ext.ledMode==4);
  pad.control(LedToggle);assert(!pad.ext.ledMode);
  pad.control(LedToggle);assert(pad.ext.ledMode==4);
  for(unsigned i=0;i<30;++i){pad.control(LedBrighter);pad.control(LedFaster);}
  assert(pad.ext.ledLevel==255&&pad.ext.ledRate==100);
  for(unsigned i=0;i<30;++i){pad.control(LedDimmer);pad.control(LedSlower);}
  assert(!pad.ext.ledLevel&&pad.ext.ledRate==1);
  pad.session(true,0);
  pad.control(ToggleSocd);pad.control(LedOff);
  assert(pad.socdEnabled&&pad.ext.ledMode==3&&pad.ext.ledLevel==70&&pad.ext.ledRate==45);

  pad.savedExt.maps[0][1].mode=DeviceControl;
  pad.savedExt.maps[0][1].code=ToggleSocd;
  pad.session(false,0);
  Output output;
  hidOnline=hidFree=true;
  output.tick(pad,1);
  pad.scan(8200,8100);pad.scan(10000,6500);
  output.tick(pad,2);
  assert(!pad.socdEnabled&&output.latest[2]==29&&output.latest[3]==0);
  output.tick(pad,3);
  assert(!pad.socdEnabled); // Holding a switch never repeats a local command.
  pad.scan(10000,8100);output.tick(pad,4);
  pad.scan(10000,6500);output.tick(pad,5);
  assert(pad.socdEnabled);

  pad.savedExt.maps[0][0].mode=DynamicKeystrokes;
  auto &profile=pad.savedExt.dynamic[0][0];
  profile.rows[0]={LedOn,{0,0,0},1};
  profile.rows[1]={LedBrighter,{0,0,0},4};
  profile.rows[2]={LedNextEffect,{0,0,0},16};
  profile.rows[3]={LedOff,{0,0,0},64};
  for(auto &kind:pad.savedExt.dynamicOutput[0][0])kind=DksDevice;
  assert(valid(pad.savedExt)&&usesDeviceControls(pad.savedExt));
  pad.session(false,0);
  Actions actions;
  pad.key[0].armed=true;
  const auto sample=[&](int at,uint32_t ms){
    pad.key[0].at=at;
    const auto state=actions.tick(pad,ms);
    for(unsigned i=0;i<state.deviceCount;++i)pad.control(state.deviceActions[i]);
    return state.deviceCount;
  };
  assert(!sample(0,0));
  assert(sample(800,1)==2&&pad.ext.ledMode==3&&pad.ext.ledLevel==86);
  assert(!sample(800,50)&&pad.ext.ledLevel==86);
  assert(sample(0,60)==2&&!pad.ext.ledMode&&pad.lastLedEffect==4);
  pad.ext.dynamic[0][0].rows[0].mods=4;
  assert(!valid(pad.ext));

  Device device;
  device.p.savedExt=pad.savedExt;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 8","FP1 XINFO 8 2416");
  device.expect("FP1 XBEGIN","FP1 ERR DEVICE_CONTROL_UPDATE");
  device.expect("FP1 XGET 0","FP1 ERR DEVICE_CONTROL_UPDATE");
  device.expect("FP1 XINFO 9","FP1 XINFO 9 2416");
  device.expect("FP1 XGET 2400","FP1 XDATA 2400 08080808000000000000000000000000");
  puts("PASS volatile LED and SOCD controls, hotkeys and travel crossings, and version gating");
}

void checkLayerSocd(){
  Pad pad;
  pad.saved.rest[0]=8200;pad.saved.rest[1]=8100;
  pad.saved.floor[0]=10200;pad.saved.floor[1]=6100;
  pad.savedExt.socd=Independent;
  pad.savedExt.analog[0].smoothing=pad.savedExt.analog[1].smoothing=1;
  pad.savedExt.analog[0].curve=2;
  pad.savedExt.socdPair[0]={LeftPriority,1,{12,14}};
  pad.savedExt.socdPair[1]={Neutral,0,{20,20}};
  pad.savedExt.maps[0][0].code=4;pad.savedExt.maps[0][1].code=5;
  pad.savedExt.maps[1][0].code=6;pad.savedExt.maps[1][1].code=7;
  pad.session(false,0);
  const auto scan=[&](int left,int right){for(unsigned i=0;i<30;++i)pad.scan(left,right);};
  scan(8200,8100);
  scan(10000,6500);
  assert(pad.outputs==3&&pad.outputsForLayer(0)==1&&pad.outputsForLayer(1)==0);
  Actions actions;
  assert(actions.tick(pad,1).keys[2]==4&&actions.tick(pad,2).keys[3]==0);
  actions.reset(1);
  assert(!actions.tick(pad,3).keys[2]);
  scan(10175,6128);
  assert(pad.outputsForLayer(0)==1);
  scan(10176,6128);
  assert(pad.key[0].at<980&&pad.outputsForLayer(0)==3&&pad.outputsForLayer(1)==0);
  actions.reset(0);
  const auto chord=actions.tick(pad,4);
  assert(chord.keys[2]==4&&chord.keys[3]==5);
  pad.control(ToggleSocd);
  scan(8200,8100);
  scan(10000,6500);
  assert(pad.outputsForLayer(0)==3&&pad.outputsForLayer(1)==3);
  pad.control(ToggleSocd);
  scan(10000,6500);
  assert(pad.outputsForLayer(0)==1&&pad.outputsForLayer(1)==0);
  pad.ext.socdPair[1]=SocdPair{};
  assert(pad.outputsForLayer(1)==3);
  pad.ext.socdPair[0].bottomBand[0]=101;
  assert(!valid(pad.ext));
  Arbitration override;
  assert(override.enter(true,false,650,0,LastOverride)==1);
  assert(override.enter(true,true,650,650,LastOverride)==2);
  assert(override.enter(true,false,650,0,LastOverride)==0);
  assert(override.enter(true,false,650,0,Independent)==1);
  assert(override.enter(true,false,650,0,LastOverride)==1);

  RawFlash data;
  FullRecord staging={};
  FullJournal<RawFlash> journal(data,staging);
  struct PriorControlRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[DeviceControlExtBytes];
    uint32_t crc;
  } previous={FullRecord::ControlSignature,11,pad.saved,{},0};
  Extended control;
  control.maps[0][0].mode=DeviceControl;
  control.maps[0][0].code=ToggleSocd;
  memcpy(previous.extension,&control,DeviceControlExtBytes);
  previous.crc=crc32(reinterpret_cast<const uint8_t*>(&previous),offsetof(PriorControlRecord,crc));
  data.put(2048,previous);
  Settings settings;
  Extended restored;
  assert(journal.load(settings,restored)&&!memcmp(&control,&restored,sizeof restored));
  assert(journal.save(pad.saved,pad.savedExt)&&journal.load(settings,restored));
  assert(!memcmp(&pad.savedExt,&restored,sizeof restored));
  Device device;
  device.p.savedExt=restored;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 9","FP1 XINFO 9 2416");
  device.expect("FP1 XGET 0","FP1 ERR LAYER_SOCD_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR LAYER_SOCD_UPDATE");
  device.expect("FP1 XINFO 10","FP1 XINFO 10 2428");
  device.expect("FP1 XGET 2416","FP1 XDATA 2416 04010c000e00010014001400");
  puts("PASS layer SOCD priority, raw bottom windows, runtime toggle, prior profile migration and new wire format");
}

void checkTimedActions(){
  Pad pad;
  pad.ready=true;
  pad.saved.rest[0]=8200;pad.saved.rest[1]=8100;
  pad.saved.floor[0]=10200;pad.saved.floor[1]=6100;
  auto &extra=pad.ext;
  extra.maps[0][0].mode=MultiTap;
  extra.maps[0][0].holdTicks=17;
  extra.timed[0][0][0]={DksKeyboard,3,{4,5,6}};
  extra.timed[0][0][1]={DksMedia,1,{}};
  extra.maps[0][1].mode=TimedToggle;
  extra.maps[0][1].holdTicks=23;
  extra.timed[0][1][0]={DksGamepad,128,{}};
  extra.maps[1][1].mode=LayerToggle;
  extra.socd=Neutral;
  assert(valid(extra)&&usesTimedModes(extra));
  Actions actions;
  const auto tick=[&](uint32_t ms,bool left=false,bool right=false){
    pad.key[0].down=left;
    pad.key[1].down=right;
    pad.outputs=(left?1u:0u)|(right?2u:0u);
    return actions.tick(pad,ms);
  };
  assert(!tick(10,true).keys[2]);
  const auto tap=tick(179);
  assert(tap.keys[0]==3&&tap.keys[2]==4&&tap.keys[3]==5&&tap.keys[4]==6);
  assert(!tick(203).keys[2]);
  assert(!tick(250,true).media&&!tick(419,true).media);
  assert(tick(420,true).media==MediaUsages[1]&&!tick(421).media);
  assert(!tick(500,true).keys[2]&&!tick(670).keys[2]);
  assert(!tick(800,false,true).gamepad[15]);
  assert(tick(810).gamepad[15]==128);
  assert(tick(900,false,true).gamepad[15]==128&&tick(1130,false,true).gamepad[15]==128);
  assert(tick(1140).gamepad[15]==128);
  actions.mode=1;
  assert(tick(1150).gamepad[15]==128);
  actions.mode=0;
  tick(1200,false,true);assert(!tick(1220).gamepad[15]);
  assert(!tick(1300,false,true).gamepad[15]&&!tick(1529,false,true).gamepad[15]);
  assert(tick(1530,false,true).gamepad[15]==128&&!tick(1540).gamepad[15]);
  tick(1600,false,true);assert(tick(1610).gamepad[15]==128);
  actions.reset(0);
  assert(!tick(1620).gamepad[15]);
  extra.timed[0][0][1]={DksMouse,8,{4,0xfe,1}};
  tick(1700,true);
  const auto mouse=tick(1870,true);
  assert(mouse.buttons==8&&mouse.motion[MouseX]==4&&mouse.motion[MouseY]==2&&mouse.motion[MouseWheel]==1);
  assert(tick(1919,true).motion[MouseX]==0&&tick(1920,true).motion[MouseX]==4&&!tick(1921).buttons);
  extra.timed[0][0][0]={DksDevice,ToggleSocd,{}};
  tick(2000,true);
  assert(tick(2010).deviceActions[0]==ToggleSocd&&tick(2011).deviceCount==0);
  extra.timed[0][0][1]={DksSequenceFirst,7,{}};
  extra.step(0,0)={ScriptMode,2,0}; // Momentary playback.
  extra.step(0,1)={KeyDownRegister,ParameterFirst,0};
  extra.step(0,2)={SleepMs,112,23};
  tick(2100,true);
  assert(tick(2270,true).keys[2]==7&&!tick(2280).keys[2]);
  assert(valid(extra));
  Pad mixed;
  mixed.ready=true;
  mixed.key[0].armed=true;
  mixed.ext.maps[0][0].mode=DynamicKeystrokes;
  mixed.ext.dynamic[0][0].rows[0].events=3;
  mixed.ext.dynamic[0][0].rows[0].mods=7;
  mixed.ext.dynamicOutput[0][0][0]=DksSequenceFirst;
  mixed.ext.maps[1][0].mode=MultiTap;
  mixed.ext.maps[1][0].holdTicks=0;
  mixed.ext.timed[1][0][1]={DksSequenceFirst,8,{}};
  mixed.ext.step(0,0)={ScriptMode,1,0}; // Toggle playback can outlast the travel crossing.
  mixed.ext.step(0,1)={KeyDownRegister,ParameterFirst,0};
  mixed.ext.step(0,2)={SleepMs,112,23};
  Actions coexist;
  coexist.tick(mixed,0);
  mixed.key[0].at=300;mixed.key[0].down=true;
  assert(coexist.tick(mixed,1).keys[2]==7);
  mixed.key[0].at=0;mixed.key[0].down=false;
  assert(coexist.tick(mixed,2).keys[2]==7);
  coexist.mode=1;mixed.key[0].at=300;mixed.key[0].down=true;
  const auto concurrent=coexist.tick(mixed,3);
  assert(concurrent.keys[2]==7&&concurrent.keys[3]==8);
  extra.timed[0][0][1].kind=DksOutputEnd;
  assert(!valid(extra));
  extra.timed[0][0][1].kind=DksSequenceFirst;

  RawFlash data;
  FullRecord staging={};
  FullJournal<RawFlash> journal(data,staging);
  struct PriorSocdRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[LayerSocdExtBytes];
    uint32_t crc;
  } previous={FullRecord::SocdSignature,12,pad.saved,{},0};
  Extended oldExtra;
  oldExtra.socdPair[1]={LastInput,1,{23,35}};
  memcpy(previous.extension,&oldExtra,LayerSocdExtBytes);
  previous.crc=crc32(reinterpret_cast<const uint8_t*>(&previous),offsetof(PriorSocdRecord,crc));
  data.put(2048,previous);
  Settings settings;
  Extended restored;
  assert(journal.load(settings,restored)&&!memcmp(&oldExtra,&restored,sizeof restored));
  assert(journal.save(settings,extra)&&journal.load(settings,restored)&&!memcmp(&extra,&restored,sizeof restored));
  Device device;
  device.p.savedExt=restored;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 10","FP1 XINFO 10 2428");
  device.expect("FP1 XGET 0","FP1 ERR TIMED_ACTIONS_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR TIMED_ACTIONS_UPDATE");
  device.expect("FP1 XINFO 11","FP1 XINFO 11 2468");
  device.expect("FP1 XGET 2428","FP1 XDATA 2428 08fc0000000407000000028000000000000000000000000000000000000000000000000000000000");
  puts("PASS timed taps and momentary holds, layer latch, device and scripted outputs, profile migration and wire gating");
}

void checkOledAnimation(){
  Pad pad;
  pad.saved.rest[0]=8200;pad.saved.rest[1]=8100;
  pad.saved.floor[0]=10200;pad.saved.floor[1]=6100;
  pad.session(false,0);
  auto &extra=pad.ext;
  extra.display=AnimatedGraphic;
  uint8_t *image=extra.bitmap;
  image[0]=2;
  image[1]=70;image[3]=16;
  for(unsigned i=0;i<8;++i)image[5+2*i]=255;
  image[21]=130;image[23]=18;image[24]=128;
  image[26]=128; // XOR the first pixel, then copy 1023 zero bytes.
  for(unsigned i=0;i<7;++i)image[27+2*i]=255;
  image[41]=254;
  assert(valid(extra));
  const OledAnimation clip{image};
  uint8_t bitmap[BitmapBytes];
  unsigned duration=0;
  assert(clip.draw(0,bitmap,duration)&&duration==70&&bitmap[0]==0);
  assert(clip.draw(1,bitmap,duration)&&duration==130&&bitmap[0]==128&&bitmap[1023]==0);
  assert(!clip.draw(2,bitmap,duration));
  image[41]=255;
  assert(!valid(extra));
  image[41]=254;
  image[24]=0;
  assert(valid(extra)); // The second frame may also be encoded independently.
  image[24]=128;
  image[4]=128;
  assert(!valid(extra));
  image[4]=0;
  image[1]=63;
  assert(!valid(extra));
  image[1]=70;
  image[1023]=1;
  assert(!valid(extra));
  image[1023]=0;

  Display panel;
  const uint32_t start=UINT32_MAX-50;
  panel.paint(pad,start);
  assert(panel.pix[0]==0&&panel.frameIndex==0);
  panel.paint(pad,start+69);
  assert(panel.pix[0]==0);
  panel.paint(pad,start+70);
  assert(panel.pix[0]==128&&panel.frameIndex==1);
  panel.paint(pad,start+199);
  assert(panel.pix[0]==128);
  panel.paint(pad,start+200);
  assert(panel.pix[0]==0&&panel.frameIndex==0);
  panel.paint(pad,start+270);
  assert(panel.pix[0]==128);
  ++pad.oledRevision;
  panel.paint(pad,start+271);
  assert(panel.pix[0]==0&&panel.frameIndex==0);
  panel.moved=1000;
  panel.paint(pad,1001);
  assert(!panel.animating);
  panel.paint(pad,2150);
  assert(panel.animating&&panel.frameIndex==0);

  Display paced;
  Wire.display=0x3d;
  paced.begin();
  paced.tick(pad,2300,500);
  assert(paced.unsentStrips==127&&paced.frameIndex==0);
  paced.tick(pad,2365,1000);
  assert(paced.unsentStrips==126&&paced.frameIndex==0);
  for(unsigned i=0;i<126;++i)paced.tick(pad,2366+i,1500+i*500);
  assert(paced.unsentStrips==0&&paced.frameIndex==0);
  paced.tick(pad,2493,64500);
  assert(paced.frameIndex==1&&paced.pix[0]==128);

  RawFlash flash;
  FullRecord staging={};
  FullJournal<RawFlash> journal(flash,staging);
  Extended restored;
  Settings settings;
  assert(journal.save(pad.saved,extra)&&journal.load(settings,restored));
  assert(!memcmp(&restored,&extra,sizeof restored));
  Device device;
  device.p.saved=pad.saved;device.p.savedExt=restored;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 11","FP1 XINFO 11 2468");
  device.expect("FP1 XGET 0","FP1 ERR OLED_ANIMATION_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR OLED_ANIMATION_UPDATE");
  device.expect("FP1 XINFO 12","FP1 XINFO 12 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 0005");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=restored;
  device.p.staging.extra.bitmap[41]=255;
  device.p.uploaded=TimedExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  assert(!memcmp(&device.p.ext,&restored,sizeof restored));
  puts("PASS OLED animation decoding, frame delivery, loop timing, flash journal and protocol protection");
}

void checkWindowsGbk(){
  assert(validFlow({WindowsGbk,0xd0,0xd6},0));
  assert(validFlow({WindowsGbk,0x80,0},0));
  assert(!validFlow({WindowsGbk,0x7f,0xd6},0));
  assert(!validFlow({WindowsGbk,0x1b,0},0));
  Pad pad;
  pad.saved.rest[0]=8200;pad.saved.rest[1]=8100;
  pad.saved.floor[0]=10200;pad.saved.floor[1]=6100;
  pad.session(false,0);
  pad.ext.step(0,0)={WindowsGbk,0xd0,0xd6};
  pad.ext.step(1,0)={WindowsGbk,0x80,0};
  assert(valid(pad.ext)&&usesWindowsGbk(pad.ext));
  Actions actions;
  auto &program=actions.programs[0];
  program.start(0,0);
  // CP936 D6D0 is decimal 54992. The first keypad digit is zero to select ANSI.
  const uint8_t pair[]={0,98,0,93,0,92,0,97,0,97,0,90,0,0,0};
  for(unsigned phase=0;phase<sizeof pair;++phase){
    const auto out=actions.tick(pad,phase*20);
    assert(out.keys[2]==pair[phase]&&out.keys[0]==(phase<13?4:0));
  }
  assert(program.id<0);
  program.start(1,400);
  const uint8_t euro[]={0,98,0,89,0,90,0,96,0,0,0}; // Alt+0128.
  for(unsigned phase=0;phase<sizeof euro;++phase){
    const auto out=actions.tick(pad,400+phase*20);
    assert(out.keys[2]==euro[phase]&&out.keys[0]==(phase<9?4:0));
  }
  assert(program.id<0);

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 26","FP1 XINFO 26 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;device.p.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.expect("FP1 XINFO 27","FP1 XINFO 27 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;device.p.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 XINFO 26","FP1 XINFO 26 2472");
  device.expect("FP1 XGET 0","FP1 ERR WINDOWS_GBK_UPDATE");
  puts("PASS Windows GBK Alt timing, single and double byte codes, validation and wire protection");
}

void checkKeyPatterns(){
  Pad pad;
  pad.saved.rest[0]=8200;pad.saved.rest[1]=8100;
  pad.saved.floor[0]=10200;pad.saved.floor[1]=6100;
  pad.session(false,0);
  auto &e=pad.ext;
  auto &left=e.maps[0][0];
  Actions actions;
  const auto tick=[&](uint32_t ms,bool l=false,bool r=false){
    pad.key[0].down=l;pad.key[1].down=r;
    pad.outputs=(l?1u:0u)|(r?2u:0u);
    return actions.tick(pad,ms);
  };

  left={TwoStep,1,25,2,40};
  assert(valid(e)&&usesKeyPatternProfile(e));
  auto report=tick(10,true);
  assert(report.keys[0]==1&&!report.keys[2]);
  assert(!tick(29,true).keys[2]&&tick(30,true).keys[2]==25);
  assert(tick(35).keys[2]==25);
  tick(40,true);tick(45);
  tick(50,true);tick(55); // Two taps arrive before the first release shortcut.
  assert(!tick(60).keys[2]);
  report=tick(61);
  assert(report.keys[0]==2&&!report.keys[2]&&tick(81).keys[2]==40);
  assert(!tick(111).keys[2]);
  assert(tick(112).keys[0]==1&&tick(131).keys[2]==25);
  tick(161);tick(162);
  assert(tick(182).keys[2]==40&&!tick(212).keys[2]);
  assert(tick(232).keys[2]==25);
  tick(262);tick(263);
  assert(tick(283).keys[2]==40&&!tick(313).keys[2]);

  actions.reset(0);
  left={OrderedKeys,4,5,6,7};
  report=tick(320,true);
  assert(report.keys[2]==4&&!report.keys[3]);
  assert(tick(322,true).keys[3]==5&&tick(324).keys[4]==6);
  report=tick(326);
  assert(report.keys[2]==4&&report.keys[3]==5&&report.keys[4]==6&&report.keys[5]==7);
  assert(tick(345).keys[5]==7&&!tick(346).keys[2]);

  actions.reset(0);
  left={CyclingKeys,81,44,0,7};
  assert(tick(300,true).keys[2]==81&&tick(339,true).keys[2]==81);
  assert(!tick(340,true).keys[2]&&!tick(341,true).keys[2]);
  assert(tick(342,true).keys[2]==44&&!tick(343).keys[2]);
  e.reportDelay=10;
  left.extraMods=1;
  assert(tick(350,true).keys[2]==81&&!tick(360,true).keys[2]&&tick(370,true).keys[2]==44);
  tick(371);
  e.reportDelay=1;

  actions.reset(0);
  left={ShortcutSeries,1,4,6,23};
  report=tick(400,true);
  assert(report.keys[0]==1&&!report.keys[2]);
  assert(tick(420).keys[2]==4&&tick(449).keys[2]==4&&!tick(450).keys[2]);
  assert(tick(470).keys[2]==6&&!tick(500).keys[2]&&tick(520).keys[2]==23);
  assert(!tick(550).keys[2]&&!tick(570).keys[0]);

  actions.reset(1);
  e.maps[1][0]={LayerHold,1};
  e.maps[1][1]={Direct,7};e.maps[0][1]={Direct,6};
  tick(600,true);
  assert(actions.layer()==0&&tick(601,true,true).keys[2]==6);
  tick(602);
  assert(actions.layer()==1&&tick(603,false,true).keys[2]==7);
  tick(604);
  e.maps[1][0]={LayerSelect,0};
  tick(610,true);tick(611);
  assert(actions.layer()==0&&tick(612,false,true).keys[2]==6);
  tick(613);

  left={TravelAxis,GamepadAxes+2,CenterPositive,12,0,70,50,0};
  pad.key[0].armed=true;pad.key[0].at=1000;
  assert(tick(620,true).motion[MouseWheel]==12&&!tick(640,true).motion[MouseWheel]);
  assert(tick(670,true).motion[MouseWheel]==12);
  pad.key[0].at=0;
  assert(!tick(671).motion[MouseWheel]);
  left={TwoStep,1,232,2,40};
  assert(!valid(e));
  left.mods=25;
  assert(valid(e));

  Device device;
  device.p.savedExt=e;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 12","FP1 XINFO 12 2468");
  device.expect("FP1 XGET 0","FP1 ERR KEY_PATTERN_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR KEY_PATTERN_UPDATE");
  device.expect("FP1 XINFO 13","FP1 XINFO 13 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS two-step queues, sequential chords, cycle timing, shortcut series, target layers and Hall mouse wheel");
}

void checkTimedShortcut(){
  Device device;
  device.boot();
  device.expect("FP1 OPEN","FP1 READY 1.53.0 PCB5");
  auto &pad=device.p;
  device.expect("FP1 REST","FP1 OK");
  device.x=10200;device.y=6100;
  device.expect("FP1 DOWN","FP1 CFG");
  device.x=8200;device.y=8100;
  Extended profile=pad.ext;
  profile.maps[0][0]={TimedShortcut,6,1};
  profile.reportDelay=10;
  assert(valid(profile)&&usesTimedShortcuts(profile));
  device.expect("FP1 XINFO 23","FP1 XINFO 23 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;
  pad.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  assert(!usesTimedShortcuts(pad.ext));
  device.expect("FP1 XINFO 24","FP1 XINFO 24 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;
  pad.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 SAVE","FP1 CFG");
  device.boot();
  assert(pad.ext.maps[0][0].mode==TimedShortcut);
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 XINFO 23","FP1 XINFO 23 2472");
  device.expect("FP1 XGET 0","FP1 ERR TIMED_SHORTCUT_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR TIMED_SHORTCUT_UPDATE");
  device.expect("FP1 PLAY","FP1 OK");

  Actions actions;
  const auto report=[&](uint32_t ms,bool down,unsigned mods,unsigned code){
    pad.key[0].down=down;
    pad.outputs=down?1:0;
    const auto out=actions.tick(pad,ms);
    assert(out.keys[0]==mods&&out.keys[2]==code);
  };
  report(10,true,1,0);
  report(11,false,1,0);
  report(14,true,1,0);
  report(17,false,1,0);
  report(29,false,1,0);
  report(30,false,1,6);
  report(49,false,1,6);
  report(50,false,0,0);
  report(59,false,0,0);
  report(60,false,1,0);
  report(80,false,1,6);
  report(99,false,1,6);
  report(100,false,0,0);

  pad.ext.maps[0][0]={TimedShortcut,40,0};
  report(111,true,0,40);
  report(141,true,0,40);
  report(142,false,0,0);
  report(143,true,0,0);
  report(144,false,0,0);
  report(152,false,0,40);
  report(171,false,0,40);
  report(172,false,0,0);

  pad.ext.maps[0][0]={TimedShortcut,0,32};
  report(183,true,32,0);
  report(184,false,32,0);
  report(203,false,0,0);
  pad.ext.maps[0][0]={Direct,6,1};
  report(214,true,1,6);
  report(215,false,0,0);
  profile.maps[0][0].code=224;
  assert(!valid(profile));
  puts("PASS timed shortcuts with modifier lead, short and long presses, queued taps, modifier-only chords, wire protection and persistence");
}

void checkSayoMouseTravel(){
  Pad pad;
  pad.cfg.rest[0]=8000;pad.cfg.floor[0]=12000;
  pad.cfg.rest[1]=8100;pad.cfg.floor[1]=4100;
  pad.ready=true;
  for(auto &analog:pad.ext.analog){analog.rest=0;analog.smoothing=1;}
  pad.ext.maps[0][0]={SayoMouseTravel,6,CenterPositive};
  pad.ext.maps[0][1]={SayoMouseTravel,7,CenterPositive};
  assert(valid(pad.ext)&&usesSayoMouseTravel(pad.ext));
  Actions actions;
  const auto at=[&](uint32_t ms,int x,int y){
    pad.scan(x,y,ms*1000);return actions.tick(pad,ms);
  };
  const auto still=[](const HidState &state){
    for(unsigned axis=0;axis<=MouseWheel;++axis)if(state.motion[axis]||state.sayoMotion[axis])return false;
    return true;
  };
  assert(still(at(90,10000,6100))); // Held before first neutral.
  assert(still(at(99,8000,8100)));
  auto motion=at(100,10000,6100);
  assert(motion.sayoMotion[MouseX]>=2&&motion.sayoMotion[MouseX]<=3);
  assert(motion.sayoMotion[MouseY]>=-3&&motion.sayoMotion[MouseY]<=-2);
  assert(still(at(111,10000,6100)));
  assert(at(112,10000,6100).sayoMotion[MouseX]>=2);
  assert(still(at(123,12000,4100))); // The delay was set by the preceding half-stroke report.
  motion=at(124,12000,4100);
  assert(motion.sayoMotion[MouseX]>=4&&motion.sayoMotion[MouseX]<=5);
  assert(at(125,12000,4100).sayoMotion[MouseY]<=-4);
  assert(still(at(126,8000,8100)));
  assert(still(at(160,8000,8100)));

  pad.ext.maps[0][1]={SayoMouseTravel,6,CenterNegative};
  assert(at(200,8967,7133).sayoMotion[MouseX]==-1); // The second key replaces the first pending delta.
  pad.ext.maps[0][0]={SayoMouseTravel,8,CenterPositive};
  pad.ext.maps[0][1]=Action{};
  assert(still(at(201,8000,8100)));
  assert(at(210,12000,8100).sayoMotion[MouseWheel]>=4);
  assert(still(at(211,8000,8100)));

  pad.ext.maps[0][0]={TravelAxis,6,CenterPositive,127,0,70,50,0};
  pad.ext.analog[0].rest=3;
  pad.ext.switchTravelUm[0]=4000;
  pad.ext.fineHall[0].word=FineHall::Enabled|(4u<<(4*HallRest));
  pad.key[0].at=40;
  assert(still(actions.tick(pad,300)));
  pad.ext.fineHall[0].word=FineHall::Enabled|(11u<<(4*HallRest));
  pad.key[0].at=33;
  assert(actions.tick(pad,301).motion[MouseX]==1);
  pad.ext.fineHall[0].word=0;
  pad.ext.metricHall[0]={{1200,MetricHall::AutomaticRelease,100,100,1000,0,4000}};
  pad.key[0].metricAt=990;pad.key[0].at=247;
  assert(still(actions.tick(pad,350)));
  pad.key[0].metricAt=2500;
  assert(actions.tick(pad,351).motion[MouseX]==63);
  pad.ext.metricHall[0].um[HallRest]=4000;
  assert(still(actions.tick(pad,410)));

  Device device;
  device.boot();device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 REST","FP1 OK");
  device.x=10200;device.y=6100;
  device.expect("FP1 DOWN","FP1 CFG");
  auto &live=device.p;
  Extended profile;
  profile.maps[0][0]={SayoMouseTravel,7,CenterNegative};
  profile.step(0,0)={KeyDown,4,20};
  assert(valid(profile)&&usesSayoMouseTravel(profile));
  profile.maps[0][0].code=0;
  assert(!valid(profile));
  profile.maps[0][0].code=7;profile.maps[0][0].mods=NegativePositive;
  assert(!valid(profile));
  profile.maps[0][0].mods=CenterNegative;
  device.expect("FP1 XINFO 38","FP1 XINFO 38 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  live.staging.extra=profile;live.uploaded=sizeof(Extended);
  device.expect("FP1 XTEST 0 0 0","FP1 ERR RANGE");
  device.expect("FP1 XEND","FP1 ERR RANGE");
  assert(!usesSayoMouseTravel(live.ext));
  device.expect("FP1 XINFO 39","FP1 XINFO 39 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  live.staging.extra=profile;live.uploaded=sizeof(Extended);
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 SAVE","FP1 CFG");
  device.boot();
  assert(live.ext.maps[0][0].mode==SayoMouseTravel&&live.ext.maps[0][0].code==7);
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 XINFO 38","FP1 XINFO 38 2520");
  device.expect("FP1 XGET 0","FP1 ERR SAYO_MOUSE_TRAVEL_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SAYO_MOUSE_TRAVEL_UPDATE");

  pad.ext=Extended{};
  pad.ext.analog[0].rest=0;pad.ext.analog[0].smoothing=1;
  pad.ext.maps[0][0]=profile.maps[0][0];
  pad.activeHid=HidRelative;
  pad.scan(8000,8100,420000);pad.scan(12000,8100,421000);
  Output usb;
  usb.online=true;usb.mute=false;
  hidOnline=hidAccept=true;hidFree=false;
  usb.tick(pad,421);
  usb.tick(pad,422);
  usb.tick(pad,423);
  hidFree=true;
  usb.tick(pad,424);
  assert(lastID==3&&lastHidLength==5&&lastHid[1]==0&&lastHid[2]>=4&&lastHid[2]<=5);
  puts("PASS Sayo mouse travel curve, axis directions, cadence, Hall deadzones, persistence and wire gates");
}

void checkExpandedMedia(){
  // Consumer lookup from stock Sayo O3C model 4 firmware 2366.
  constexpr uint16_t stock[]={0,0x6f,0x70,0x78,0xd1,0xd2,0xd3,0xd7,0xe2,0xe5,0xe9,0xea,
    0xcd,0xb7,0xb6,0xb5,0x152,0x153,0x154,0x155,0x183,0x18a,0x192,0x194,0x221,0x223,0x224,0x225,0x226,0x227,0x22a};
  static_assert(sizeof SayoConsumer==sizeof stock/sizeof *stock,"Check the stock media ID range");
  for(unsigned id=0;id<sizeof SayoConsumer;++id)
    assert(SayoConsumer[id]<MediaCount&&MediaUsages[SayoConsumer[id]]==stock[id]);
  assert(MediaUsages[34]==0xd0);

  Extended profile;
  assert(!usesExpandedMedia(profile));
  profile.mediaUp=33;
  assert(valid(profile)&&usesExpandedMedia(profile));
  profile=Extended{};
  profile.maps[1][0]={Media,33};
  assert(valid(profile)&&usesExpandedMedia(profile));
  profile.maps[1][0]={MediaRepeat,26,3};
  assert(valid(profile)&&usesExpandedMedia(profile));
  profile.maps[1][0]={Gamepad,33};
  assert(valid(profile)&&!usesExpandedMedia(profile));
  profile.dynamic[1][1].rows[3].mods=30;
  profile.dynamicOutput[1][1][3]=DksMedia;
  assert(valid(profile)&&usesExpandedMedia(profile));
  profile.dynamicOutput[1][1][3]=DksKeyboard;
  profile.timed[1][1][1]={DksMedia,31};
  assert(valid(profile)&&usesExpandedMedia(profile));
  profile.timed[1][1][1]={};
  constexpr uint8_t operations[]={MediaStep,SetMedia,PressConsumer,ReleaseConsumer};
  for(auto opcode:operations){
    profile.step(3,95)={opcode,32,uint8_t(opcode==MediaStep)};
    assert(valid(profile)&&usesExpandedMedia(profile));
  }
  profile.step(3,95)={KeyDown,32,20};
  assert(valid(profile)&&!usesExpandedMedia(profile));

  Device device;
  device.boot();device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 REST","FP1 OK");
  device.x=10200;device.y=6100;
  device.expect("FP1 DOWN","FP1 CFG");
  auto &pad=device.p;
  profile=Extended{};
  profile.maps[0][0]={Media,33};
  profile.mediaUp=32;
  // The first command is Sayo's Game Bar alias. The register then supplies its Treble Down ID.
  const Step script[]={
    {PressConsumer,25,0},{SleepMs,20,0},{ReleaseConsumer,25,0},{SleepMs,20,0},
    {LoadLow,19,0},{HidControlRegister,ConsumerDown,0},{SleepMs,20,0},
    {HidControlRegister,ConsumerUp,0},{EndProgram,0,0}
  };
  for(unsigned index=0;index<sizeof script/sizeof *script;++index)profile.step(0,index)=script[index];
  device.expect("FP1 XINFO 37","FP1 XINFO 37 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=sizeof(Extended);
  device.expect("FP1 XTEST 0 0 0","FP1 ERR RANGE");
  device.expect("FP1 XEND","FP1 ERR RANGE");
  assert(!usesExpandedMedia(pad.ext));
  device.expect("FP1 XINFO 38","FP1 XINFO 38 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=sizeof(Extended);
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 SAVE","FP1 CFG");
  device.boot();
  assert(pad.ext.maps[0][0].code==33&&pad.ext.mediaUp==32);
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 XINFO 37","FP1 XINFO 37 2520");
  device.expect("FP1 XGET 0","FP1 ERR MEDIA_COMMAND_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR MEDIA_COMMAND_UPDATE");
  device.expect("FP1 PLAY","FP1 OK");

  pad.activeHid=HidConsumer;
  hidOnline=hidFree=hidAccept=true;
  Output output;
  output.online=true;output.mute=false;
  const auto sent=[&](uint32_t ms,unsigned usage){
    const unsigned before=hidReportCount[2];
    output.tick(pad,ms);
    if(hidReportCount[2]!=before+1)
      fprintf(stderr,"Expected USB consumer report %04x at %lu ms\n",usage,static_cast<unsigned long>(ms));
    assert(hidReportCount[2]==before+1&&lastID==2&&lastHidLength==2);
    assert((lastHid[0]|unsigned(lastHid[1])<<8)==usage);
  };
  pad.key[0].down=true;pad.outputs=1;
  sent(20,0x194);
  pad.key[0].down=false;pad.outputs=0;
  sent(25,0);
  pad.dial.pending=1;
  sent(40,0x155);
  sent(45,0);
  output.actions.programs[0].start(0,60);
  sent(60,0xd2);
  sent(80,0);
  sent(100,0x155);
  sent(120,0);
  puts("PASS stock Sayo consumer usages, 16-bit USB reports, media sources, persistence and wire gates");
}

void checkMediaRepeat(){
  Device device;
  device.boot();
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 REST","FP1 OK");
  device.x=10200;device.y=6100;
  device.expect("FP1 DOWN","FP1 CFG");
  auto &pad=device.p;
  Extended profile=pad.ext;
  profile.maps[0][0]={MediaRepeat,1,255};
  profile.maps[0][1]={MediaRepeat,3,2};
  profile.mediaUp=4;
  profile.reportDelay=10;
  assert(usesMediaRepeat(profile)&&valid(profile));
  profile.maps[0][0].mods=0;
  assert(!valid(profile));
  profile.maps[0][0].mods=255;
  device.expect("FP1 XINFO 35","FP1 XINFO 35 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=sizeof(Extended);
  device.expect("FP1 XEND","FP1 ERR RANGE");
  assert(!usesMediaRepeat(pad.ext));
  device.expect("FP1 XINFO 36","FP1 XINFO 36 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=sizeof(Extended);
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 SAVE","FP1 CFG");
  device.boot();
  assert(pad.ext.maps[0][0].mode==MediaRepeat&&pad.ext.maps[0][0].mods==255);
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 XINFO 35","FP1 XINFO 35 2520");
  device.expect("FP1 XGET 0","FP1 ERR MEDIA_REPEAT_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR MEDIA_REPEAT_UPDATE");
  device.expect("FP1 PLAY","FP1 OK");

  Output usb;
  usb.online=true;usb.mute=false;
  pad.activeHid=HidConsumer;
  const auto setKeys=[&](unsigned down){
    pad.outputs=down;pad.key[0].down=down&1;pad.key[1].down=down&2;
  };
  unsigned edges=0,lastEdge=0;
  for(unsigned ms=100;ms<27000;++ms){
    setKeys((ms<120?1:0)|((ms>=600&&ms<620)||(ms>=700&&ms<720)?2:0));
    if(ms==610)pad.dial.pending=1;
    hidFree=ms>=400&&ms%1040>=80;
    hidAccept=ms%29!=0;
    const unsigned before=hidReportCount[2];
    usb.tick(pad,ms);
    if(hidReportCount[2]==before)continue;
    assert(lastID==2&&lastHidLength==2);
    const unsigned sent=lastHid[0]|(unsigned(lastHid[1])<<8);
    const unsigned mediaIndex=edges/2<255?1:edges/2<259?3:4;
    assert(sent==((edges&1)?0:MediaUsages[mediaIndex]));
    if(edges&&edges<518)assert(ms-lastEdge>=((edges&1)?30:20));
    lastEdge=ms;++edges;
  }
  assert(edges==520&&!pad.dial.pending&&!usb.heldMedia&&!usb.actions.mediaRepeat(27000));
  hidAccept=hidFree=true;

  setKeys(1);usb.tick(pad,27001);
  assert(usb.heldMedia==MediaUsages[1]);
  pad.localMenu=true;
  usb.tick(pad,27011);usb.tick(pad,27021);
  assert(!usb.heldMedia&&!usb.actions.mediaRepeat(27021));
  pad.localMenu=false;pad.activeHid=0;
  setKeys(0);usb.tick(pad,27031);
  setKeys(1);usb.tick(pad,27041);
  assert(!usb.actions.mediaRepeat(27041));
  puts("PASS native media repeats, 255 pulses, overlapping and queued presses, USB rejection, dial, mute, persistence and wire gates");
}

void checkScriptJog(){
  Device device;
  device.boot();
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 REST","FP1 OK");
  device.x=10200;device.y=6100;
  device.expect("FP1 DOWN","FP1 CFG");
  auto &pad=device.p;
  Extended profile=pad.ext;
  const Step conditional[]={
    {ScriptMode,1,0},{JumpIfNonzero,ParameterFirst,4},{KeyDown,4,40},
    {ScriptMode,EnterJogMode,0},{SleepMs,40,0},{KeyUp,4,0},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof conditional/sizeof *conditional;++row)profile.step(0,row)=conditional[row];
  assert(valid(profile)&&usesScriptJog(profile));
  profile.step(0,3)={ScriptMode,3,0};
  assert(!valid(profile));
  profile.step(0,3)={ScriptMode,EnterJogMode,1};
  assert(!valid(profile));
  profile.step(0,3)=conditional[3];
  device.expect("FP1 XINFO 36","FP1 XINFO 36 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=sizeof(Extended);
  device.expect("FP1 XTEST 0 0 0","FP1 ERR RANGE");
  device.expect("FP1 XEND","FP1 ERR RANGE");
  assert(!usesScriptJog(pad.ext));
  device.expect("FP1 XINFO 37","FP1 XINFO 37 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  pad.staging.extra=profile;pad.uploaded=sizeof(Extended);
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 SAVE","FP1 CFG");
  device.boot();
  assert(pad.ext.step(0,3).key==ScriptMode&&pad.ext.step(0,3).mods==EnterJogMode);
  device.expect("FP1 OPEN","FP1 READY");
  device.expect("FP1 XINFO 36","FP1 XINFO 36 2520");
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_JOG_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_JOG_UPDATE");
  device.expect("FP1 PLAY","FP1 OK");

  SequencePlayer player;
  const auto output=[&](uint32_t now,bool held=true){
    HidState state;
    player.read(profile,state,now,held);
    return state.keys[2];
  };
  player.trigger(profile,0,100,1);
  assert(output(100)==4&&!player.jog);
  player.trigger(profile,0,120,2);
  assert(player.id<0&&!output(120));

  player.trigger(profile,0,200,3);
  assert(output(200)==4&&!player.jog);
  assert(output(240,false)==4&&player.jog);
  player.trigger(profile,0,250,4);
  assert(player.id==0&&player.firstPresses==3&&output(250)==4);
  assert(!output(280)&&player.id<0);

  player.trigger(profile,0,300,5,{{1,0,0,0}});
  assert(!output(300)&&player.index==4&&!player.jog);
  player.trigger(profile,0,310,6);
  assert(player.id<0&&!output(310));

  profile.step(1,0)={ScriptMode,1,0};
  profile.step(1,1)={JumpRegister,2,TransferSequence};
  profile.step(2,0)={ScriptMode,3,0};
  profile.step(2,1)={KeyDown,5,35};
  profile.step(2,2)={EndProgram,0,0};
  player.trigger(profile,1,400,7);
  assert(output(400)==5&&player.slot==2&&!player.jog);
  player.trigger(profile,1,410,8);
  assert(player.id<0); // A destination's legacy trigger header remains local to that slot.
  profile.step(2,0)={ScriptMode,EnterJogMode,0};
  assert(valid(profile));
  player.trigger(profile,1,450,9);
  assert(output(450)==5&&player.slot==2&&player.jog);
  player.trigger(profile,1,460,10);
  assert(player.id==1&&player.firstPresses==9&&output(460)==5);
  player.stop(nullptr);
  assert(!output(461)&&player.id<0);

  profile.step(3,0)={ScriptMode,2,0};
  profile.step(3,1)={ScriptMode,EnterJogMode,0};
  profile.step(3,2)={KeyDown,6,35};
  player.trigger(profile,3,500,11);
  assert(output(500)==6&&player.jog);
  assert(!output(501,false)&&player.id<0); // Momentary release remains independent of the re-press rule.
  puts("PASS runtime jog, conditional skip, transfers, momentary release, persistence and wire gates");
}

void checkScriptThreads(){
  Pad pad;
  pad.saved.rest[0]=8200;pad.saved.rest[1]=8100;
  pad.saved.floor[0]=10200;pad.saved.floor[1]=6100;
  pad.session(false,0);
  const Step threadScript[]={
    {ScriptMode,3,0},{SourceAddress,0,0},{LoadLow,32,0},{LoadLow+1,5,6},
    {LoadOperand,1,0},{JumpRegister,0,FirstThread},{KeyDown,4,0},{SleepMs,60,0},{EndProgram,0,0},
    {SourceAddress,32,0},{LoadLow+3,1,0},{AllocateScriptMemory,3,0},{CopyRegister,GlobalFirst,3},
    {KeyDownRegister,ParameterFirst,0},{SleepMs,10,0},{LoadLow,64,0},{LoadOperand,ParameterFirst+1,0},
    {JumpRegister,0,FirstThread+1},{SleepMs,20,0},{EndProgram,0,0},
    {SourceAddress,64,0},{KeyDownRegister,ParameterFirst,0},{SleepMs,100,0},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof threadScript/sizeof *threadScript;++row)pad.ext.step(0,row)=threadScript[row];
  assert(valid(pad.ext)&&usesScriptThreads(pad.ext));
  Actions actions;
  auto &root=actions.programs[0];
  auto &globals=actions.scriptGlobals;
  root.start(0,0,0,{},&globals);
  auto state=actions.tick(pad,0);
  assert(state.keys[2]==4&&state.keys[3]==5&&!state.keys[4]&&root.registers[12]==32);
  const uint32_t pointer=globals.read(GlobalFirst);
  assert(pointer&&globals.heap.locate(pointer,1)>=0);
  globals.heap.write(pointer,1,0x57);
  state=actions.tick(pad,10);
  assert(state.keys[2]==4&&state.keys[3]==5&&state.keys[4]==6);
  state=actions.tick(pad,30);
  assert(state.keys[2]==4&&!state.keys[3]&&root.registers[12]==0);
  assert(globals.heap.read(pointer,1)==0x57);
  state=actions.tick(pad,60);
  assert(root.id<0&&!state.keys[2]&&globals.heap.locate(pointer,1)<0);

  root.start(0,100,0,{},&globals);
  state=actions.tick(pad,100);
  assert(state.keys[3]==5);
  root.stop(&globals);
  state=actions.tick(pad,101);
  assert(!state.keys[2]&&globals.heap.locate(globals.read(GlobalFirst),1)<0);
  pad.ext.step(0,2).mods=33;
  root.start(0,110,0,{},&globals);
  state=actions.tick(pad,110);
  assert(root.id<0&&!state.keys[2]);
  pad.ext.step(0,2).mods=32;

  Extended crossSlot;
  const Step addressScript[]={
    {ScriptMode,3,0},{SourceAddress,0,0},{LoadLow,8,0},{LoadHigh,0x42,0x53},
    {LoadHigh+1,7,8},{LoadOperand,1,0},{JumpRegister,0,FirstThread+3},{SleepMs,40,0},{EndProgram,0,0}
  };
  const Step targetScript[]={
    {SourceAddress,0,0},{EndProgram,0,0},{SourceAddress,8,0},
    {KeyDownRegister,ParameterFirst+2,0},{KeyDownRegister,ParameterFirst+3,0},{SleepMs,100,0}
  };
  for(unsigned row=0;row<sizeof addressScript/sizeof *addressScript;++row)crossSlot.step(0,row)=addressScript[row];
  for(unsigned row=0;row<sizeof targetScript/sizeof *targetScript;++row)crossSlot.step(1,row)=targetScript[row];
  assert(valid(crossSlot));
  const Extended nested=pad.ext;
  pad.ext=crossSlot;
  root.start(0,200,0,{},&globals);
  state=actions.tick(pad,200);
  assert(state.keys[2]==7&&state.keys[3]==8&&root.registers[15]==scriptRomAddress(1)+8);
  state=actions.tick(pad,240);
  assert(root.id<0&&!state.keys[2]);
  pad.ext=nested;

  ScriptThreads threads;
  ScriptGlobals separate;
  separate.threads=&threads;
  SequencePlayer parents[3];
  for(auto &parent:parents)parent.start(0,0);
  const ScriptInput input{0,false,UnknownLocks,&separate};
  for(unsigned parent=0;parent<2;++parent)
    for(unsigned id=0;id<ThreadIds;++id)assert(threads.start(parents[parent],id,0,9,32,0,{},input));
  assert(!threads.start(parents[2],0,0,9,32,0,{},input));
  assert(threads.start(parents[1],3,0,20,64,0,{},input)&&parents[1].registers[15]==64);
  parents[0].stop(&separate);
  assert(threads.start(parents[2],0,0,9,32,0,{},input));

  Device device;
  device.p.savedExt=pad.ext;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 25","FP1 XINFO 25 2472");
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_THREAD_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_THREAD_UPDATE");
  device.expect("FP1 XINFO 26","FP1 XINFO 26 2472");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.ext=Extended{};
  device.expect("FP1 XINFO 25","FP1 XINFO 25 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;device.p.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  assert(!usesScriptThreads(device.p.ext));
  puts("PASS parallel and nested scripts, argument bytes, shared allocations, parent cleanup, bounded pool and wire protection");
}

void checkScriptMemory(){
  ScriptGlobals globals;
  auto &heap=globals.heap;
  int owner=0,otherOwner=0;
  assert(!heap.allocate(0,&owner)&&!heap.allocate(ScriptHeap::Capacity+1,&owner));
  const auto first=heap.allocate(8,&owner);
  const auto second=heap.allocate(6,&otherOwner);
  assert(first&&second&&first!=second);
  heap.write(first,4,0xabcd1204);
  assert(heap.read(first,4)==0xabcd1204&&heap.read(first+1,2)==0xcd12&&heap.read(first+3,1)==0xab);
  heap.write(first+7,2,0xffff);
  assert(!heap.read(first+7,2)&&!heap.read(first+7,1)&&!heap.read(second,1));
  assert(!heap.read(0,4)&&!heap.read(UINT32_MAX,1));
  heap.free(first,&otherOwner);
  heap.free(first+1,&owner);
  assert(heap.read(first,4)==0xabcd1204);
  heap.releaseOwned(&owner);
  const auto reused=heap.allocate(8,&owner);
  assert(reused&&reused!=first&&!heap.read(first,1)&&!heap.read(reused,4));
  heap.free(reused,&owner);
  heap.free(second,&otherOwner);
  const auto whole=heap.allocate(ScriptHeap::Capacity,&owner);
  assert(whole&&!heap.allocate(1,&otherOwner));
  heap.clear();

  Extended program;
  const Step script[]={
    {ScriptMode,3,0},{LoadLow,8,0},{AllocateScriptMemory,0,0},
    {LiteralLow,4,18},{LiteralHigh,205,171},{StoreOperand,IndirectFirst+16,0},
    {CopyRegister,1,0},{Increment,1,0},{LoadLow+2,5,0},{CopyRegister,IndirectFirst+1,2},
    {KeyDownRegister,IndirectFirst,0},{SleepMs,20,0},{KeyUpRegister,IndirectFirst,0},
    {SleepMs,12,0},{KeyDownRegister,IndirectFirst+1,0},{SleepMs,20,0},
    {KeyUpRegister,IndirectFirst+1,0},{FreeScriptMemory,0,0},{EndProgram,0,0}
  };
  for(unsigned index=0;index<sizeof(script)/sizeof(*script);++index)program.step(0,index)=script[index];
  assert(valid(program)&&requiresScriptMemoryProfile(program));
  const Step invalid={CopyRegister,1,RegisterOperandLimit};
  const Step direct={CopyRegister,1,IndirectFirst+8};
  assert(!validFlow(invalid,0)&&validFlow(direct,0));
  Extended aliasOnly;aliasOnly.step(0,0)={HidControlRegister,ModifierDown,IndirectFirst};
  assert(valid(aliasOnly)&&requiresScriptMemoryProfile(aliasOnly));
  aliasOnly.step(0,0)={AddImmediate,1,IndirectFirst};
  assert(valid(aliasOnly)&&!requiresScriptMemoryProfile(aliasOnly)); // Immediate data is unversioned.

  SequencePlayer player;
  const ScriptInput input{0,true,UnknownLocks,&globals};
  player.start(0,1,0,{},&globals);
  const auto run=[&](uint32_t ms){
    HidState state;
    player.read(program,state,ms,true,true,input);
    return state;
  };
  assert(run(1).keys[2]==4);
  const auto address=player.registers[0];
  assert(address&&heap.read(address+1,2)==0xcd05);
  assert(run(20).keys[2]==4&&!run(21).keys[2]);
  assert(run(33).keys[2]==5&&!run(53).keys[2]);
  assert(player.id==-1&&!player.registers[0]&&!heap.read(address,1));
  const auto available=heap.allocate(ScriptHeap::Capacity,&owner);
  assert(available);
  heap.free(available,&owner);
  program.step(0,17)={EndProgram,0,0};
  player.start(0,60,0,{},&globals);
  assert(run(60).keys[2]==4);
  const auto implicit=player.registers[0];
  run(80);run(92);run(112);
  assert(player.id<0&&!heap.read(implicit,1));

  // End, replacement, toggle-off and cancellation release even an unfreed block.
  program.step(0,0)={ScriptMode,1,0};
  player.trigger(program,0,100,0,{},&globals);
  assert(run(100).keys[2]==4);
  const auto toggleAddress=player.registers[0];
  player.trigger(program,0,101,0,{},&globals);
  assert(player.id<0&&!heap.read(toggleAddress,1));
  player.start(0,102,0,{},&globals);
  run(102);
  const auto restartAddress=player.registers[0];
  player.start(0,103,0,{},&globals);
  assert(!heap.read(restartAddress,1));
  program.step(0,0)={ScriptMode,2,0};
  run(103);
  const auto holdAddress=player.registers[0];
  HidState state;
  player.read(program,state,104,false,true,input);
  assert(player.id<0&&!heap.read(holdAddress,1));
  Actions actions;
  const auto pending=actions.scriptGlobals.heap.allocate(8,&actions.programs[0]);
  actions.scriptGlobals.heap.write(pending,1,0x55);
  actions.cancelPrograms();
  assert(!actions.scriptGlobals.heap.read(pending,1));
  Device device;
  device.p.savedExt=program;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 13","FP1 XINFO 13 2468");
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_MEMORY_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_MEMORY_UPDATE");
  device.expect("FP1 XINFO 14","FP1 XINFO 14 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS script heap bounds, indirect widths, owner reclamation and wire protection");
}

void checkScriptTiming(){
  ScriptGlobals globals;
  const ScriptInput input{0,true,UnknownLocks,&globals};
  SequencePlayer player;
  Extended profile;
  // These HID usages predate the new instruction range.
  profile.step(3,0)={226,0,3};
  assert(valid(profile)&&!flowOp(226)&&!requiresScriptTimingProfile(profile));
  HidState state;
  player.start(3,0);player.read(profile,state,0,true,true,input);
  assert(state.keys[0]==4);

  player.registers[0]=0xffffffffu;
  player.registers[1]=1;
  player.carry=true;
  assert(player.flow({CompareSignedLess,0,1},input,0)==SequencePlayer::Advance);
  assert(player.compared&&player.carry);
  assert(player.flow({JumpCompared,5,0},input,0)==SequencePlayer::Branched&&player.index==5);
  player.flow({CompareSignedGreater,0,1},input,0);
  assert(player.flow({JumpCompared,7,0},input,0)==SequencePlayer::Advance&&!player.compared);
  player.flow({CompareSignedGreater,1,0},input,0);
  assert(player.compared);
  player.flow({CompareSignedLess,1,1},input,0);
  assert(!player.compared);
  player.setReg(RandomRegister,0x12345678u,input);
  assert(player.reg(RandomRegister,input,0)==0x87985aa5u);
  assert(player.reg(RandomRegister,input,0)==0x155b24a3u);
  player.setReg(RandomRegister,0x12345678u,input);
  player.flow({SubRegister,RandomRegister,RandomRegister},input,0);
  assert(globals.randomState==0x87985aa5u-0x155b24a3u);

  const Step timed[]={
    {ScriptMode,3,0},{LoadLow,255,255},{LoadHigh,255,255},{LoadLow+1,1,0},
    {CompareSignedLess,0,1},{JumpCompared,8,0},{KeyDown,29,20},{EndProgram,0,0},
    {LiteralLow,120,86},{LiteralHigh,52,18},{StoreOperand,RandomRegister,0},
    {KeyDown,4,0},{RandomDelay,3,0},{KeyUp,4,0},{SleepMs,12,0},
    {ScaledRegisterDelay,Zero,0},{KeyDown,5,0},{RandomRegisterDelay,1,3},{KeyUp,5,0},{EndProgram,0,0}
  };
  for(unsigned index=0;index<sizeof timed/sizeof(*timed);++index)profile.step(0,index)=timed[index];
  assert(valid(profile)&&requiresScriptTimingProfile(profile));
  assert(!validFlow({RandomRegisterDelay,1,5},0));
  player.start(0,100,0,{},&globals);
  const auto scan=[&](uint32_t ms){
    HidState report;
    player.read(profile,report,ms,true,true,input);
    return report.keys[2];
  };
  assert(scan(100)==4);
  assert(globals.randomState==0x87985aa5u);
  const auto firstEnd=player.phase;
  assert(firstEnd>=101&&firstEnd<=103);
  assert(scan(firstEnd-1)==4&&globals.randomState==0x87985aa5u);
  assert(scan(firstEnd)==0&&scan(firstEnd+11)==0);
  assert(scan(firstEnd+12)==5&&globals.randomState==0x155b24a3u);
  const auto secondEnd=player.phase;
  assert(secondEnd>=firstEnd+13&&secondEnd<=firstEnd+20);
  assert(scan(secondEnd-1)==5&&!scan(secondEnd)&&player.id<0);

  profile.step(1,0)={LoadLow,1,0};
  profile.step(1,1)={ScaledRegisterDelay,0,0};
  profile.step(1,2)={KeyDown,6,10};
  const auto wrap=UINT32_MAX-90;
  player.start(1,wrap,0,{},&globals);
  assert(!scan(wrap));
  player.registers[0]=5;
  assert(!scan(wrap+255)&&scan(wrap+256)==6);
  profile.step(1,1)={SleepRegister,0,0};
  player.start(1,1,0,{},&globals);
  assert(!scan(1));
  player.registers[0]=100;
  assert(scan(2)==6);

  Device device;
  device.p.savedExt=profile;device.p.session(true,device.ms);
  device.expect("FP1 XINFO 14","FP1 XINFO 14 2468");
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_TIMING_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_TIMING_UPDATE");
  device.expect("FP1 XINFO 15","FP1 XINFO 15 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS signed branches, legacy modifier rows, seeded waits, loop timing and protocol protection");
}

void checkScriptAddresses(){
  ScriptGlobals globals;
  const ScriptInput input{0,true,UnknownLocks,&globals};
  Extended profile;
  profile.step(3,0)={226,0,3};
  assert(valid(profile)&&!flowOp(226)&&!requiresScriptAddressProfile(profile));
  const Step program[]={
    {SourceAddress,0,0},{ReadProgramCounter,0,0},{SourceAddress,6,1},
    {KeyDown,4,5},{KeyUp,4,0},{FlowJump,7,0},{SourceAddress,29,1},
    {JumpRegister,0,IfNoCarry},{EndProgram,0,0}
  };
  // A wide original byte address remains the target even though it maps to row 2.
  for(unsigned i=0;i<sizeof program/sizeof(*program);++i)profile.step(0,i)=program[i];
  assert(valid(profile)&&requiresScriptAddressProfile(profile));
  profile.step(0,6)={SourceAddress,6,1};
  assert(!valid(profile));
  profile.step(0,6)={SourceAddress,29,1};
  assert(!validFlow({ReadProgramCounter,Zero,0},1));
  assert(validFlow({JumpRegister,0,FirstThread+ThreadIds-1},1));
  assert(!validFlow({JumpRegister,0,StopKeyScript+1},1));

  SequencePlayer player;
  player.start(0,0,0,{},&globals);
  const auto scan=[&](uint32_t ms){
    HidState report;
    player.read(profile,report,ms,true,true,input);
    return report.keys[2];
  };
  assert(scan(0)==4&&player.registers[0]==262);
  assert(scan(5)==4&&player.index==3);
  profile.step(0,4)={SourceAddress,28,1}; // Leave A held when the next branch fails.
  player.registers[0]=263; // This matches no instruction boundary.
  const auto allocated=globals.heap.allocate(8,&player);
  assert(allocated);
  globals.heap.write(allocated,1,42);
  assert(scan(10)==0&&player.id<0);
  assert(!globals.heap.read(allocated,1));
  profile.step(0,4)=program[4];

  player.start(0,0,0,{},&globals);
  player.registers[0]=262;
  player.registers[1]=0xffffffff;
  player.registers[2]=1;
  player.carry=true;
  player.flow({CompareSignedGreater,UnsignedCompare|1,2},input,0);
  assert(player.compared&&player.carry);
  assert(player.sourceFlow({JumpRegister,0,IfCompared},profile,input,0)==SequencePlayer::Branched&&player.index==2);
  player.flow({CompareSignedLess,UnsignedCompare|1,2},input,0);
  assert(!player.compared&&player.carry);
  assert(player.sourceFlow({JumpRegister,0,IfNotCompared},profile,input,0)==SequencePlayer::Branched);
  assert(player.sourceFlow({JumpRegister,0,IfCarry},profile,input,0)==SequencePlayer::Branched);
  assert(player.sourceFlow({JumpRegister,0,IfNoCarry},profile,input,0)==SequencePlayer::Advance);
  player.flow({CompareUnequal,1,2},input,0);
  assert(player.different&&!player.carry);
  assert(player.sourceFlow({JumpRegister,0,IfDifferent},profile,input,0)==SequencePlayer::Branched);
  player.flow({CompareUnequal,1,1},input,0);
  assert(player.sourceFlow({JumpRegister,0,IfDifferent},profile,input,0)==SequencePlayer::Advance);

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 15","FP1 XINFO 15 2468");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=profile;
  device.p.uploaded=TimedExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=profile;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_ADDRESS_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_ADDRESS_UPDATE");
  device.expect("FP1 XINFO 16","FP1 XINFO 16 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS original-byte jump addresses, unsigned branches, safe stop and wire protection");
}

void checkSequenceTransfer(){
  Extended profile;
  const Step start[]={
    {ScriptMode,1,0},{LoadLow,4,0},{AllocateScriptMemory,0,0},{LiteralLow,5,0},{StoreOperand,IndirectFirst,0},
    {SetModifierBits,1,0},{CallProgram,10,0},{KeyDownRegister,ParameterFirst,0},{SleepMs,20,0},{EndProgram,0,0},
    {JumpRegister,1,TransferSequence}
  };
  for(unsigned index=0;index<sizeof start/sizeof(*start);++index)profile.step(0,index)=start[index];
  profile.step(1,0)={KeyDownRegister,IndirectFirst,0};
  profile.step(1,1)={SleepMs,20,0};
  profile.step(1,2)={KeyUpRegister,IndirectFirst,0};
  profile.step(1,3)={JumpRegister,3,TransferSequence};
  profile.step(3,0)={ClearModifierBits,1,0};
  profile.step(3,1)={ReturnProgram,0,0};
  assert(valid(profile)&&requiresSequenceTransferProfile(profile)&&!requiresScriptAddressProfile(profile));
  assert(!validFlow({JumpRegister,SeqCount,TransferSequence},0));
  ScriptGlobals globals;
  const ScriptInput input{0,true,UnknownLocks,&globals};
  SequencePlayer player;
  player.start(0,100,0,{{6,0,0,0}},&globals);
  const auto scan=[&](uint32_t ms){
    HidState report;
    player.read(profile,report,ms,true,true,input);
    return report;
  };
  auto report=scan(100);
  assert(player.id==0&&player.slot==1&&report.keys[0]==1&&report.keys[2]==5);
  const auto address=player.registers[0];
  assert(address&&globals.heap.read(address,1)==5);
  report=scan(120);
  assert(player.slot==0&&report.keys[0]==0&&report.keys[2]==6);
  report=scan(140);
  assert(player.id<0&&!report.keys[0]&&!report.keys[2]&&!globals.heap.read(address,1));
  player.start(0,200,0,{{6,0,0,0}},&globals);
  scan(200);
  const auto cancelled=player.registers[0];
  player.trigger(profile,0,201,0,{},&globals);
  assert(player.id<0&&!globals.heap.read(cancelled,1));

  profile.step(1,0)={JumpRegister,3,TransferSequence};
  profile.step(3,0)={JumpRegister,1,TransferSequence};
  player.start(1,300,0,{},&globals);
  assert(!scan(300).keys[2]&&player.slot==1&&player.id==1); // A cycle still yields to the scanner.

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 16","FP1 XINFO 16 2468");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=profile;
  device.p.uploaded=TimedExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=profile;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_TRANSFER_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_TRANSFER_UPDATE");
  device.expect("FP1 XINFO 17","FP1 XINFO 17 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS sequence transfers, persistent register and HID state, cross-slot returns, trigger cancellation and wire protection");
}

void checkReportSync(){
  Pad pad;
  pad.ready=true;
  pad.activeHid=HidOptional;
  const Step steps[]={
    {ScriptMode,3,0},{KeyDown,4,0},{MouseMoveImmediate,MouseX,120},{MouseMoveImmediate,MouseX,120},
    {SetButtonBits,1,0},{PressConsumer,1,0},{GamepadDown,2,0},
    {LiteralLow,0x34,0x12},{LiteralHigh,0x78,0x56},{PointerLiteral,0,0},
    {DialImmediate,1,0},{DialImmediate,2,0},{SyncReport,ForceReports,0},
    {KeyUp,4,0},{ClearButtonBits,1,0},{ReleaseConsumer,1,0},{GamepadUp,2,0},
    {DialImmediate,0,0},{SyncReport,WaitForReports,0},{KeyDown,5,0},{SleepMs,20,0},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof steps/sizeof(*steps);++row)pad.ext.step(0,row)=steps[row];
  assert(valid(pad.ext)&&requiresReportSyncProfile(pad.ext));
  assert(!validFlow({SyncReport,2,0},0)&&!validFlow({SyncReport,0,1},0));
  Output usb;
  usb.online=true;usb.mute=false;
  auto &program=usb.actions.programs[0];
  program.start(0,100);
  hidFree=false;
  usb.tick(pad,100);
  assert(program.index==13&&usb.batch.pending==(HidOptional|HidKeyboard));
  usb.tick(pad,101);
  assert(program.index==18&&usb.count==1&&usb.batch.motion[MouseX]==240);
  hidFree=true;hidAccept=false;
  usb.tick(pad,102);
  assert(program.index==18&&usb.batch.pending==(HidOptional|HidKeyboard));
  hidAccept=true;
  usb.tick(pad,103);assert(lastID==1&&lastHid[2]==4);
  usb.tick(pad,104);assert(lastID==2&&lastHid[0]==0xe9);
  usb.tick(pad,105);assert(lastID==3&&lastHid[0]==1&&lastHid[1]==127);
  usb.tick(pad,106);assert(lastID==3&&lastHid[0]==1&&lastHid[1]==113);
  usb.tick(pad,107);assert(lastID==4&&lastHid[7]==2);
  usb.tick(pad,108);assert(lastID==5&&lastHid[1]==0x34&&lastHid[2]==0x12&&lastHid[3]==0x78&&lastHid[4]==0x56);
  usb.tick(pad,109);assert(lastID==6&&lastHid[0]==101&&!usb.batch.pending&&usb.batch.active);
  hidFree=false;
  usb.tick(pad,110);assert(program.index==18&&usb.batch.active);
  hidFree=true;
  usb.tick(pad,111);assert(lastID==1&&!lastHid[2]&&program.index==18);
  usb.tick(pad,112);assert(lastID==2&&!lastHid[0]);
  usb.tick(pad,113);assert(lastID==3&&!lastHid[0]&&!lastHid[1]);
  usb.tick(pad,114);assert(lastID==4&&!lastHid[7]);
  usb.tick(pad,132);assert(program.index==18&&usb.batch.active);
  usb.tick(pad,133);assert(lastID==6&&!lastHid[0]&&usb.batch.active);
  usb.tick(pad,134);assert(lastID==1&&lastHid[2]==5&&!usb.batch.active);

  // UPDATE repeats an identical report. A plain wait sends only changed data.
  pad.activeHid=0;
  pad.ext.step(1,0)={KeyDown,6,0};
  pad.ext.step(1,1)={SyncReport,ForceReports,0};
  pad.ext.step(1,2)={SyncReport,ForceReports,0};
  pad.ext.step(1,3)={SyncReport,WaitForReports,0};
  pad.ext.step(1,4)={SleepMs,20,0};
  pad.ext.step(1,5)={EndProgram,0,0};
  program.start(1,200);
  const unsigned reports=hidReportCount[1];
  usb.tick(pad,200);assert(lastID==1&&lastHid[2]==6&&hidReportCount[1]==reports+1);
  usb.tick(pad,201);assert(lastHid[2]==6&&hidReportCount[1]==reports+2);
  usb.tick(pad,202);assert(hidReportCount[1]==reports+2);
  usb.tick(pad,203);assert(program.index==4&&hidReportCount[1]==reports+2);
  usb.tick(pad,223);assert(!lastHid[2]&&program.id<0);

  pad.ext.step(2,0)={KeyDown,7,0};
  pad.ext.step(2,1)={SyncReport,WaitForReports,0};
  pad.ext.step(2,2)={KeyUp,7,0};
  pad.ext.step(2,3)={SyncReport,WaitForReports,0};
  pad.ext.step(2,4)={EndProgram,0,0};
  program.start(2,250);
  usb.tick(pad,250);assert(lastHid[2]==7&&program.index==1);
  usb.tick(pad,251);assert(!lastHid[2]&&program.index==3);
  usb.tick(pad,252);assert(program.id<0);

  program.start(1,300);
  hidFree=false;usb.tick(pad,300);assert(usb.batch.active);
  hidOnline=false;usb.tick(pad,301);assert(!usb.batch.active);
  hidOnline=hidFree=true;usb.tick(pad,302);assert(program.id<0&&!lastHid[2]);

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 17","FP1 XINFO 17 2468");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=TimedExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_REPORT_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_REPORT_UPDATE");
  device.expect("FP1 XINFO 18","FP1 XINFO 18 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS report updates, endpoint backpressure, retries, multi-collection commit, wait, disconnect and wire protection");
}

void checkScriptRom(){
  Extended profile;
  const Step caller[]={
    {ScriptMode,3,0},{CopyRegister,4,ScriptAddress},{LiteralLow,1,2},{MathLiteral+AddValue,4,0},
    {KeyDownRegister,RomByte,0},{SleepMs,20,0},{KeyUpRegister,RomByte,0},{SleepMs,12,0},
    {Increment,4,0},{JumpRegister,3,TransferSequence},{EndProgram,0,0},
    {RomRange,0,2},{RomBytes,0,4},{RomBytes,5,0},{RomRange,254,255},{RomBytes,0,91}
  };
  const Step callee[]={
    {KeyDownRegister,RomByte,0},{SleepMs,20,0},{KeyUpRegister,RomByte,0},{SleepMs,12,0},
    {CopyRegister,4,ScriptAddress},{LiteralLow,0,3},{MathLiteral+AddValue,4,0},
    {KeyDownRegister,RomByte,0},{SleepMs,20,0},{KeyUpRegister,RomByte,0},{EndProgram,0,0},
    {RomRange,0,3},{RomBytes,6,0}
  };
  for(unsigned row=0;row<sizeof caller/sizeof(*caller);++row)profile.step(1,row)=caller[row];
  for(unsigned row=0;row<sizeof callee/sizeof(*callee);++row)profile.step(3,row)=callee[row];
  assert(valid(profile)&&requiresScriptRomProfile(profile));
  assert(!validFlow({CopyRegister,ScriptAddress,0},0)&&!validFlow({CopyRegister,RomByte,0},0));
  assert(!validFlow({RomRange,1,0},0));
  profile.step(1,14)={RomRange,0,2};assert(!valid(profile));
  profile.step(1,14)=caller[14];
  profile.step(2,1)={RomRange,0,0};profile.step(2,2)={RomBytes,5,0};assert(!valid(profile));
  profile.step(2,1)={};profile.step(2,2)={};
  assert(SequencePlayer::readRom(&profile,0x4000)==0);
  assert(SequencePlayer::readRom(&profile,scriptRomAddress(4))==0);
  assert(SequencePlayer::readRom(&profile,scriptRomAddress(1)+511)==0);
  assert(SequencePlayer::readRom(&profile,scriptRomAddress(1)+512)==0);
  assert(SequencePlayer::readRom(&profile,scriptRomAddress(1)+513)==4);
  assert(SequencePlayer::readRom(&profile,scriptRomAddress(1)+514)==5);
  assert(SequencePlayer::readRom(&profile,scriptRomAddress(1)+65535)==91);
  assert(SequencePlayer::readRom(&profile,scriptRomAddress(2))==0);

  SequencePlayer player;
  player.start(1,100);
  const auto scan=[&](uint32_t ms){
    HidState report;
    player.read(profile,report,ms,true);
    return report.keys[2];
  };
  assert(scan(100)==4&&player.registers[4]==scriptRomAddress(1)+513);
  assert(!scan(120));
  assert(scan(132)==5&&player.slot==3&&player.registers[4]==scriptRomAddress(1)+514);
  assert(!scan(152));
  assert(scan(164)==6&&player.registers[4]==scriptRomAddress(3)+768);
  assert(!scan(184)&&player.id<0);
  profile.step(0,0)={KeyDown,7,4};
  profile.step(0,1)={RomRange,0,0};
  profile.step(0,2)={RomBytes,KeyDown,29};
  player.start(0,200);
  assert(scan(200)==7&&!scan(204)&&player.id<0);

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 18","FP1 XINFO 18 2468");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=profile;
  device.p.uploaded=TimedExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=profile;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_ROM_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_ROM_UPDATE");
  device.expect("FP1 XINFO 19","FP1 XINFO 19 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS sparse ROM offsets, read-only registers, cross-slot pointers, invalid ranges and wire protection");
}

void checkScriptKeyboard(){
  Pad pad;
  pad.ready=true;
  pad.activeHid=0;
  pad.ext.maps[0][0].mode=Sequence;
  pad.ext.maps[0][1].code=4;
  pad.ext.maps[1][1].code=5;
  const Step layer[]={
    {ScriptMode,3,0},{CopyRegister,0,KeyboardLayer},{LiteralLow,1,0},{StoreOperand,KeyboardLayer,0},
    {CopyRegister,1,KeyboardLayer},{WaitForKey,0,0},{CopyRegister,KeyboardLayer,0},
    {EndIfKey,2,0},{PressConsumer,3,35},{ReleaseConsumer,3,0},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof layer/sizeof(*layer);++row)pad.ext.step(0,row)=layer[row];
  assert(valid(pad.ext)&&requiresScriptKeyboardProfile(pad.ext));
  Actions actions;
  actions.reset(0);
  const auto scan=[&](uint32_t ms,unsigned held,uint32_t left,uint32_t right){
    pad.outputs=held;
    pad.key[0].down=held&1;pad.key[1].down=held&2;
    pad.key[0].taps=left;pad.key[1].taps=right;
    return actions.tick(pad,ms);
  };
  assert(!scan(0,1,1,0).keys[2]&&actions.layer()==1);
  assert(actions.programs[0].registers[0]==0&&actions.programs[0].registers[1]==1);
  assert(scan(1,3,1,1).keys[2]==5);
  auto state=scan(2,2,1,1);
  assert(actions.layer()==0&&state.keys[2]==5&&!state.media);
  assert(!scan(3,0,1,1).keys[2]&&scan(4,2,1,2).keys[2]==4);
  scan(5,0,1,2);
  scan(6,1,2,2);
  assert(scan(7,0,2,2).media==MediaUsages[3]&&actions.layer()==0);

  uint8_t base=0;
  ScriptKeyboard keyboard{base,1};
  ScriptInput input;
  input.keyboard=&keyboard;
  SequencePlayer player;
  assert(player.reg(KeyboardLayer,input,0)==1);
  player.setReg(KeyboardLayer,2,input);assert(base==0);
  player.setReg(KeyboardLayer,257,input);assert(base==1);
  keyboard.heldLayer=-1;
  player.setReg(KeyboardLayer,0,input);assert(base==0&&player.reg(KeyboardLayer,input,0)==0);

  const Step locks[]={
    {ScriptMode,3,0},{KeyDown,4,0},{LiteralLow,3,0},{StoreOperand,KeyboardLEDs,0},
    {KeyUp,4,0},{CopyRegister,0,KeyboardLEDs},{KeyDown,5,0},{SleepMs,20,0},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof locks/sizeof(*locks);++row)pad.ext.step(1,row)=locks[row];
  pad.outputs=0;pad.key[0].down=pad.key[1].down=false;
  Output usb;
  usb.online=true;usb.mute=false;
  auto &script=usb.actions.programs[0];
  script.start(1,100);
  const uint8_t former=reportedLocks;
  reportedLocks=0;
  hidFree=false;
  usb.tick(pad,100);assert(usb.pendingScriptLocks==3&&!usb.lockAction.active()&&script.index==4);
  usb.tick(pad,101);assert(usb.count==1&&script.index==4);
  hidFree=true;
  usb.tick(pad,102);assert(lastID==1&&lastHid[2]==4);
  usb.tick(pad,103);assert(!lastHid[2]&&usb.lockAction.active());
  usb.tick(pad,104);assert(lastHid[2]==83);
  usb.tick(pad,128);assert(!lastHid[2]&&script.index==4);
  usb.tick(pad,129);assert(!lastHid[2]&&script.index==4);
  reportedLocks=1;
  usb.tick(pad,130);usb.tick(pad,131);assert(lastHid[2]==57);
  usb.tick(pad,155);assert(!lastHid[2]&&script.index==4);
  reportedLocks=3;
  usb.tick(pad,156);usb.tick(pad,157);usb.tick(pad,158);
  assert(pad.lockResult==LockCompleted&&script.index==4);
  usb.tick(pad,159);assert(lastID==1&&lastHid[2]==5&&script.registers[0]==3);

  // A second write of the same confirmed mask needs no lock-key event.
  script.start(1,200);
  usb.tick(pad,200);assert(lastHid[2]==5&&usb.pendingScriptLocks==UnknownLocks&&!usb.lockAction.active());
  reportedLocks=former;

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 19","FP1 XINFO 19 2468");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=TimedExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_KEYBOARD_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_KEYBOARD_UPDATE");
  device.expect("FP1 XINFO 20","FP1 XINFO 20 2468");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS script layer reads and writes, momentary fallback, acknowledged lock writes and wire protection");
}

void checkHallTravel(){
  Pad pad;
  pad.ready=true;
  pad.cfg.rest[0]=2000;pad.cfg.floor[0]=10000;
  pad.cfg.rest[1]=12000;pad.cfg.floor[1]=4000;
  pad.raw[0]=6000;pad.raw[1]=10000;
  pad.key[0].armed=pad.key[1].armed=true;
  pad.key[0].at=175; // A key-response curve can change the shaped position.
  pad.ext.switchTravelUm[0]=4000;pad.ext.switchTravelUm[1]=3600;
  assert(valid(pad.ext)&&usesHallTravelProfile(pad.ext));
  assert(pad.hallDepthUm(0)==2000&&pad.hallDepthUm(1)==900&&pad.hallDepthUm(2)==0);
  pad.key[1].armed=false;assert(!pad.hallDepthUm(1));pad.key[1].armed=true;
  pad.raw[1]=1;assert(!pad.hallDepthUm(1));pad.raw[1]=10000;
  pad.ext.switchTravelUm[0]=499;assert(!valid(pad.ext));
  pad.ext.switchTravelUm[0]=8001;assert(!valid(pad.ext));
  pad.ext.switchTravelUm[0]=4000;

  const Step program[]={
    {CopyRegister,0,HallTravel},{LoadLow+1,1,0},{CopyRegister,HallTravel,1},{PopRegister,2,0},
    {LoadLow+1,2,0},{PushRegister,1,0},{PopRegister,HallTravel,0},{PopRegister,3,0},
    {KeyDown,5,20},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof program/sizeof(*program);++row)pad.ext.step(0,row)=program[row];
  Extended registersOnly;
  registersOnly.step(0,0)=program[0];
  assert(valid(registersOnly)&&usesHallTravelProfile(registersOnly));
  ScriptInput input;
  input.physicalKey=0;input.sensors=&pad;
  SequencePlayer player;
  player.start(0,100);
  HidState out;
  player.read(pad.ext,out,100,true,true,input);
  assert(out.keys[2]==5&&player.registers[0]==2000&&player.registers[2]==900&&player.registers[3]==0&&!player.stackSize);
  input.physicalKey=1;
  assert(player.reg(HallTravel,input,0)==900);
  pad.ext.step(1,0)={KeyDown,4,0};
  pad.ext.step(1,1)={CopyRegister,HallTravel,0};
  player.start(1,200);
  for(unsigned i=0;i<16;++i)assert(player.push(i)==SequencePlayer::Advance);
  out=HidState{};
  player.read(pad.ext,out,200,true,true,input);
  assert(!out.keys[2]&&player.id<0&&player.stackSize==16);

  // A key-bound script receives the physical key that triggered it.
  pad.ext.maps[0][1]={Sequence};pad.ext.maps[0][1].sequence=2;
  pad.ext.step(2,0)={CopyRegister,0,HallTravel};
  pad.ext.step(2,1)={SleepMs,20,0};
  Actions actions;
  pad.outputs=2;pad.key[1].down=true;
  actions.tick(pad,300);
  assert(actions.programs[1].registers[0]==900);

  RawFlash storage;
  FullRecord staging={};
  FullJournal<RawFlash> journal(storage,staging);
  Extended oldExtra;
  oldExtra.maps[0][0].mode=MultiTap;
  oldExtra.timed[0][0][0]={DksKeyboard,0,{5,0,0}};
  struct PriorTimedRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[TimedExtBytes];
    uint32_t crc;
  } previous={FullRecord::TimedSignature,12,pad.cfg,{},0};
  memcpy(previous.extension,&oldExtra,TimedExtBytes);
  previous.crc=crc32(reinterpret_cast<const uint8_t*>(&previous),offsetof(PriorTimedRecord,crc));
  storage.put(2048,previous);
  Settings restoredSettings;
  Extended restored;
  assert(journal.load(restoredSettings,restored)&&!memcmp(&oldExtra,&restored,sizeof restored));
  assert(journal.save(pad.cfg,pad.ext)&&journal.load(restoredSettings,restored)&&!memcmp(&pad.ext,&restored,sizeof restored));

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 20","FP1 XINFO 20 2468");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=TimedExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR HALL_TRAVEL_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR HALL_TRAVEL_UPDATE");
  device.expect("FP1 XINFO 21","FP1 XINFO 21 2472");
  device.expect("FP1 XGET 2468","FP1 XDATA 2468 a00f100e\n");
  device.p=pad;
  device.p.editing=true;
  command(device.p,device,"FP1 LIVE HALL",device.out,device.ms);
  assert(strstr(device.out," 2000 900\n"));
  puts("PASS Hall travel units, target queries, stack overflow, flash migration and wire protection");
}

void checkFineHall(){
  Pad pad;
  pad.ready=true;
  pad.cfg.rest[0]=2000;pad.cfg.floor[0]=12000;
  pad.cfg.rest[1]=12000;pad.cfg.floor[1]=2000;
  pad.cfg.v[1]=25;pad.cfg.v[2]=pad.cfg.v[3]=5;
  pad.ext.analog[0]={3,20,3,100,2,1};
  pad.ext.switchTravelUm[0]=4000;
  const uint32_t packed=FineHall::Enabled|13u|(2u<<4)|(13u<<8)|(4u<<12);
  pad.ext.fineHall[0].word=packed;
  assert(valid(pad.ext)&&usesFineHall(pad.ext));
  Extended malformed=pad.ext;
  malformed.fineHall[0].word|=0x80000000u;
  assert(!valid(malformed));
  malformed=pad.ext;malformed.fineHall[0].word^=4u;
  assert(!valid(malformed));
  malformed=pad.ext;malformed.switchTravelUm[0]=0;
  assert(!valid(malformed));

  Key key;
  const uint16_t *tune=pad.cfg.v;
  const auto tick=[&](int position){key.tick(tune,position,pad.ext.analog[0],0,0,false,pad.ext.fineHall[0]);};
  tick(0);tick(246);assert(!key.down);
  tick(247);assert(key.down);
  tick(500);tick(447);assert(key.down);
  tick(446);assert(!key.down);
  tick(492);assert(!key.down);
  tick(493);assert(key.down);
  pad.cfg.v[2]=pad.cfg.v[3]=0;
  tick(0);tick(400);tick(203);assert(key.down);
  tick(202);assert(!key.down);
  pad.scan(2000,12000);pad.scan(4460,12000);assert(!pad.key[0].down);
  pad.scan(4470,12000);assert(pad.key[0].down&&pad.key[0].at==247);
  pad.ext.fineHall[0].word=0;
  pad.scan(2000,12000);pad.scan(4470,12000);assert(!pad.key[0].down&&pad.key[0].at==61);
  pad.ext.fineHall[0].word=packed;

  RawFlash flash;
  FullRecord staging={};
  FullJournal<RawFlash> journal(flash,staging);
  struct PriorRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[HallTravelExtBytes];
    uint32_t crc;
  } old={FullRecord::PreviousLabelSignature,1,pad.cfg,{},0};
  memcpy(old.extension,&pad.ext,HallTravelExtBytes);
  old.crc=crc32(reinterpret_cast<const uint8_t*>(&old),offsetof(PriorRecord,crc));
  LabelRecord title;
  memcpy(title.labels.data,"Fine travel",11);
  title.crc=title.checksum(old.crc);
  flash.put(journal.address(0),old);
  flash.put(journal.address(0)+sizeof(old),title);
  Settings restored;
  Extended profile;
  LabelRecord names;
  assert(journal.load(restored,profile)&&journal.named&&journal.labelOffset==sizeof(old));
  assert(profile.switchTravelUm[0]==4000&&!usesFineHall(profile));
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));
  assert(journal.save(pad.cfg,pad.ext)&&journal.load(restored,profile)&&journal.labelOffset==sizeof(FullRecord));
  assert(profile.fineHall[0].word==packed);
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 27","FP1 XINFO 27 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR FINE_HALL_UPDATE");
  device.expect("FP1 XINFO 28","FP1 XINFO 28 2480");
  device.expect("FP1 XGET 2472","FP1 XDATA 2472 2d4d001000000000\n");
  puts("PASS fine Hall thresholds, backward wire gates and named journal migration");
}

void checkMetricHall(){
  Pad pad;
  pad.cfg.rest[0]=2000;pad.cfg.floor[0]=6000;
  pad.cfg.rest[1]=12000;pad.cfg.floor[1]=8000;
  for(int i=0;i<2;++i){
    pad.ext.switchTravelUm[i]=4000;
    pad.ext.analog[i].smoothing=1;
    pad.ext.analog[i].curve=2; // Physical-distance thresholds bypass the response curve.
  }
  auto &metric=pad.ext.metricHall[0];
  metric={{3901,0,0,0,0,0,4000}};
  pad.ext.metricHall[1]=metric;
  pad.resetKeys();
  const auto scan=[&](int depth){pad.scan(2000+depth,12000-depth);};
  const auto expect=[&](int depth,bool down){
    scan(depth);
    for(unsigned i=0;i<2;++i){
      const auto &key=pad.key[i];
      assert(key.down==down&&key.metricAt==depth&&key.at==depth/4&&pad.hallDepthUm(i)==unsigned(depth));
    }
  };
  assert(valid(pad.ext));
  expect(0,false);expect(3900,false);expect(3901,true);expect(1,true);expect(0,false);
  metric={{1,MetricHall::AutomaticRelease,0,0,0,0,4000}};
  pad.ext.metricHall[1]=metric;
  expect(1,true);expect(0,false);
  metric={{9,0,3,5,0,0,3999}};
  pad.ext.metricHall[1]=metric;
  for(auto &analog:pad.ext.analog)analog.rtStart=Analog::RangedRt;
  pad.cfg.v[2]=pad.cfg.v[3]=pad.cfg.v[6]=pad.cfg.v[7]=0; // The exact bank owns RT enable.
  expect(2,false);expect(3,true);expect(20,true);expect(16,true);expect(15,false);
  expect(17,false);expect(18,true);expect(0,false);
  auto malformed=pad.ext;
  malformed.metricHall[0].um[HallRelease]=9;
  assert(!valid(malformed));
  malformed=pad.ext;malformed.metricHall[0].um[HallActuation]=0;
  assert(!valid(malformed));
  malformed=pad.ext;malformed.metricHall[0].um[HallReleaseDelta]=0;
  assert(!valid(malformed));

  RawFlash flash;
  FullRecord staging={};
  FullJournal<RawFlash> journal(flash,staging);
  struct PriorRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[FineHallExtBytes];
    uint32_t crc;
  } old={FullRecord::FineHallLabelSignature,1,pad.cfg,{},0};
  memcpy(old.extension,&pad.ext,FineHallExtBytes);
  old.crc=crc32(reinterpret_cast<const uint8_t*>(&old),offsetof(PriorRecord,crc));
  LabelRecord title;
  memcpy(title.labels.data,"Metric travel",13);
  title.crc=title.checksum(old.crc);
  flash.put(journal.address(0),old);
  flash.put(journal.address(0)+sizeof(old),title);
  Settings restored;
  Extended profile;
  LabelRecord names;
  assert(journal.load(restored,profile)&&journal.named&&journal.labelOffset==sizeof(old));
  assert(!usesMetricHall(profile)&&profile.switchTravelUm[0]==4000);
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));
  assert(journal.save(pad.cfg,pad.ext)&&journal.load(restored,profile)&&journal.labelOffset==sizeof(FullRecord));
  assert(!memcmp(&profile,&pad.ext,sizeof profile));
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 32","FP1 XINFO 32 2480");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=FineHallExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR METRIC_HALL_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR METRIC_HALL_UPDATE");
  device.expect("FP1 XINFO 33","FP1 XINFO 33 2508");
  device.expect("FP1 XGET 2480","FP1 XDATA 2480 0900000003000500000000009f0f0900000003000500000000009f0f\n");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=MetricHallExtBytes;
  device.expect("FP1 XEND","FP1 OK");
  puts("PASS full-travel Hall thresholds, reversed sensors, exact RT steps and named record migration");
}

void checkReleaseDelay(){
  constexpr unsigned delayUs=10000;
  const uint16_t fixed[]={4,25,0,0};
  const uint16_t rapid[]={4,25,8,8};
  Analog curve;
  Key key;
  const auto enter=[&](const uint16_t *settings,int point,uint32_t us,bool down){
    key.tick(settings,point,curve,0,us,false,{},MetricHall{},1000,0,delayUs);
    assert(key.down==down&&key.at==point);
  };
  const uint32_t releaseAt=UINT32_MAX-4999;
  enter(fixed,0,releaseAt-3000,false);
  enter(fixed,300,releaseAt-2000,true);
  enter(fixed,200,releaseAt,false); // Release reports immediately.
  enter(fixed,300,releaseAt+500,false);
  enter(fixed,0,releaseAt+1200,false); // A short bounce is discarded.
  enter(fixed,300,releaseAt+9999,false);
  enter(fixed,300,releaseAt+10000,true); // Held through expiry, with micros() wrapped.
  assert(key.taps==2);

  key=Key{};
  curve.curve=Analog::GlobalRt;
  enter(rapid,0,1,false);
  enter(rapid,650,2,true);
  enter(rapid,570,1000,false);
  enter(rapid,650,10999,false);
  enter(rapid,650,11000,true);

  key=Key{};
  curve.curve=0;
  curve.rtStart=Analog::RangedRt|60;
  enter(rapid,0,1,false);
  enter(rapid,300,2,true); // Fixed actuation outside the RT window.
  enter(rapid,0,1000,false);
  enter(rapid,300,2000,false);
  enter(rapid,300,11000,true);
  enter(rapid,0,12000,false);
  enter(rapid,300,13000,false);
  enter(rapid,220,14000,false); // No stale fixed crossing after returning above actuation.
  enter(rapid,220,22000,false);
  enter(rapid,300,22001,true);

  Pad pad;
  pad.cfg.rest[0]=2000;pad.cfg.floor[0]=6000;
  pad.cfg.rest[1]=12000;pad.cfg.floor[1]=8000;
  pad.ext.analog[0].smoothing=pad.ext.analog[1].smoothing=1;
  pad.ext.releaseDelayMs=10;
  pad.ext.socd=LastInput;
  pad.resetKeys();
  pad.scan(2000,12000,1);
  pad.scan(4000,12000,2);assert(pad.outputs==1);
  pad.scan(4000,10000,3);assert(pad.outputs==2);
  pad.scan(4000,12000,4);assert(pad.outputs==1); // SOCD restores the still-held key.
  pad.scan(4000,10000,5);assert(pad.outputs==1&&!pad.key[1].down);
  pad.scan(4000,10000,10004);assert(pad.outputs==2&&pad.key[1].down);

  pad.ext.maps[0][0].mode=DynamicKeystrokes;
  auto &dks=pad.ext.dynamic[0][0];
  dks.rows[0]={0,{4,0,0},43};
  dks.rows[1]={0,{5,0,0},12};
  const auto dksAt=[&](Actions &actions,unsigned depth,uint32_t ms){
    pad.key[0].at=depth;
    pad.key[1].down=false;
    return actions.tick(pad,ms);
  };
  Actions actions;
  assert(!dksAt(actions,0,UINT32_MAX-7).keys[2]);
  assert(dksAt(actions,251,UINT32_MAX-6).keys[2]==4);
  assert(dksAt(actions,750,UINT32_MAX-5).keys[3]==5);
  assert(!dksAt(actions,200,UINT32_MAX-4).keys[2]);
  assert(!dksAt(actions,750,4).keys[2]);
  assert(dksAt(actions,750,5).keys[3]==5); // The two depth stages still fire normally after the gate.

  RawFlash flash;
  FullRecord staging={};
  FullJournal<RawFlash> journal(flash,staging);
  struct PriorRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[MetricHallExtBytes];
    uint32_t crc;
  } old={FullRecord::MetricHallLabelSignature,1,pad.cfg,{},0};
  pad.ext.switchTravelUm[0]=4000;
  pad.ext.metricHall[0]={{85,0,0,0,0,0,4000}};
  memcpy(old.extension,&pad.ext,MetricHallExtBytes);
  old.crc=crc32(reinterpret_cast<const uint8_t*>(&old),offsetof(PriorRecord,crc));
  LabelRecord title;
  memcpy(title.labels.data,"Rollover",8);
  title.crc=title.checksum(old.crc);
  flash.put(journal.address(0),old);
  flash.put(journal.address(0)+sizeof old,title);
  Settings restored;
  Extended extension;
  LabelRecord names;
  assert(journal.load(restored,extension)&&journal.named&&journal.labelOffset==sizeof old);
  assert(usesMetricHall(extension)&&!extension.releaseDelayMs);
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));
  assert(journal.save(pad.cfg,pad.ext)&&journal.load(restored,extension)&&extension.releaseDelayMs==10);
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 33","FP1 XINFO 33 2508");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;device.p.uploaded=MetricHallExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR RELEASE_DELAY_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR RELEASE_DELAY_UPDATE");
  device.expect("FP1 XINFO 34","FP1 XINFO 34 2512");
  device.expect("FP1 XGET 2508","FP1 XDATA 2508 0a000000\n");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;device.p.uploaded=ReleaseDelayExtBytes;
  device.p.staging.extra.timingReserved[1]=1;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.staging.extra.timingReserved[1]=0;
  device.expect("FP1 XEND","FP1 OK");
  puts("PASS per-switch post-release timing, DKS, rollover, SOCD, migration and wire gates");
}

void checkScreenArea(){
  const ScreenArea defaults;
  assert(!defaults.custom());
  assert(ScreenArea::coordinate(0,1000,1000)==16384);
  assert(ScreenArea::coordinate(uint16_t(-500),1000,1000)==8192);
  assert(ScreenArea::coordinate(500,1000,1000)==24575);
  assert(ScreenArea::coordinate(uint16_t(-1000),1000,1000)==0);
  assert(ScreenArea::coordinate(1000,1000,1000)==32767);
  assert(ScreenArea::coordinate(9000,1000,1000)==32767);
  assert(ScreenArea::coordinate(uint16_t(-9000),1000,1000)==0);
  assert(ScreenArea::coordinate(uint16_t(-500),0,1000)==16384);
  assert(ScreenArea::coordinate(500,1000,0)==16384);
  assert(ScreenArea::coordinate(0x8000,65535,65535)==8208);
  assert(ScreenArea::coordinate(0x7fff,65535,65535)==24559);

  Extended ext;
  const Step script[]={
    {LiteralLow,0xe8,3},{LiteralHigh,0xd0,7},{PointerLiteral,PointerPixels,0},{SleepMs,20,0},
    {LoadLow,0x80,0xfd},{LoadHigh,0x34,0x12},{LoadLow+1,0x98,0xfe},{LoadHigh+1,0x78,0x56},
    {PointerLiteral,PointerPixelRegisterBase,1},{SleepMs,20,0},
    {LiteralLow,0xe8,3},{LiteralHigh,0xd0,7},{PointerLiteral,0,0},{EndProgram,0,0}
  };
  for(unsigned i=0;i<sizeof(script)/sizeof(Step);++i)ext.step(0,i)=script[i];
  assert(valid(ext)&&requiresScriptHidProfile(ext)&&usesScreenArea(ext));
  ext.screenArea={1280,720,1600,2560};
  SequencePlayer player;
  player.start(0,100);
  HidState first;
  player.read(ext,first,100,true);
  assert(first.scriptAbsolute&&first.absoluteX==26623&&first.absoluteY==29183);
  HidState registers;
  player.read(ext,registers,120,true);
  assert(registers.scriptAbsolute&&registers.absoluteX==8192&&registers.absoluteY==8192);
  HidState raw;
  player.read(ext,raw,140,true);
  assert(raw.scriptAbsolute&&raw.absoluteX==1000&&raw.absoluteY==2000);

  ext.step(1,0)={PointerLiteral,HallTravel+PointerPixelRegisterBase,RomByte};
  assert(valid(ext)&&usesHallTravelProfile(ext)&&requiresScriptRomProfile(ext)&&requiresRegisterProfile(ext));
  ext.step(1,0)={PointerLiteral,RegisterOperandLimit+PointerPixelRegisterBase,0};
  assert(!valid(ext));
  ext.step(1,0)={PointerLiteral,PointerPixels,1};
  assert(!valid(ext));
  ext.step(1,0)={};

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 34","FP1 XINFO 34 2512");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=ext;
  device.p.staging.extra.screenArea=ScreenArea{};
  device.p.uploaded=ReleaseDelayExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext.screenArea=ext.screenArea;
  assert(!requiresScriptHidProfile(device.p.ext)&&usesScreenArea(device.p.ext));
  device.expect("FP1 XGET 0","FP1 ERR SCREEN_AREA_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCREEN_AREA_UPDATE");
  device.p.ext=ext;
  device.p.ext.screenArea=ScreenArea{};
  device.expect("FP1 XGET 0","FP1 ERR SCREEN_AREA_UPDATE");
  device.expect("FP1 XINFO 35","FP1 XINFO 35 2520");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=ext;device.p.uploaded=sizeof(Extended);
  device.expect("FP1 XEND","FP1 OK");
  device.expect("FP1 XGET 2512","FP1 XDATA 2512 0005d0024006000a\n");

  RawFlash flash;
  FullRecord staging={};
  FullJournal<RawFlash> journal(flash,staging);
  Settings tuned;
  tuned.rest[0]=8200;tuned.rest[1]=8100;tuned.floor[0]=10200;tuned.floor[1]=6100;
  Extended previous;
  previous.releaseDelayMs=17;
  previous.step(0,0)={PointerLiteral,0,0};
  struct PriorRecord {
    uint32_t signature,sequence;
    Settings basic;
    uint8_t extension[ReleaseDelayExtBytes];
    uint32_t crc;
  } old={FullRecord::ReleaseDelayLabelSignature,1,tuned,{},0};
  memcpy(old.extension,&previous,sizeof old.extension);
  old.crc=crc32(reinterpret_cast<const uint8_t*>(&old),offsetof(PriorRecord,crc));
  LabelRecord title;
  memcpy(title.labels.data,"Pixel pointer",13);
  title.crc=title.checksum(old.crc);
  flash.put(journal.address(0),old);
  flash.put(journal.address(0)+sizeof old,title);
  Settings restored;
  Extended profile;
  LabelRecord names;
  assert(journal.load(restored,profile)&&journal.named&&journal.labelOffset==sizeof old);
  assert(profile.releaseDelayMs==17&&!usesScreenArea(profile)&&profile.step(0,0).key==PointerLiteral);
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));
  assert(journal.save(tuned,ext)&&journal.load(restored,profile)&&usesScreenArea(profile));
  assert(!memcmp(&profile.screenArea,&ext.screenArea,sizeof(ScreenArea)));
  assert(journal.readLabels(names)&&!memcmp(names.labels.data,title.labels.data,sizeof title.labels.data));
  puts("PASS Sayo pixel pointer literals, signed registers, bounds, legacy units, flash migration and protocol gates");
}

void checkLocalMenu(){
  using Menu=LocalMenu;
  struct Rig {
    Device board;
    Menu menu;
    uint32_t now=0;
    int knob=0;
    Rig(){board.boot();}
    Pad &pad(){return board.p;}
    void step(uint32_t advance,int x,int y,int dial){
      now+=advance;
      board.x=x;board.y=y;board.kn=knob=dial;
      for(unsigned i=0;i<64;++i){
        pad().scan(x,y,now*1000);
        pad().volume(dial,!menu.guardDial());
      }
      menu.tick(pad(),board,now);
    }
    void neutral(int dial,uint32_t advance=20){step(advance,pad().cfg.rest[0],pad().cfg.rest[1],dial);}
    void press(int key,int dial){
      neutral(dial);
      step(20,key==0?pad().cfg.floor[0]:pad().cfg.rest[0],key==1?pad().cfg.floor[1]:pad().cfg.rest[1],dial);
      neutral(dial);
    }
    static int item(unsigned index,unsigned count){return index*Full/(count-1);}
    void home(unsigned index){press(1,item(index,Menu::HomeItems));}
    void beginCalibrated(){
      menu=Menu{};
      board.boot();now=0;
      neutral(0);neutral(Full);neutral(0);neutral(0);
      assert(menu.page==Menu::Home&&pad().localMenu&&pad().outputPaused());
    }
  } rig;

  rig.step(10,8200,8100,-1);
  assert(rig.menu.boot==Menu::FindStop);
  rig.step(20,8200,8100,0);
  assert(rig.menu.guardDial());
  rig.step(20,8200,8100,Full);
  assert(!rig.menu.active()&&!rig.pad().dial.pending);
  rig.step(20,8200,8100,0);
  assert(rig.menu.page==Menu::Rest&&rig.pad().localMenu&&!rig.pad().editing&&!rig.pad().ready);
  rig.step(20,8200,8100,0);
  rig.step(Menu::CaptureDelay-1,8200,8100,0);
  assert(rig.menu.page==Menu::Rest&&!rig.pad().hasRest);
  rig.step(1,8200,8100,0);
  assert(rig.menu.page==Menu::Floor&&rig.pad().hasRest);
  rig.step(20,8200,8100,Full);
  rig.step(Menu::CaptureDelay,8200,8100,Full);
  assert(rig.menu.page==Menu::Floor&&rig.pad().hasRest&&rig.menu.message&&!rig.board.data.writes);
  rig.step(20,11500,5200,Full);
  rig.step(Menu::CaptureDelay,11500,5200,Full);
  assert(rig.menu.page==Menu::Review&&rig.pad().ready&&rig.pad().cfg.floor[1]==5200);
  rig.step(20,11500,5200,0);
  assert(rig.menu.active()&&!rig.board.data.writes);
  rig.board.data.fail=true;
  rig.neutral(0);
  assert(rig.menu.page==Menu::Review&&rig.board.data.writes==1&&!rig.pad().saved.calibrated());
  rig.neutral(0);
  assert(rig.board.data.writes==1);
  rig.board.data.fail=false;
  rig.neutral(Full/2);
  rig.neutral(0);
  assert(!rig.menu.active()&&!rig.pad().localMenu&&rig.board.data.writes==2&&rig.pad().saved.calibrated());

  // Ordinary host output resumes only after the switches return to neutral.
  rig.step(20,11500,8100,0);
  assert(!rig.pad().key[0].down);
  rig.neutral(0);
  rig.step(20,11500,8100,0);
  assert(rig.pad().key[0].down&&rig.pad().key[0].taps==1);
  memcpy(rig.board.savedLabels.labels.data,"Local label",11);
  auto &settings=rig.board.savedExt;
  settings.switchTravelUm[0]=4000;
  settings.metricHall[0]={{1000,0,300,400,0,0,4000}};
  settings.analog[0].rtStart=Analog::RangedRt;
  settings.switchTravelUm[1]=4000;
  settings.fineHall[1].word=FineHall::Enabled|3u;
  assert(valid(settings));
  rig.beginCalibrated();

  Wire.display=0x3d;
  Display display;
  display.begin();
  rig.pad().cfg.v[9]=0;
  display.tick(rig.pad(),rig.now,rig.now*1000,&rig.menu);
  assert(display.addr==0x3d&&display.contrast>=50);
  assert(memcmp(display.pix,display.sent,sizeof display.pix));
  rig.pad().cfg.v[9]=rig.pad().saved.v[9];
  rig.home(Menu::KeyTuning);
  rig.press(1,0);
  assert(rig.menu.page==Menu::Tune&&rig.menu.selectedKey==0);
  rig.press(1,0);
  assert(rig.menu.page==Menu::Adjust&&rig.menu.draftValue(rig.pad())==1000);
  rig.neutral(Full);
  assert(rig.menu.draftValue(rig.pad())==4000);
  rig.press(0,Full);
  assert(rig.menu.page==Menu::Tune&&Menu::point(rig.pad(),0,HallActuation)==1000);
  rig.press(1,0);
  rig.press(1,Full);
  assert(rig.menu.page==Menu::Tune&&Menu::point(rig.pad(),0,HallActuation)==4000);
  assert(Menu::point(rig.pad(),0,HallRelease)==0);
  assert(rig.pad().ext.fineHall[1].word==settings.fineHall[1].word);
  assert(rig.pad().key[0].taps==0&&rig.pad().key[1].taps==0);
  assert(rig.board.data.writes==2);

  Menu::writeMode(rig.pad(),0,Menu::Off);
  assert(!rig.pad().cfg.v[2]&&!rig.pad().cfg.v[3]&&!rig.pad().ext.metricHall[0][HallPressDelta]);
  Menu::writeMode(rig.pad(),0,Menu::Global);
  assert(rig.pad().ext.analog[0].globalRt()&&!rig.pad().ext.analog[0].rangedRt());
  assert(Menu::point(rig.pad(),0,HallPressDelta)==320&&Menu::point(rig.pad(),0,HallReleaseDelta)==320);
  Menu::writePoint(rig.pad(),0,HallRelease,-1);
  assert(rig.pad().ext.metricHall[0][HallRelease]==MetricHall::AutomaticRelease);
  Menu::writeMode(rig.pad(),1,Menu::Off);
  assert(!Menu::point(rig.pad(),1,HallPressDelta)&&rig.pad().ext.fineHall[1].correction(HallActuation)==3);
  assert(valid(rig.pad().ext)&&rig.pad().cfg.controlsOK());
  rig.press(0,0);rig.press(0,0);
  assert(rig.menu.page==Menu::Home);
  rig.home(Menu::Save);
  assert(!rig.menu.active()&&rig.board.data.writes==3);
  assert(!memcmp(rig.board.savedLabels.labels.data,"Local label",11));
  rig.beginCalibrated();
  assert(Menu::point(rig.pad(),0,HallActuation)==4000&&Menu::point(rig.pad(),0,HallRelease)==-1);

  rig.home(Menu::DeviceOptions);
  rig.press(1,0);
  assert(rig.menu.page==Menu::AdjustOption&&rig.menu.draftOption(rig.pad())==1);
  rig.press(1,Full);
  assert(rig.menu.page==Menu::Options&&rig.pad().ext.reportDelay==10);
  rig.press(0,0);
  rig.pad().ext.display=Graphic;
  rig.pad().ext.bitmap[0]=0xff;
  rig.home(Menu::ClearImage);
  rig.press(1,0);
  assert(rig.menu.page==Menu::Home&&!rig.pad().ext.bitmap[0]&&rig.pad().ext.display==Standard);

  rig.home(Menu::Calibrate);
  rig.press(1,Rig::item(1,3));
  rig.step(20,8250,8100,0);
  rig.step(Menu::CaptureDelay,8250,8100,0);
  rig.step(20,11700,6500,Full);
  rig.step(Menu::CaptureDelay,11700,6500,Full);
  assert(rig.menu.page==Menu::Review&&rig.pad().cfg.floor[0]==11700&&rig.pad().cfg.floor[1]==5200);
  rig.neutral(0);
  assert(rig.menu.page==Menu::Home);
  rig.home(Menu::Discard);
  assert(!rig.menu.active()&&rig.pad().cfg.floor[0]==11500&&rig.pad().ext.reportDelay==1&&rig.board.data.writes==3);

  rig.beginCalibrated();
  rig.home(Menu::TestKeys);
  rig.step(20,11500,5200,Rig::item(Menu::TestKeys,Menu::HomeItems));
  assert(rig.menu.page==Menu::TravelTest&&rig.pad().key[1].down&&!rig.pad().key[1].taps);
  Actions actions;
  assert(!actions.tick(rig.pad(),rig.now).keys[2]);
  Output usb;
  usb.online=true;usb.mute=false;hidFree=true;
  usb.latest[2]=29;usb.queuedRotation=12;usb.pointerPending=true;
  usb.tick(rig.pad(),rig.now);
  assert(usb.mute&&!usb.queuedRotation&&!usb.pointerPending&&lastID==1&&!lastHid[2]);
  rig.neutral(Full);
  assert(rig.menu.page==Menu::Home);
  rig.pad().key[0].taps=17;
  rig.pad().totalTaps[0]=91;
  rig.home(Menu::KeyCounts);
  rig.press(1,Full/2);
  assert(rig.menu.page==Menu::ConfirmCounts&&rig.pad().totalTaps[0]==91);
  rig.press(1,Full/2);
  assert(rig.pad().key[0].taps==17&&!rig.pad().totalTaps[0]&&rig.menu.message);
  rig.press(0,0);
  rig.pad().key[1].taps=12;
  rig.pad().totalTaps[1]=42;
  rig.home(Menu::Defaults);
  rig.press(1,0);
  assert(rig.menu.clearNames&&!usesMetricHall(rig.pad().ext)&&rig.board.data.writes==3&&
         rig.pad().key[1].taps==12&&rig.pad().totalTaps[1]==42);
  rig.board.expect("FP1 OPEN","FP1 READY 1.53.0 PCB5");
  rig.menu.tick(rig.pad(),rig.board,rig.now);
  assert(!rig.menu.active()&&rig.pad().editing&&!rig.pad().localMenu&&usesMetricHall(rig.pad().ext));
  assert(rig.board.data.writes==3);

  rig.beginCalibrated();
  rig.home(Menu::Bootloader);
  assert(rig.menu.page==Menu::ConfirmBoot&&!rig.board.bootRequested);
  rig.press(1,0);
  assert(rig.board.bootRequested&&rig.pad().localMenu);
  Menu timeout;
  rig.pad().session(false,0);
  timeout.tick(rig.pad(),rig.board,Menu::GestureTime);
  assert(timeout.boot==Menu::Done&&!timeout.active());

  Rig noDisplay;
  noDisplay.board.oledAddress=0;
  noDisplay.step(20,8200,8100,Full);
  noDisplay.step(20,8200,8100,0);
  noDisplay.step(20,8200,8100,Full);
  assert(noDisplay.menu.boot==Menu::Done&&!noDisplay.pad().outputPaused());
  Rig reverseGesture;
  reverseGesture.step(20,8200,8100,Full);
  reverseGesture.step(20,8200,8100,0);
  reverseGesture.step(20,8200,8100,Full);
  assert(reverseGesture.menu.page==Menu::Rest&&reverseGesture.pad().outputPaused());
  reverseGesture.board.oledAddress=0;
  reverseGesture.step(20,8200,8100,Full);
  assert(!reverseGesture.menu.active()&&!reverseGesture.pad().outputPaused()&&!reverseGesture.board.data.writes);

  rig.board.savedExt=Extended{};
  Settings clean;
  clean.rest[0]=8200;clean.floor[0]=11500;
  clean.rest[1]=8100;clean.floor[1]=5200;
  assert(rig.board.flash.save(clean));
  rig.beginCalibrated();
  rig.home(Menu::KeyTuning);
  rig.press(1,0);
  const int travelPicker=Rig::item(Menu::TravelField,Menu::TuneItems);
  const int unitsPicker=Rig::item(Menu::UnitsField,Menu::TuneItems);
  rig.press(1,unitsPicker);
  rig.neutral(0);
  rig.press(1,Full);
  assert(rig.menu.page==Menu::Adjust&&rig.menu.message&&!rig.pad().ext.switchTravelUm[0]);
  rig.press(0,Full);
  rig.press(1,travelPicker);
  const int at3700=Menu::StopBand+(3700-MinSwitchTravelUm)*(Full-2*Menu::StopBand)/
    (MaxSwitchTravelUm-MinSwitchTravelUm);
  rig.press(1,at3700);
  assert(rig.menu.page==Menu::Tune&&Menu::point(rig.pad(),0,Menu::TravelField)==3700);
  rig.press(1,unitsPicker);
  rig.neutral(0);
  rig.neutral(Full);
  rig.pad().pot.q=-1;
  assert(!rig.menu.applyAdjustment(rig.pad())&&Menu::units(rig.pad(),0)==Menu::Percent);
  rig.press(1,Full);
  assert(rig.menu.page==Menu::Tune&&Menu::units(rig.pad(),0)==Menu::Millimeters);
  const MetricHall defaultMetric={{925,MetricHall::AutomaticRelease,296,296,111,111,3700}};
  assert(!memcmp(&rig.pad().ext.metricHall[0],&defaultMetric,sizeof defaultMetric));
  assert(!rig.pad().ext.switchTravelUm[1]&&rig.pad().ext.fineHall[1].word==0);
  rig.press(0,0);rig.press(0,0);
  rig.home(Menu::Save);
  rig.beginCalibrated();
  assert(rig.pad().ext.switchTravelUm[0]==3700&&Menu::units(rig.pad(),0)==Menu::Millimeters);
  assert(!memcmp(&rig.pad().ext.metricHall[0],&defaultMetric,sizeof defaultMetric));
  puts("PASS OLED menu boot gesture, calibration, tuning, mute, labels, save failures and browser takeover");
}

void checkLocalHallUnits(){
  using Menu=LocalMenu;
  Pad pad;
  auto &ext=pad.ext;
  auto &analog=ext.analog[0];
  auto &metric=ext.metricHall[0];
  const auto travelUntouched=ext.switchTravelUm[1];
  ext.switchTravelUm[0]=4000;
  ext.fineHall[0].word=FineHall::Enabled|11u|(1u<<(4*HallPressDelta))|
    (11u<<(4*HallRest))|(11u<<(4*HallStart))|(4u<<(4*HallEnd));
  pad.cfg.v[1]=5;pad.cfg.v[2]=pad.cfg.v[3]=0;
  analog.rest=0;analog.rtStart=Analog::RangedRt;analog.curve=2;
  assert(valid(ext)&&pad.cfg.controlsOK());
  assert(Menu::changeUnits(pad,0,Menu::Millimeters));
  const MetricHall expected={{200,MetricHall::AutomaticRelease,0,0,0,0,4000}};
  assert(!memcmp(&metric,&expected,sizeof expected)&&valid(ext)&&pad.cfg.controlsOK());
  assert(analog.curve==2&&analog.rangedRt()&&ext.switchTravelUm[1]==travelUntouched);
  assert(Menu::changeTravel(pad,0,5000)&&metric[HallActuation]==200&&metric[HallEnd]==5000);
  Menu::writePoint(pad,0,HallEnd,3700);
  assert(Menu::changeTravel(pad,0,6000)&&metric[HallEnd]==3700);
  const auto before=metric;
  assert(!Menu::changeTravel(pad,0,3000)&&!Menu::changeTravel(pad,0,499));
  assert(ext.switchTravelUm[0]==6000&&!memcmp(&metric,&before,sizeof before));

  Menu menu;
  menu.field=HallRelease;menu.adjusting=true;
  pad.knob=Menu::StopBand-100;
  assert(menu.draftValue(pad)==-1);
  pad.knob=Menu::StopBand+100;
  assert(menu.draftValue(pad)==0);
  pad.knob=Full-Menu::StopBand+100;
  assert(menu.draftValue(pad)==199);
  Menu::writePoint(pad,0,HallRelease,0);
  assert(Menu::changeUnits(pad,0,Menu::LegacyMillimeters));
  assert(!Menu::autoRelease(pad,0)&&Menu::point(pad,0,HallRelease)==5);
  assert(Menu::changeUnits(pad,0,Menu::Millimeters));
  Menu::writePoint(pad,0,HallRelease,0);
  assert(Menu::changeTravel(pad,0,0)&&Menu::units(pad,0)==Menu::Percent);
  assert(!Menu::autoRelease(pad,0)&&analog.fixedRelease==1&&valid(ext));

  assert(Menu::changeTravel(pad,0,4000)&&Menu::changeUnits(pad,0,Menu::Millimeters));
  Menu::writePoint(pad,0,HallActuation,3999);
  Menu::writePoint(pad,0,HallRelease,3998);
  assert(Menu::changeUnits(pad,0,Menu::LegacyMillimeters)&&analog.fixedRelease==94);
  assert(valid(ext)&&pad.cfg.controlsOK());
  puts("PASS OLED Hall unit conversion, packed legacy profiles, fixed zero, knob stops and travel resizing");
}

void checkTapJournal(){
  TapSchedule schedule;
  assert(!schedule.due(2500,true,false,false));
  assert(!schedule.due(3999,false,false,false));
  assert(schedule.due(4000,false,false,false));
  assert(!schedule.due(4000,false,true,false));
  assert(schedule.due(4000,false,true,true));
  schedule.lastAttempt=8500;
  assert(!schedule.due(10999,false,true,false));
  assert(schedule.due(11000,false,true,false));
  schedule.lastInput=schedule.lastAttempt=UINT32_MAX-999;
  assert(!schedule.due(1499,false,false,false)&&schedule.due(1500,false,false,false));

  struct FlashPages {
    uint8_t bytes[8192];
    int bytesUntilPowerLoss=-1;
    unsigned erases=0, writes=0, protects=0;
    bool allowBackup=false, eraseLies=false, loseCommitAcknowledgement=false;
    FlashPages(){memset(bytes,0xff,sizeof bytes);}
    bool read(unsigned offset,void *to,unsigned size) const {
      assert(offset+size<=sizeof bytes);
      memcpy(to,bytes+offset,size);return true;
    }
    bool program(unsigned offset,const void *from,unsigned size){
      assert(offset+size<=TapJournal::Banks*TapJournal::BankBytes);
      ++writes;
      const auto *src=static_cast<const uint8_t*>(from);
      for(unsigned i=0;i<size;++i){
        if(bytesUntilPowerLoss==0)return false;
        if(bytesUntilPowerLoss>0)--bytesUntilPowerLoss;
        assert((bytes[offset+i]&src[i])==src[i]);
        bytes[offset+i]&=src[i];
      }
      return !(loseCommitAcknowledgement&&size==sizeof(uint32_t));
    }
    bool erase(unsigned offset,unsigned size){
      assert(offset%TapJournal::BankBytes==0&&size==TapJournal::BankBytes&&offset+size<=2048);
      ++erases;
      if(!eraseLies)memset(bytes+offset,0xff,size);
      return true;
    }
    bool recycle(unsigned bank){
      return recycleTapBank(*this,bank,[&](){++protects;return allowBackup;});
    }
  } flash;
  TapJournal journal;
  assert(journal.load(flash)&&journal.loaded&&journal.active<0&&!journal.saved[0]&&!journal.saved[1]);
  const uint32_t initial[2]={26,51}, later[2]={45,73}, cleared[2]={};
  assert(journal.save(flash,initial)&&journal.active==0&&journal.sequence==1);
  assert(flash.writes==2&&journal.save(flash,initial)&&flash.writes==2);
  for(int n=0;n<int(sizeof(TapRecord));++n){
    FlashPages torn=flash;
    TapJournal before=journal;
    torn.bytesUntilPowerLoss=n;
    assert(!before.save(torn,later));
    TapJournal reboot;
    assert(reboot.load(torn)&&reboot.sequence==1&&reboot.saved[0]==26&&reboot.saved[1]==51);
    torn.bytesUntilPowerLoss=-1;
    assert(reboot.save(torn,later)&&reboot.saved[0]==45&&reboot.saved[1]==73);
  }
  flash.loseCommitAcknowledgement=true;
  assert(journal.save(flash,later)&&journal.sequence==2);
  flash.loseCommitAcknowledgement=false;
  assert(journal.save(flash,cleared));
  TapJournal reboot;
  assert(reboot.load(flash)&&reboot.sequence==3&&!reboot.saved[0]&&!reboot.saved[1]);

  FlashPages full;
  memset(full.bytes+2048,0x47,sizeof full.bytes-2048);
  Settings tuned;
  tuned.rest[0]=8000;tuned.floor[0]=10800;tuned.rest[1]=8100;tuned.floor[1]=5500;
  Record newestLegacy{0x46500101,12,tuned,0};newestLegacy.crc=newestLegacy.checksum();
  Record oldestLegacy=newestLegacy;
  oldestLegacy.sequence=11;oldestLegacy.crc=oldestLegacy.checksum();
  assert(full.program(0,&newestLegacy,sizeof newestLegacy));
  assert(full.program(1024,&oldestLegacy,sizeof oldestLegacy));
  TapJournal cycle;
  assert(cycle.load(full));
  for(unsigned i=1;i<=2*TapJournal::Slots;++i){
    const uint32_t totals[2]={i,2*i};
    assert(cycle.save(full,totals));
  }
  assert(cycle.active==1&&cycle.needsErase()&&!full.erases);
  const uint32_t next[2]={600,700};
  assert(!cycle.save(full,next)&&full.protects==1&&!full.erases);
  FlashPages erasedWithoutBackup=full;
  auto afterLoss=cycle;
  erasedWithoutBackup.allowBackup=true;
  erasedWithoutBackup.bytesUntilPowerLoss=0;
  assert(!afterLoss.save(erasedWithoutBackup,next)&&erasedWithoutBackup.protects==2&&erasedWithoutBackup.erases==1);
  assert(reboot.load(erasedWithoutBackup)&&reboot.saved[0]==2*TapJournal::Slots&&reboot.active==1);
  FlashPages eraseFailure=full;
  auto afterBadErase=cycle;
  eraseFailure.allowBackup=true;eraseFailure.eraseLies=true;
  assert(!afterBadErase.save(eraseFailure,next)&&afterBadErase.active==1);
  full.allowBackup=true;
  assert(cycle.save(full,next)&&cycle.active==0&&full.erases==1&&full.protects==2);
  assert(!memcmp(&newestLegacy,full.bytes,sizeof newestLegacy));
  assert(!memcmp(&oldestLegacy,full.bytes+1024,sizeof oldestLegacy));
  for(unsigned i=2048;i<sizeof full.bytes;++i)assert(full.bytes[i]==0x47);
  assert(reboot.load(full)&&reboot.saved[0]==600&&reboot.saved[1]==700);

  FlashPages wrap;
  TapRecord nearWrap{TapRecord::Signature,UINT32_MAX,{42,78},0};nearWrap.crc=nearWrap.checksum();
  assert(wrap.program(TapJournal::address(0,0),&nearWrap,sizeof nearWrap));
  assert(reboot.load(wrap)&&reboot.sequence==UINT32_MAX);
  assert(reboot.save(wrap,next)&&reboot.sequence==0);
  assert(reboot.load(wrap)&&reboot.sequence==0&&reboot.saved[0]==600);

  Device pad;
  pad.p.cfg=tuned;pad.p.saved=tuned;
  pad.p.ext.analog[0].smoothing=pad.p.ext.analog[1].smoothing=1;
  pad.p.ext.socd=Neutral;
  pad.p.resetKeys();
  pad.p.totalTaps[0]=UINT32_MAX;
  pad.p.scan(8000,8100,1000);pad.p.scan(10800,5500,2000);
  assert(!pad.p.outputs&&pad.p.key[0].taps==1&&pad.p.key[1].taps==1);
  assert(pad.p.totalTaps[0]==UINT32_MAX&&pad.p.totalTaps[1]==1);
  pad.p.session(true,3);
  pad.p.ext.analog[0].smoothing=pad.p.ext.analog[1].smoothing=1;
  pad.p.scan(8000,8100,3000);pad.p.scan(10800,5500,4000);
  assert(pad.p.key[0].taps==2&&pad.p.totalTaps[1]==1);
  pad.expect("FP1 COUNTS","FP1 COUNTS 4294967295 1");
  pad.countWriteFailed=true;
  pad.expect("FP1 COUNTS RESET","FP1 ERR COUNTER_WRITE");
  pad.expect("FP1 COUNTS","FP1 COUNTS 4294967295 1");
  const auto sessionTaps=pad.p.key[0].taps;
  pad.countWriteFailed=false;
  pad.expect("FP1 COUNTS RESET","FP1 COUNTS 0 0");
  assert(pad.p.key[0].taps==sessionTaps&&!memcmp(&pad.p.cfg,&tuned,sizeof tuned));
  puts("PASS persistent tap counts, torn writes, protected legacy rollover, reset and independent script totals");
}

void checkRegisterPrint(){
  const auto character=[](unsigned usage){
    if(usage==45)return '-';
    if(usage==39)return '0';
    if(usage==4)return 'a';
    assert(usage>=30&&usage<=38);
    return char('1'+usage-30);
  };
  RegisterText number;
  number.start(UINT32_MAX,false);
  char unsignedMax[11]={};
  unsigned digits=0;
  while(number.place){assert(digits<10);unsignedMax[digits++]=character(number.usage());number.advance();}
  assert(!strcmp(unsignedMax,"4294967295"));

  Pad pad;
  pad.ready=true;pad.activeHid=HidGamepad;
  const Step steps[]={
    {PrintRegister,0,0},{PrintRegister,1,1},{PrintRegister,2,0},
    {KeyDown,4,20},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof steps/sizeof(*steps);++row)pad.ext.step(0,row)=steps[row];
  assert(valid(pad.ext)&&usesRegisterPrintProfile(pad.ext));
  assert(!validFlow({PrintRegister,0,2},0));
  assert(!validFlow({PrintRegister,RegisterOperandLimit,0},0));
  Output usb;
  usb.online=true;usb.mute=false;
  auto &script=usb.actions.programs[0];
  script.start(0,100);
  script.registers[0]=1001;
  script.registers[1]=0x80000000u;
  char typed[32]={};
  unsigned printed=0;
  bool held=false;
  for(uint32_t ms=100;ms<=1480;++ms){
    hidFree=ms%11==1;
    hidAccept=ms!=122;
    const auto prior=hidReportCount[1];
    usb.tick(pad,ms);
    if(ms==100)script.registers[0]=9; // The first instruction already sampled R0.
    if(hidReportCount[1]==prior)continue;
    assert(lastID==1&&!lastHid[0]);
    if(lastHid[2]){
      assert(!held);
      assert(printed+1<sizeof typed);
      typed[printed++]=character(lastHid[2]);
    }
    held=bool(lastHid[2]);
  }
  hidFree=hidAccept=true;
  assert(!held&&script.id<0&&!strcmp(typed,"1001-21474836480a"));

  // Both scripts share the keyboard without interleaving their digits.
  pad.ext.step(0,1)={EndProgram,0,0};
  Actions actions;
  actions.programs[0].start(0,0);
  actions.programs[0].registers[0]=12;
  actions.programs[1].start(0,0);
  actions.programs[1].registers[0]=34;
  memset(typed,0,sizeof typed);printed=0;
  uint8_t previous=0;
  for(uint32_t ms=0;ms<250;++ms){
    const auto keys=actions.tick(pad,ms);
    const auto usage=keys.keys[2];
    if(usage&&usage!=previous){assert(printed+1<sizeof typed);typed[printed++]=character(usage);}
    previous=usage;
  }
  assert(!strcmp(typed,"1234"));

  SequencePlayer interrupted;
  ScriptGlobals shared;
  ScriptInput input;
  input.globals=&shared;
  interrupted.start(0,300);
  interrupted.registers[0]=123;
  HidState state;
  interrupted.read(pad.ext,state,300,true,true,input);
  assert(interrupted.composing());
  state=HidState{};
  interrupted.read(pad.ext,state,310,true,false,input);
  assert(!state.composing&&interrupted.id<0);

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 21","FP1 XINFO 21 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_PRINT_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_PRINT_UPDATE");
  device.expect("FP1 XINFO 22","FP1 XINFO 22 2472");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  puts("PASS register text snapshots, signed bounds, USB backpressure, keyboard arbitration and wire protection");
}

void checkScriptLight(){
  Pad pad;
  pad.ready=true;
  pad.ext.ledMode=1;
  pad.ext.ledR=28;pad.ext.ledG=56;pad.ext.ledB=84;pad.ext.ledLevel=128;
  pad.ext.maps[0][1].mode=Sequence;
  const auto initial=pad.ext;
  const Step steps[]={
    {CopyRegister,0,SelectedLed},
    {LiteralLow,0x56,0x34},{LiteralHigh,0x12,0},{StoreOperand,SelectedLedColor,0},
    {SleepMs,67,0},
    {CopyRegister,1,AllLedColor},
    {LiteralLow,0xab,0x90},{LiteralHigh,0x78,0},{StoreOperand,AllLedColor,0},
    {SleepMs,67,0},
    {LiteralLow,255,0},{StoreOperand,SelectedLed,0},
    {CopyRegister,2,SelectedLedColor},
    {SleepMs,67,0},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof steps/sizeof(*steps);++row)pad.ext.step(0,row)=steps[row];
  assert(valid(pad.ext)&&usesScriptLightProfile(pad.ext));
  assert(!usesScriptLightProfile(initial));
  assert(validFlow({CopyRegister,SelectedLed,0},0));
  assert(validFlow({CompareSignedGreater,uint8_t(UnsignedCompare|SelectedLedColor),AllLedColor},0));
  pad.ext.step(1,0)={224,0,20}; // Native modifier taps still use their original opcode.
  assert(valid(pad.ext));

  Output usb;
  usb.online=true;usb.mute=false;
  Indicator indicator;
  indicator.begin();
  for(unsigned ms=1;ms<=270;++ms){
    const bool held=ms>=60&&ms<=80;
    pad.key[1].down=held;
    pad.outputs=held?2:0;
    usb.tick(pad,ms);
    indicator.tick(pad,ms);
    if(ms==50)assert(indicator.pixel.color==0x0e1c2a);
    if(ms==80)assert(pad.scriptLight==0x123456&&indicator.pixel.color==0x091a2b);
    if(ms==150)assert(pad.scriptLight==0x7890ab&&indicator.pixel.color==0x3c4855);
    if(ms==210)assert(pad.scriptLight==NoScriptLight&&indicator.pixel.color==0x0e1c2a);
  }
  const auto &script=usb.actions.programs[1];
  assert(script.id<0&&script.registers[0]==1&&script.registers[1]==0x123456&&script.registers[2]==0);
  assert(pad.ext.ledMode==initial.ledMode&&pad.ext.ledR==initial.ledR&&pad.ext.ledG==initial.ledG&&
         pad.ext.ledB==initial.ledB&&pad.ext.ledLevel==initial.ledLevel);

  auto &left=usb.actions.programs[0], &right=usb.actions.programs[1];
  auto &globals=usb.actions.scriptGlobals;
  ScriptInput input;
  input.globals=&globals;input.profile=&pad.ext;
  left.start(0,271,0,{},&globals,0);
  right.start(0,271,0,{},&globals,1);
  assert(left.reg(SelectedLed,input,271)==0&&left.reg(AllLedColor,input,271)==0x1c3854);
  left.setReg(SelectedLedColor,0xdeadbeefu,input);
  assert(globals.light.color==0xadbeef);
  right.setReg(SelectedLedColor,0,input);
  left.setReg(SelectedLed,255,input);
  left.stop(&globals);
  assert(globals.light.owner==&right&&globals.light.color==0);
  right.setReg(SelectedLed,254,input);
  right.setReg(SelectedLedColor,0xabcdef,input);
  assert(right.reg(SelectedLed,input,271)==254&&globals.light.color==NoScriptLight);
  right.setReg(AllLedColor,0xabcdef,input);
  assert(right.reg(AllLedColor,input,271)==0xabcdef);
  right.stop(&globals);
  assert(globals.light.color==NoScriptLight);
  globals.light.show(&right,0xabcdef);
  usb.actions.cancelPrograms();
  assert(globals.light.color==NoScriptLight);

  globals.light.show(&right,0x010203);
  pad.ext.ledMode=0;
  usb.tick(pad,271);
  indicator.tick(pad,286);
  assert(indicator.powered&&indicator.pixel.color==0x000101);
  hidOnline=false;
  usb.tick(pad,300);
  indicator.tick(pad,308);
  hidOnline=true;
  assert(pad.scriptLight==NoScriptLight&&!indicator.powered);

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 22","FP1 XINFO 22 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_LIGHT_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_LIGHT_UPDATE");
  device.expect("FP1 XINFO 23","FP1 XINFO 23 2472");
  device.expect("FP1 XGET 0","FP1 XDATA 0 ");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;
  device.p.uploaded=HallTravelExtBytes;
  device.expect("FP1 XEND","FP1 OK");
  puts("PASS script lighting selection, RGB output, ownership, restore and wire protection");
}

void checkScriptKeyControl(){
  Pad pad;
  pad.ready=true;
  pad.key[0].armed=pad.key[1].armed=true;
  pad.ext.maps[0][0]={Sequence,0,0,0,0,70,18,0};
  pad.ext.maps[1][1]={SequenceWithParameters,5,0,0,0,70,18,1};
  const Step caller[]={
    {LoadLow,1,0},{CopyRegister,KeyboardLayer,0},{JumpRegister,0,StartKeyScript},
    {SleepMs,10,0},{JumpRegister,2,StartKeyScript},{SleepMs,20,0},{JumpRegister,2,StopKeyScript},
    {SleepMs,10,0},{JumpRegister,0,StopKeyScript},{KeyDown,6,20}
  };
  const Step background[]={
    {Increment,GlobalFirst,0},{KeyDownRegister,ParameterFirst,0},{SleepMs,100,0},{EndProgram,0,0}
  };
  for(unsigned row=0;row<sizeof caller/sizeof *caller;++row)pad.ext.step(0,row)=caller[row];
  for(unsigned row=0;row<sizeof background/sizeof *background;++row)pad.ext.step(1,row)=background[row];
  pad.ext.step(2,0)={SetButtons,1,0};
  pad.ext.step(2,1)={SleepMs,100,0};
  assert(valid(pad.ext)&&usesScriptKeyControl(pad.ext));
  assert(!validFlow({JumpRegister,3,StartKeyScript},0));
  assert(!validFlow({JumpRegister,1,uint8_t(StopKeyScript+1)},0));
  assert(!scriptAddressOp({JumpRegister,2,StopKeyScript}));

  Actions actions;
  pad.outputs=1;pad.key[0].down=true;pad.key[0].taps=1;
  assert(!actions.tick(pad,0).keys[2]);
  assert(actions.layer()==1&&actions.programs[1].arguments.value[0]==5);
  assert(actions.tick(pad,1).keys[2]==5);
  assert(actions.tick(pad,10).keys[2]==5);
  assert(actions.tick(pad,11).keys[2]==5&&actions.scriptGlobals.values[0]==1);
  assert(!pad.key[1].down&&!pad.key[1].taps);
  auto &advanced=actions.advanced[1].slots[0].program;
  advanced.start(2,12,0,{},&actions.scriptGlobals,1);
  assert(actions.tick(pad,12).buttons==1);
  const auto released=actions.tick(pad,30);
  assert(!released.buttons&&!released.keys[2]&&advanced.id<0&&actions.programs[1].id<0);
  assert(!actions.tick(pad,40).keys[2]&&!actions.runningScripts());

  // The unsaved test can keep a started peer running after the tested sequence ends.
  Output output;
  pad.ext.step(0,3)={EndProgram,0,0};
  pad.staging.extra=pad.ext;
  auto &test=pad.sequenceTest;
  test.stage=SequenceTest::Queued;
  test.key=0;test.slot=0;test.since=0;
  const auto start=SequenceTest::FocusDelay;
  assert(!output.testSequence(pad,start).keys[2]);
  assert(output.actions.programs[0].id<0&&output.actions.programs[1].id>=0);
  assert(output.testSequence(pad,start+1).keys[2]==5&&test.stage==SequenceTest::Running);
  assert(!output.testSequence(pad,start+101).keys[2]);
  output.testSequence(pad,start+102);
  assert(test.stage==SequenceTest::Finished);

  Device device;
  device.p.session(true,device.ms);
  device.expect("FP1 XINFO 28","FP1 XINFO 28 2480");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;device.p.uploaded=FineHallExtBytes;
  device.expect("FP1 XEND","FP1 ERR RANGE");
  device.p.ext=pad.ext;
  device.expect("FP1 XGET 0","FP1 ERR SCRIPT_KEY_CONTROL_UPDATE");
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_KEY_CONTROL_UPDATE");
  device.expect("FP1 XINFO 29","FP1 XINFO 29 2480");
  device.expect("FP1 XBEGIN","FP1 OK");
  device.p.staging.extra=pad.ext;device.p.uploaded=FineHallExtBytes;
  device.expect("FP1 XEND","FP1 OK");
  puts("PASS Sayo START and STOP, target layers and parameters, simultaneous release, staged test and wire gating");
}

void checkSequenceTest(){
  Device device;
  device.boot();
  device.expect("FP1 OPEN","FP1 READY 1.53.0 PCB5");
  device.expect("FP1 XINFO 23","FP1 XINFO 23 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  auto &pad=device.p;
  auto &draft=pad.staging.extra;
  pad.ready=true;pad.activeHid=HidDefault;
  pad.ext.maps[0][0]={Direct,29};
  draft.maps[1][1]={SequenceWithParameters,5,0,0,0,70,18,2};
  draft.step(2,0)={KeyDownRegister,ParameterFirst,0};
  draft.step(2,1)={SleepMs,250,0};
  draft.step(2,2)={EndProgram,0,0};
  pad.uploaded=HallTravelExtBytes-1;
  device.expect("FP1 XTEST 2 1 1","FP1 ERR RANGE");
  pad.uploaded=HallTravelExtBytes;
  device.expect("FP1 XTEST 2 1 2","FP1 ERR RANGE");
  device.expect("FP1 XTEST 0 1 1","FP1 ERR SCRIPT_TEST_EMPTY");
  device.expect("FP1 XTEST 2 1 1","FP1 OK");
  assert(pad.sequenceTest.stage==SequenceTest::Queued&&!pad.uploaded);
  device.expect("FP1 XBEGIN","FP1 ERR SCRIPT_TEST_BUSY");
  device.expect("FP1 SAVE","FP1 ERR SCRIPT_TEST_BUSY");
  assert(pad.ext.step(2,0).key==0&&device.savedExt.step(2,0).key==0&&!device.data.writes);
  const auto since=pad.sequenceTest.since;
  Output output;
  uint8_t result[5]={};unsigned changes=0;
  const auto run=[&](uint32_t begin,uint32_t end){
    for(uint32_t ms=begin;ms<=end;++ms){
      pad.outputs=1;pad.key[0].down=true;
      const auto prior=hidReportCount[1];
      output.tick(pad,ms);
      if(hidReportCount[1]!=prior&&lastHid[2]!=result[changes]){
        assert(changes+1<sizeof result);
        result[++changes]=lastHid[2];
      }
    }
  };
  run(since,since+SequenceTest::FocusDelay-1);
  assert(!changes&&pad.sequenceTest.stage==SequenceTest::Queued);
  run(since+SequenceTest::FocusDelay,since+SequenceTest::FocusDelay+15);
  assert(changes==1&&result[1]==5&&pad.sequenceTest.stage==SequenceTest::Running);
  device.expect("FP1 TESTSTOP","FP1 OK");
  hidFree=false;
  run(since+SequenceTest::FocusDelay+16,since+SequenceTest::FocusDelay+30);
  assert(changes==1&&output.count==1);
  hidFree=true;
  run(since+SequenceTest::FocusDelay+31,since+SequenceTest::FocusDelay+270);
  assert(changes==2&&!result[2]&&pad.sequenceTest.stage==SequenceTest::Stopped);

  draft.step(2,1)={SleepMs,30,0};
  pad.uploaded=HallTravelExtBytes;
  device.ms=since+SequenceTest::FocusDelay+271;
  device.expect("FP1 XTEST 2 1 1","FP1 OK");
  const auto restart=pad.sequenceTest.since;
  run(restart,restart+SequenceTest::FocusDelay+60);
  assert(changes==4&&result[3]==5&&!result[4]&&pad.sequenceTest.stage==SequenceTest::Finished);
  assert(!device.data.writes&&!pad.ext.step(2,0).key);

  draft.step(2,0)={ScriptMode,2,0};
  draft.step(2,1)={EndProgram,0,0};
  pad.uploaded=HallTravelExtBytes;
  device.expect("FP1 XTEST 2 1 1","FP1 ERR CALIBRATE");
  pad.cfg.rest[0]=pad.cfg.rest[1]=8200;pad.cfg.floor[0]=pad.cfg.floor[1]=10200;
  pad.resetKeys();
  device.ms=restart+SequenceTest::FocusDelay+61;
  pad.last=device.ms;
  device.expect("FP1 XTEST 2 1 1","FP1 OK");
  const auto momentary=pad.sequenceTest.since;
  run(momentary,momentary+SequenceTest::FocusDelay+2);
  assert(pad.sequenceTest.stage==SequenceTest::Queued);
  pad.watch(momentary+Lease,true);
  assert(!pad.editing&&pad.sequenceTest.stage==SequenceTest::Idle);
  output.tick(pad,momentary+Lease);
  assert(!output.testing&&!device.data.writes);
  device.ms=momentary+Lease+1;
  device.expect("FP1 OPEN","FP1 READY 1.53.0 PCB5");
  device.expect("FP1 XINFO 23","FP1 XINFO 23 2472");
  device.expect("FP1 XBEGIN","FP1 OK");
  draft.step(0,0)={KeyDown,4,0};
  draft.step(0,1)={SleepMs,50,0};
  pad.uploaded=HallTravelExtBytes;
  device.expect("FP1 XTEST 0 0 0","FP1 OK");
  const auto connected=pad.sequenceTest.since;
  output.tick(pad,connected);
  output.tick(pad,connected+SequenceTest::FocusDelay+1);
  assert(pad.sequenceTest.stage==SequenceTest::Running);
  pad.watch(connected+SequenceTest::FocusDelay+2,false);
  output.tick(pad,connected+SequenceTest::FocusDelay+3);
  assert(!output.testing&&!device.data.writes);
  puts("PASS unsaved sequence test, real USB reports, selected parameters, stop, timeout and disconnect");
}

// An interactive, line-oriented peripheral for the browser integration test.
int main(int argc,char** argv) {
  if (argc==1) { check(); checkExtended(); checkSequenceLabels(); checkScriptSequence(); checkScriptFlow(); checkScriptMath(); checkScriptRegisters(); checkScriptHid(); checkHidExpansion(); checkSelectableHid(); checkRadialDial(); checkKeyboardLocks(); checkOneShot(); checkWindowsWebShot(); checkAzerty(); checkRtMatch(); checkGlobalRapidTrigger(); checkHallMultiSampling(); checkSayoRtRange(); checkDks(); checkDksOutputs(); checkDeviceControls(); checkLayerSocd(); checkTimedActions(); checkOledAnimation(); checkWindowsGbk(); checkKeyPatterns(); checkTimedShortcut(); checkSayoMouseTravel(); checkExpandedMedia(); checkMediaRepeat(); checkScriptJog(); checkScriptThreads(); checkScriptMemory(); checkScriptTiming(); checkScriptAddresses(); checkSequenceTransfer(); checkReportSync(); checkScriptRom(); checkScriptKeyboard(); checkHallTravel(); checkFineHall(); checkMetricHall(); checkReleaseDelay(); checkScreenArea(); checkLocalMenu(); checkLocalHallUnits(); checkTapJournal(); checkRegisterPrint(); checkScriptLight(); checkScriptKeyControl(); checkSequenceTest(); return 0; }
  Device d; d.boot();
  Output liveOutput;
  uint8_t testTrace[32]={}, testLast=0;
  unsigned testCount=0;
  char buf[256];
  while(fgets(buf,sizeof buf,stdin)) {
    buf[strcspn(buf,"\r\n")]=0;
    unsigned locks=0,result=0,slot=0;
    if (!strcmp(buf,"BOOT")) { d.boot(); puts("boot"); }
    else if (!strcmp(buf,"SLEEP")) { d.ms+=5000; d.step(); puts("sleep"); }
    else if (sscanf(buf,"ADC %d %d %d",&d.x,&d.y,&d.kn)==3) { d.step(); puts("adc"); }
    else if(sscanf(buf,"TAPS %u %u",&locks,&result)==2){
      d.p.totalTaps[0]=d.savedTaps[0]=locks;
      d.p.totalTaps[1]=d.savedTaps[1]=result;
      puts("taps");
    }
    else if(!strcmp(buf,"COUNT FAIL")){d.countWriteFailed=true;puts("fail");}
    else if(!strcmp(buf,"COUNT OK")){d.countWriteFailed=false;puts("ok");}
    else if (sscanf(buf,"LOCKS %u %u",&locks,&result)==2&&(locks<8||locks==UnknownLocks)&&result<=LockUnconfirmed){
      d.p.hostLocks=locks;d.p.lockResult=LockResult(result);puts("locks");
    }
    else if(sscanf(buf,"RUN_HALL_SLOT %u",&slot)==1&&slot<SeqCount){
      Pad simulate;
      simulate.ext=d.savedExt;simulate.ready=true;
      simulate.cfg.rest[0]=2000;simulate.cfg.floor[0]=10000;
      simulate.cfg.rest[1]=12000;simulate.cfg.floor[1]=4000;
      simulate.raw[0]=6000;simulate.raw[1]=10000;
      simulate.key[0].armed=simulate.key[1].armed=true;
      simulate.ext.socdPair[0].mode=InheritSocd;
      simulate.ext.maps[0][0]={Sequence};simulate.ext.maps[0][0].sequence=slot;
      simulate.key[0].taps=1;
      Actions actions;
      printKeyChanges([&](uint32_t ms){
        simulate.key[0].down=ms<20;
        simulate.outputs=ms<20?1:0;
        return actions.tick(simulate,ms);
      });
    }
    else if(sscanf(buf,"RUN_LAYER_SLOT %u",&slot)==1&&slot<SeqCount){
      Pad simulate;
      simulate.ext=d.savedExt;simulate.ready=true;
      simulate.ext.socdPair[0].mode=simulate.ext.socdPair[1].mode=InheritSocd;
      simulate.ext.maps[0][0]={Sequence};simulate.ext.maps[0][0].sequence=slot;
      simulate.ext.maps[0][1]={Direct,4};simulate.ext.maps[1][1]={Direct,5};
      Actions actions;
      const auto scan=[&](uint32_t ms,unsigned held,unsigned taps){
        simulate.outputs=held;simulate.key[0].down=held&1;simulate.key[1].down=held&2;
        simulate.key[0].taps=1;simulate.key[1].taps=taps;
        return actions.tick(simulate,ms);
      };
      scan(0,1,0);
      const auto temporary=actions.layer();
      const auto alternate=scan(1,3,1).keys[2];
      scan(2,0,1);
      const auto restored=actions.layer();
      const auto normal=scan(3,2,2).keys[2];
      printf("layers %u %u %u %u\n",temporary,unsigned(alternate),restored,unsigned(normal));
    }
    else if((sscanf(buf,"RUN_USB_SLOT %u",&slot)==1||sscanf(buf,"RUN_USB_LOCKS %u",&slot)==1)&&slot<SeqCount){
      Pad simulate;
      simulate.ext=d.savedExt;simulate.ready=true;simulate.activeHid=HidOptional;
      Output output;
      output.online=true;output.mute=false;
      output.actions.programs[0].start(slot,0);
      HidState report;
      const bool ready=hidFree;
      const bool feedback=!strncmp(buf,"RUN_USB_LOCKS ",14);
      const uint8_t former=reportedLocks;
      if(feedback)reportedLocks=0;
      printKeyChanges([&](uint32_t ms){
        hidFree=ms%4==0;
        const auto sent=hidReportCount[1];
        output.tick(simulate,ms);
        if(hidReportCount[1]!=sent){
          memcpy(report.keys,lastHid,sizeof(report.keys));
          if(feedback){
            switch(lastHid[2]){
              case 83:reportedLocks^=NumLockBit;break;
              case 57:reportedLocks^=CapsLockBit;break;
              case 71:reportedLocks^=ScrollLockBit;break;
            }
          }
        }
        return report;
      });
      hidFree=ready;
      reportedLocks=former;
    }
    else if(sscanf(buf,"RUN_LED_SLOT %u",&slot)==1&&slot<SeqCount){
      Pad simulate;
      simulate.ext=d.savedExt;simulate.ready=true;
      Output output;
      output.online=true;output.mute=false;
      output.actions.programs[1].start(slot,0,0,{},&output.actions.scriptGlobals,1);
      uint32_t last=NoScriptLight;
      printf("lights");
      for(uint32_t ms=0;ms<600;++ms){
        output.tick(simulate,ms);
        if(simulate.scriptLight==last)continue;
        last=simulate.scriptLight;
        printf(" %08lx",(unsigned long)last);
      }
      puts("");
    }
    else if(sscanf(buf,"RUN_SLOT %u",&slot)==1&&slot<SeqCount){
      SequencePlayer player;
      player.start(slot,0);
      ScriptGlobals globals;
      printKeyChanges([&](uint32_t ms){
        HidState report;
        player.read(d.savedExt,report,ms,false,true,{0,false,UnknownLocks,&globals});
        return report;
      });
    }
    else if(sscanf(buf,"RUN_KEY %u",&slot)==1&&slot<2){
      Pad simulate;
      simulate.ext=d.savedExt;
      simulate.ready=true;
      Actions actions;
      actions.reset(simulate.ext.layerBoot);
      printKeyChanges([&](uint32_t ms){
        simulate.key[slot].down=ms<20;
        simulate.outputs=ms<20?1u<<slot:0;
        return actions.tick(simulate,ms);
      });
    }
    else if(sscanf(buf,"RUN_HID %u",&slot)==1&&slot<SeqCount){
      SequencePlayer player;
      player.start(slot,0);
      HidState report;
      player.read(d.savedExt,report,0,false);
      printf("hid %d %d %d %u %u %d %d %u\n",report.motion[MouseX],report.motion[MouseY],report.motion[MouseWheel],
             unsigned(report.absoluteX),unsigned(report.absoluteY),int(report.axes[3]),report.radialSteps,
             unsigned(report.gamepad[GamepadButtonBytes-1]));
    }
    else if(!strcmp(buf,"TEST_REPORTS")){
      printf("reports");
      for(unsigned i=0;i<testCount;++i)printf(" %u",unsigned(testTrace[i]));
      puts("");
    }
    else {
      const char *reply=d.run(buf);
      fputs(reply,stdout);
      if(!strncmp(buf,"FP1 XTEST ",10)&&!strcmp(reply,"FP1 OK\n"))testCount=testLast=0;
      if(d.p.sequenceTest.active()||liveOutput.testing){
        for(unsigned i=0;i<40;++i){
          d.step();
          const auto prior=hidReportCount[1];
          liveOutput.tick(d.p,d.ms);
          if(hidReportCount[1]!=prior&&lastHid[2]!=testLast){
            testLast=lastHid[2];
            if(testCount<sizeof testTrace)testTrace[testCount++]=testLast;
          }
        }
      }
    }
    fflush(stdout);
  }
}
