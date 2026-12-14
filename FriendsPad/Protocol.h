#pragma once
#include "PadCore.h"
#include <stdio.h>

namespace fp {
constexpr size_t Packet=160;
struct Line {
  char data[Packet]={};
  size_t used=0;
  bool discard=false;
  bool feed(int c) {
    if (c=='\r') return false;
    if (c=='\n') {
      data[discard?0:used]=0;
      bool ok=!discard && used>0;
      used=0;
      discard=false;
      return ok;
    }
    if (c<32 || c>126 || used>=sizeof(data)-1) discard=true;
    else if (!discard) data[used++]=char(c);
    return false;
  }
};
inline bool parseSettings(const char* s,Settings &cfg) {
  Settings t=cfg;
  for (unsigned i=0;i<Fields;++i) {
    unsigned val=0;
    if (*s<'0' || *s>'9') return false;
    do {
      val=val*10+unsigned(*s++-'0');
      if (val>255) return false;
    } while (*s>='0' && *s<='9');
    t.v[i]=val;
    if (i<Fields-1 && *s++!=' ') return false;
  }
  if (*s || !t.controlsOK()) return false;
  cfg=t;
  return true;
}
inline void describe(char *out,const Settings &s) {
  size_t n=snprintf(out,Packet,"FP1 CFG");
  for (auto field:s.v) n+=snprintf(out+n,Packet-n," %u",unsigned(field));
  snprintf(out+n,Packet-n," %u %u %u %u\n",unsigned(s.rest[0]),unsigned(s.rest[1]),
           unsigned(s.floor[0]),unsigned(s.floor[1]));
}
constexpr char HexChars[]="0123456789abcdef";
constexpr char LabelAlphabet[]="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
constexpr size_t LabelEncodedBytes=SequenceLabels::Bytes/3*4;
static_assert(SequenceLabels::Bytes%3==0&&LabelEncodedBytes+sizeof("FP1 SAVE NAMES ")<=Packet&&
              LabelEncodedBytes+sizeof("FP1 NAMES \n")<=Packet,"Sequence names exceed a serial packet");
inline bool readSequenceLabels(const char *encoded,SequenceLabels &labels){
  if(strlen(encoded)!=LabelEncodedBytes)return false;
  for(unsigned offset=0;offset<SequenceLabels::Bytes;offset+=3){
    uint32_t value=0;
    for(unsigned digit=0;digit<4;++digit){
      const char *symbol=strchr(LabelAlphabet,*encoded++);
      if(!symbol)return false;
      value=(value<<6)|unsigned(symbol-LabelAlphabet);
    }
    labels.data[offset]=uint8_t(value>>16);
    labels.data[offset+1]=uint8_t(value>>8);
    labels.data[offset+2]=uint8_t(value);
  }
  return labels.valid();
}
inline void describeSequenceLabels(char *out,const SequenceLabels &labels){
  strcpy(out,"FP1 NAMES ");
  auto *cursor=out+10;
  for(unsigned offset=0;offset<SequenceLabels::Bytes;offset+=3){
    const uint32_t value=(uint32_t(labels.data[offset])<<16)|(uint32_t(labels.data[offset+1])<<8)|labels.data[offset+2];
    for(int bit=18;bit>=0;bit-=6)*cursor++=LabelAlphabet[(value>>bit)&63];
  }
  *cursor++='\n';
  *cursor=0;
}
inline int hexNibble(char c){
  if(c>='0'&&c<='9')return c-'0';
  if(c>='a'&&c<='f')return c-'a'+10;
  return -1;
}
inline bool readNumber(const char *&s,unsigned &n){
  n=0;
  if(*s<'0'||*s>'9')return false;
  do{
    n=10*n+unsigned(*s++-'0');
    if(n>sizeof(Extended))return false;
  }while(*s>='0'&&*s<='9');
  return true;
}
inline unsigned extensionBytes(unsigned version){
  return version==1?LegacyExtBytes:version<6?ScriptExtBytes:version==6?MatchExtBytes:
         version==7?KeyboardDksExtBytes:version<10?DeviceControlExtBytes:version==10?LayerSocdExtBytes:
         version<21?TimedExtBytes:version<28?HallTravelExtBytes:version<33?FineHallExtBytes:
         version<34?MetricHallExtBytes:version<35?ReleaseDelayExtBytes:sizeof(Extended);
}
inline const char *extension(Pad &p,const char *op,char *out,uint32_t now=0){
  if(!strcmp(op,"XINFO")||!strncmp(op,"XINFO ",6)){
    unsigned version=1;
    if(op[5]){
      const char *text=op+6;
      if(*text=='0'||!readNumber(text,version)||*text||version<2||version>39)return "COMMAND";
    }
    p.extensionWireVersion=version;
    p.uploaded=0;
    snprintf(out,Packet,"FP1 XINFO %u %u\n",unsigned(p.extensionWireVersion),extensionBytes(p.extensionWireVersion));
    return nullptr;
  }
  const bool full=p.extensionWireVersion>=2, math=p.extensionWireVersion>=3, registers=p.extensionWireVersion>=4;
  const bool scriptHid=p.extensionWireVersion>=5, rtMatch=p.extensionWireVersion>=6, dynamic=p.extensionWireVersion>=7;
  const bool dksOutputs=p.extensionWireVersion>=8;
  const bool deviceControls=p.extensionWireVersion>=9;
  const bool layerSocd=p.extensionWireVersion>=10;
  const bool timed=p.extensionWireVersion>=11;
  const bool animated=p.extensionWireVersion>=12;
  const bool patterns=p.extensionWireVersion>=13;
  const bool scriptMemory=p.extensionWireVersion>=14;
  const bool scriptTiming=p.extensionWireVersion>=15;
  const bool scriptAddresses=p.extensionWireVersion>=16;
  const bool sequenceTransfer=p.extensionWireVersion>=17;
  const bool reportSync=p.extensionWireVersion>=18;
  const bool scriptRom=p.extensionWireVersion>=19;
  const bool scriptKeyboard=p.extensionWireVersion>=20;
  const bool hallTravel=p.extensionWireVersion>=21;
  const bool registerPrint=p.extensionWireVersion>=22;
  const bool scriptLight=p.extensionWireVersion>=23;
  const bool timedShortcuts=p.extensionWireVersion>=24;
  const bool textLayout=p.extensionWireVersion>=25;
  const bool scriptThreads=p.extensionWireVersion>=26;
  const bool gbkText=p.extensionWireVersion>=27;
  const bool fineHall=p.extensionWireVersion>=28;
  const bool keyScripts=p.extensionWireVersion>=29;
  const bool globalRt=p.extensionWireVersion>=30;
  const bool hallSampling=p.extensionWireVersion>=31;
  const bool rangedRt=p.extensionWireVersion>=32;
  const bool metricHall=p.extensionWireVersion>=33;
  const bool releaseDelay=p.extensionWireVersion>=34;
  const bool screenArea=p.extensionWireVersion>=35;
  const bool mediaRepeat=p.extensionWireVersion>=36;
  const bool scriptJog=p.extensionWireVersion>=37;
  const bool expandedMedia=p.extensionWireVersion>=38;
  const bool sayoMouseTravel=p.extensionWireVersion>=39;
  const unsigned capacity=extensionBytes(p.extensionWireVersion);
  auto &upload=p.staging.extra;
  if(!strcmp(op,"XBEGIN")){
    if(!sayoMouseTravel&&usesSayoMouseTravel(p.ext))return "SAYO_MOUSE_TRAVEL_UPDATE";
    if(!expandedMedia&&usesExpandedMedia(p.ext))return "MEDIA_COMMAND_UPDATE";
    if(!scriptJog&&usesScriptJog(p.ext))return "SCRIPT_JOG_UPDATE";
    if(!mediaRepeat&&usesMediaRepeat(p.ext))return "MEDIA_REPEAT_UPDATE";
    if(!screenArea&&usesScreenArea(p.ext))return "SCREEN_AREA_UPDATE";
    if(!releaseDelay&&p.ext.releaseDelayMs)return "RELEASE_DELAY_UPDATE";
    if(!metricHall&&usesMetricHall(p.ext))return "METRIC_HALL_UPDATE";
    if(!rangedRt&&usesExtendedRtRange(p.ext))return "RANGED_RT_UPDATE";
    if(!hallSampling&&usesHallSampling(p.ext))return "HALL_SAMPLING_UPDATE";
    if(!globalRt&&usesGlobalRt(p.ext))return "GLOBAL_RT_UPDATE";
    if(!keyScripts&&usesScriptKeyControl(p.ext))return "SCRIPT_KEY_CONTROL_UPDATE";
    if(!fineHall&&usesFineHall(p.ext))return "FINE_HALL_UPDATE";
    if(!gbkText&&usesWindowsGbk(p.ext))return "WINDOWS_GBK_UPDATE";
    if(!scriptThreads&&usesScriptThreads(p.ext))return "SCRIPT_THREAD_UPDATE";
    if(!textLayout&&(p.ext.usbOptions&AzertyText))return "TEXT_LAYOUT_UPDATE";
    if(!timedShortcuts&&usesTimedShortcuts(p.ext))return "TIMED_SHORTCUT_UPDATE";
    if(!scriptLight&&usesScriptLightProfile(p.ext))return "SCRIPT_LIGHT_UPDATE";
    if(!registerPrint&&usesRegisterPrintProfile(p.ext))return "SCRIPT_PRINT_UPDATE";
    if(!hallTravel&&usesHallTravelProfile(p.ext))return "HALL_TRAVEL_UPDATE";
    if(!scriptKeyboard&&requiresScriptKeyboardProfile(p.ext))return "SCRIPT_KEYBOARD_UPDATE";
    if(!scriptRom&&requiresScriptRomProfile(p.ext))return "SCRIPT_ROM_UPDATE";
    if(!reportSync&&requiresReportSyncProfile(p.ext))return "SCRIPT_REPORT_UPDATE";
    if(!sequenceTransfer&&requiresSequenceTransferProfile(p.ext))return "SCRIPT_TRANSFER_UPDATE";
    if(!scriptAddresses&&requiresScriptAddressProfile(p.ext))return "SCRIPT_ADDRESS_UPDATE";
    if(!scriptTiming&&requiresScriptTimingProfile(p.ext))return "SCRIPT_TIMING_UPDATE";
    if(!scriptMemory&&requiresScriptMemoryProfile(p.ext))return "SCRIPT_MEMORY_UPDATE";
    if(!patterns&&usesKeyPatternProfile(p.ext))return "KEY_PATTERN_UPDATE";
    if(!animated&&p.ext.display==AnimatedGraphic)return "OLED_ANIMATION_UPDATE";
    if(!timed&&usesTimedModes(p.ext))return "TIMED_ACTIONS_UPDATE";
    if(!layerSocd&&usesLayerSocd(p.ext))return "LAYER_SOCD_UPDATE";
    if(!deviceControls&&usesDeviceControls(p.ext))return "DEVICE_CONTROL_UPDATE";
    if(!full&&requiresFlowProfile(p.ext))return "FLOW_UPDATE";
    if(!math&&requiresMathProfile(p.ext))return "SCRIPT_MATH_UPDATE";
    if(!registers&&requiresRegisterProfile(p.ext))return "SCRIPT_REGISTER_UPDATE";
    if(!scriptHid&&requiresScriptHidProfile(p.ext))return "SCRIPT_HID_UPDATE";
    if(!rtMatch&&usesRtMatch(p.ext))return "RT_MATCH_UPDATE";
    if(!dynamic&&usesDynamicProfile(p.ext))return "DKS_UPDATE";
    if(!dksOutputs&&usesDksOutputs(p.ext))return "DKS_OUTPUT_UPDATE";
    upload=Extended{};
    p.uploaded=0;
    strcpy(out,"FP1 OK\n");
    return nullptr;
  }
  const bool test=!strncmp(op,"XTEST ",6);
  if(test||!strcmp(op,"XEND")){
    if(p.uploaded!=capacity||!valid(upload)||(!full&&requiresFlowProfile(upload))||
       (!math&&requiresMathProfile(upload))||(!registers&&requiresRegisterProfile(upload))||
       (!scriptHid&&requiresScriptHidProfile(upload))||(!rtMatch&&(usesRtMatch(p.ext)||usesRtMatch(upload)))||
       (!dynamic&&(usesDynamicProfile(p.ext)||usesDynamicProfile(upload)))||
       (!dksOutputs&&(usesDksOutputs(p.ext)||usesDksOutputs(upload)))||
       (!deviceControls&&(usesDeviceControls(p.ext)||usesDeviceControls(upload)))||
       (!layerSocd&&(usesLayerSocd(p.ext)||usesLayerSocd(upload)))||
       (!timed&&(usesTimedModes(p.ext)||usesTimedModes(upload)))||
       (!animated&&(p.ext.display==AnimatedGraphic||upload.display==AnimatedGraphic))||
       (!patterns&&(usesKeyPatternProfile(p.ext)||usesKeyPatternProfile(upload)))||
       (!timedShortcuts&&(usesTimedShortcuts(p.ext)||usesTimedShortcuts(upload)))||
       (!textLayout&&((p.ext.usbOptions|upload.usbOptions)&AzertyText))||
       (!scriptThreads&&(usesScriptThreads(p.ext)||usesScriptThreads(upload)))||
       (!gbkText&&(usesWindowsGbk(p.ext)||usesWindowsGbk(upload)))||
       (!fineHall&&(usesFineHall(p.ext)||usesFineHall(upload)))||
       (!metricHall&&(usesMetricHall(p.ext)||usesMetricHall(upload)))||
       (!releaseDelay&&(p.ext.releaseDelayMs||upload.releaseDelayMs))||
       (!screenArea&&(usesScreenArea(p.ext)||usesScreenArea(upload)))||
       (!mediaRepeat&&(usesMediaRepeat(p.ext)||usesMediaRepeat(upload)))||
       (!scriptJog&&(usesScriptJog(p.ext)||usesScriptJog(upload)))||
       (!expandedMedia&&(usesExpandedMedia(p.ext)||usesExpandedMedia(upload)))||
       (!sayoMouseTravel&&(usesSayoMouseTravel(p.ext)||usesSayoMouseTravel(upload)))||
       (!keyScripts&&(usesScriptKeyControl(p.ext)||usesScriptKeyControl(upload)))||
       (!globalRt&&(usesGlobalRt(p.ext)||usesGlobalRt(upload)))||
       (!hallSampling&&(usesHallSampling(p.ext)||usesHallSampling(upload)))||
       (!rangedRt&&(usesExtendedRtRange(p.ext)||usesExtendedRtRange(upload)))||
       (!scriptMemory&&(requiresScriptMemoryProfile(p.ext)||requiresScriptMemoryProfile(upload)))||
       (!registerPrint&&(usesRegisterPrintProfile(p.ext)||usesRegisterPrintProfile(upload)))||
       (!scriptLight&&(usesScriptLightProfile(p.ext)||usesScriptLightProfile(upload)))||
       (!hallTravel&&(usesHallTravelProfile(p.ext)||usesHallTravelProfile(upload)))||
       (!scriptKeyboard&&(requiresScriptKeyboardProfile(p.ext)||requiresScriptKeyboardProfile(upload)))||
       (!scriptRom&&(requiresScriptRomProfile(p.ext)||requiresScriptRomProfile(upload)))||
       (!reportSync&&(requiresReportSyncProfile(p.ext)||requiresReportSyncProfile(upload)))||
       (!sequenceTransfer&&(requiresSequenceTransferProfile(p.ext)||requiresSequenceTransferProfile(upload)))||
       (!scriptAddresses&&(requiresScriptAddressProfile(p.ext)||requiresScriptAddressProfile(upload)))||
       (!scriptTiming&&(requiresScriptTimingProfile(p.ext)||requiresScriptTimingProfile(upload))))return "RANGE";
    if(test){
      const char *s=op+6;
      unsigned slot,key,layer;
      if(!scriptLight||!readNumber(s,slot)||*s++!=' '||!readNumber(s,key)||*s++!=' '||
         !readNumber(s,layer)||*s||slot>=SeqCount||key>=2||layer>=2)return "RANGE";
      const auto &first=upload.step(slot,0);
      if((!first.key&&!first.ticks)||first.key==EndProgram||romStep(first.key))return "SCRIPT_TEST_EMPTY";
      if(first.key==ScriptMode&&first.mods==2&&!p.ready)return "CALIBRATE";
      p.sequenceTest={now,uint8_t(slot),uint8_t(key),uint8_t(layer),SequenceTest::Queued};
    }else{
      p.ext=upload;
      ++p.oledRevision;
    }
    p.uploaded=0;p.resetKeys();
    strcpy(out,"FP1 OK\n");
    return nullptr;
  }
  const bool get=!strncmp(op,"XGET ",5),put=!strncmp(op,"XPUT ",5);
  if(!get&&!put)return "COMMAND";
  const char *s=op+5;
  unsigned offset;
  if(!readNumber(s,offset)||offset>=capacity)return "RANGE";
  constexpr unsigned Chunk=56;
  if(get){
    if(!sayoMouseTravel&&usesSayoMouseTravel(p.ext))return "SAYO_MOUSE_TRAVEL_UPDATE";
    if(!expandedMedia&&usesExpandedMedia(p.ext))return "MEDIA_COMMAND_UPDATE";
    if(!scriptJog&&usesScriptJog(p.ext))return "SCRIPT_JOG_UPDATE";
    if(!mediaRepeat&&usesMediaRepeat(p.ext))return "MEDIA_REPEAT_UPDATE";
    if(!screenArea&&usesScreenArea(p.ext))return "SCREEN_AREA_UPDATE";
    if(!releaseDelay&&p.ext.releaseDelayMs)return "RELEASE_DELAY_UPDATE";
    if(!metricHall&&usesMetricHall(p.ext))return "METRIC_HALL_UPDATE";
    if(!rangedRt&&usesExtendedRtRange(p.ext))return "RANGED_RT_UPDATE";
    if(!hallSampling&&usesHallSampling(p.ext))return "HALL_SAMPLING_UPDATE";
    if(!globalRt&&usesGlobalRt(p.ext))return "GLOBAL_RT_UPDATE";
    if(!keyScripts&&usesScriptKeyControl(p.ext))return "SCRIPT_KEY_CONTROL_UPDATE";
    if(*s)return "RANGE";
    if(!fineHall&&usesFineHall(p.ext))return "FINE_HALL_UPDATE";
    if(!gbkText&&usesWindowsGbk(p.ext))return "WINDOWS_GBK_UPDATE";
    if(!scriptThreads&&usesScriptThreads(p.ext))return "SCRIPT_THREAD_UPDATE";
    if(!textLayout&&(p.ext.usbOptions&AzertyText))return "TEXT_LAYOUT_UPDATE";
    if(!timedShortcuts&&usesTimedShortcuts(p.ext))return "TIMED_SHORTCUT_UPDATE";
    if(!scriptLight&&usesScriptLightProfile(p.ext))return "SCRIPT_LIGHT_UPDATE";
    if(!registerPrint&&usesRegisterPrintProfile(p.ext))return "SCRIPT_PRINT_UPDATE";
    if(!hallTravel&&usesHallTravelProfile(p.ext))return "HALL_TRAVEL_UPDATE";
    if(!scriptKeyboard&&requiresScriptKeyboardProfile(p.ext))return "SCRIPT_KEYBOARD_UPDATE";
    if(!scriptRom&&requiresScriptRomProfile(p.ext))return "SCRIPT_ROM_UPDATE";
    if(!reportSync&&requiresReportSyncProfile(p.ext))return "SCRIPT_REPORT_UPDATE";
    if(!sequenceTransfer&&requiresSequenceTransferProfile(p.ext))return "SCRIPT_TRANSFER_UPDATE";
    if(!scriptAddresses&&requiresScriptAddressProfile(p.ext))return "SCRIPT_ADDRESS_UPDATE";
    if(!scriptTiming&&requiresScriptTimingProfile(p.ext))return "SCRIPT_TIMING_UPDATE";
    if(!scriptMemory&&requiresScriptMemoryProfile(p.ext))return "SCRIPT_MEMORY_UPDATE";
    if(!patterns&&usesKeyPatternProfile(p.ext))return "KEY_PATTERN_UPDATE";
    if(!animated&&p.ext.display==AnimatedGraphic)return "OLED_ANIMATION_UPDATE";
    if(!timed&&usesTimedModes(p.ext))return "TIMED_ACTIONS_UPDATE";
    if(!layerSocd&&usesLayerSocd(p.ext))return "LAYER_SOCD_UPDATE";
    if(!deviceControls&&usesDeviceControls(p.ext))return "DEVICE_CONTROL_UPDATE";
    char *cursor=out+snprintf(out,Packet,"FP1 XDATA %u ",offset);
    const auto *bytes=reinterpret_cast<const uint8_t*>(&p.ext);
    const unsigned end=offset+Chunk<capacity?offset+Chunk:capacity;
    for(;offset<end;++offset){
      *cursor++=HexChars[bytes[offset]>>4];*cursor++=HexChars[bytes[offset]&15];
    }
    *cursor++='\n';*cursor=0;return nullptr;
  }
  if(*s++!=' '||offset!=p.uploaded)return "RANGE";
  const size_t encoded=strlen(s),count=encoded/2;
  if(!count||encoded%2||count>Chunk||offset+count>capacity)return "RANGE";
  uint8_t bytes[Chunk];
  for(unsigned i=0;i<count;++i){
    const int h=hexNibble(s[2*i]),l=hexNibble(s[2*i+1]);
    if(h<0||l<0)return "RANGE";
    bytes[i]=uint8_t(h*16+l);
  }
  memcpy(reinterpret_cast<uint8_t*>(&upload)+offset,bytes,count);
  p.uploaded+=count;
  strcpy(out,"FP1 OK\n");return nullptr;
}
inline const char *oneShotCommand(Pad &p,const char *op,uint32_t ms){
  auto &shot=p.oneShot;
  if(!strcmp(op,"VCLEAR")){shot.clear();return nullptr;}
  if(!p.ready||p.hasRest)return "CALIBRATE";
  const bool web=!strncmp(op,"VWEB ",5);
  if(web||!strncmp(op,"VBEGIN ",7)){
    const char *s=op+(web?5:7);
    unsigned key=0,count=0,seconds=0;
    if(!readNumber(s,key)||*s++!=' '||!readNumber(s,count)||*s++!=' '||!readNumber(s,seconds)){
      shot.clear();return "RANGE";
    }
    const bool french=!strcmp(s," 1");
    if((*s&&!french)||!shot.begin(key,count,seconds,ms,french,web)){
      shot.clear();return "RANGE";
    }
    return nullptr;
  }
  if(!strcmp(op,"VEND"))return shot.end(ms)?nullptr:"RANGE";
  if(strncmp(op,"VPUT ",5))return "COMMAND";
  const char *s=op+5;
  unsigned address;
  if(shot.stage!=OneShot::Input||shot.expired(ms)||!readNumber(s,address)||*s++!=' '||
     address!=shot.bytes){shot.clear();return "RANGE";}
  size_t n=strlen(s);
  if(!n||n%(shot.windows?2:4)||address+n/2>shot.planned){shot.clear();return "RANGE";}
  if(shot.windows){
    for(size_t i=0;i<n;i+=2){
      const int hi=hexNibble(s[i]),lo=hexNibble(s[i+1]);
      uint8_t usage,mods;
      if(hi<0||lo<0||!OneShot::webStroke(16*hi+lo,shot.azerty,usage,mods)){shot.clear();return "RANGE";}
      shot.strokes[shot.bytes++]=16*hi+lo;
    }
    return nullptr;
  }
  for(size_t i=0;i<n;i+=4){
    const int a=hexNibble(s[i]),b=hexNibble(s[i+1]),c=hexNibble(s[i+2]),d=hexNibble(s[i+3]);
    const int usage=a<0||b<0?-1:16*a+b, modifiers=c<0||d<0?-1:16*c+d;
    if(!shot.accepts(usage,modifiers)){
      shot.clear();return "RANGE";
    }
    shot.strokes[shot.bytes++]=uint8_t(usage);
    shot.strokes[shot.bytes++]=uint8_t(modifiers);
  }
  return nullptr;
}
// One command in flight. Capture is the only blocking measurement and only runs in setup mode.
template<class IO> void command(Pad& p, IO& io, const char* line, char* out, uint32_t now) {
  *out=0;
  if (strncmp(line,"FP1 ",4)) return;
  const char* op=line+4;
  if (!strcmp(op,"OPEN")) {
    p.session(true,now);
    strcpy(out,"FP1 READY " FP_FIRMWARE_VERSION " PCB5\n");
    return;
  }
  if (!p.editing) { strcpy(out,"FP1 ERR EXPIRED\n"); return; }
  p.last=now;
  const bool testLive=!strcmp(op,"LIVE TEST");
  const bool hallLive=!strcmp(op,"LIVE HALL");
  const bool lockLive=!strcmp(op,"LIVE LOCKS");
  const bool live=testLive||hallLive||lockLive||!strcmp(op,"LIVE");
  if (!strcmp(op,"TESTSTOP")) {
    if(p.sequenceTest.active())p.sequenceTest.stage=SequenceTest::Stopped;
    strcpy(out,"FP1 OK\n");
    return;
  }
  if (p.sequenceTest.active()&&!live&&strcmp(op,"PLAY")){
    strcpy(out,"FP1 ERR SCRIPT_TEST_BUSY\n");
    return;
  }
  if(*op=='V'){
    if(const char *err=oneShotCommand(p,op,now))snprintf(out,Packet,"FP1 ERR %s\n",err);
    else strcpy(out,"FP1 OK\n");
    return;
  }
  if(*op=='X'){
    if(const char *err=extension(p,op,out,now))snprintf(out,Packet,"FP1 ERR %s\n",err);
    return;
  }
  if (!strcmp(op,"HIDINFO")) {
    snprintf(out,Packet,"FP1 HIDINFO %u %d\n",unsigned(p.activeHid),int(p.activeUsbDelay));
    return;
  }
  const bool clearCounts=!strcmp(op,"COUNTS RESET");
  if(clearCounts||!strcmp(op,"COUNTS")){
    if(clearCounts&&!io.resetTapCounts(p,now))strcpy(out,"FP1 ERR COUNTER_WRITE\n");
    else snprintf(out,Packet,"FP1 COUNTS %lu %lu\n",static_cast<unsigned long>(p.totalTaps[0]),
                                                     static_cast<unsigned long>(p.totalTaps[1]));
    return;
  }
  if (live) {
    const int used=snprintf(out,Packet,"FP1 DATA %d %d %d %d %d %d %d %lu %lu %d %d",
                            p.raw[0],p.raw[1],p.knob,p.key[0].at,p.key[1].at,
                            int(p.key[0].down),int(p.key[1].down),(unsigned long)p.key[0].taps,
                            (unsigned long)p.key[1].taps,int(io.oled()),int(p.ready));
    if (hallLive||testLive){
      const int hall=snprintf(out+used,Packet-used," %u %u %lu %lu",unsigned(p.hostLocks),
         unsigned(p.lockResult),static_cast<unsigned long>(p.hallDepthUm(0)),static_cast<unsigned long>(p.hallDepthUm(1)));
      if(testLive)snprintf(out+used+hall,Packet-used-hall," %u\n",unsigned(p.sequenceTest.stage));
      else strcpy(out+used+hall,"\n");
    }
    else if (lockLive)snprintf(out+used,Packet-used," %u %u\n",unsigned(p.hostLocks),unsigned(p.lockResult));
    else {out[used]='\n';out[used+1]=0;}
    return;
  }
  if (!strcmp(op,"GET")) { describe(out,p.cfg); return; }
  if (!strcmp(op,"NAMES")) {
    LabelRecord titles;
    if(io.readLabels(titles))describeSequenceLabels(out,titles.labels);
    else strcpy(out,"FP1 ERR FLASH\n");
    return;
  }
  const bool updateLabels=!strncmp(op,"SAVE NAMES ",11);
  if (!strncmp(op,"SET ",4)) {
    if (!parseSettings(op+4,p.cfg)) { strcpy(out,"FP1 ERR RANGE\n"); return; }
    p.resetKeys();
  } else if (!strcmp(op,"REST") || !strcmp(op,"REST L") || !strcmp(op,"REST R") ||
             !strcmp(op,"ZERO") || !strcmp(op,"DOWN")) {
    Capture c;
    io.capture(c);
    const unsigned mask=!strcmp(op,"REST L")?1:!strcmp(op,"REST R")?2:3;
    const char *err=*op=='Z'?p.zero(c,3):p.calibrate(*op=='R',c,mask);
    if (err) { snprintf(out,Packet,"FP1 ERR %s\n",err); return; }
    if (*op!='R') { describe(out,p.cfg); return; }
  } else if (!strcmp(op,"SAVE")||updateLabels) {
    if (!p.ready || p.hasRest) { strcpy(out,"FP1 ERR CALIBRATE\n"); return; }
    p.uploaded=0;
    if (updateLabels||memcmp(&p.saved,&p.cfg,sizeof p.cfg)||memcmp(&p.savedExt,&p.ext,sizeof p.ext)) {
      LabelRecord titles;
      if(updateLabels&&!readSequenceLabels(op+11,titles.labels)){strcpy(out,"FP1 ERR RANGE\n");return;}
      if((!updateLabels&&!io.readLabels(titles))||!io.commit(p.cfg,p.ext,titles)){
        strcpy(out,"FP1 ERR FLASH\n");return;
      }
      p.saved=p.cfg;
      p.savedExt=p.ext;
    }
    describe(out,p.saved);
    return;
  } else if (!strcmp(op,"CANCEL")) {
    p.hasRest=false;
  } else if (!strcmp(op,"UNDO")) {
    p.session(true,now);
    describe(out,p.cfg);
    return;
  } else if (!strcmp(op,"PLAY")) {
    p.oneShot.arm(now);
    p.session(false,now,true);
  } else { strcpy(out,"FP1 ERR COMMAND\n"); return; }
  strcpy(out,"FP1 OK\n");
}
} // namespace fp
