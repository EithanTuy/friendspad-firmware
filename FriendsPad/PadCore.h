#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include "Advanced.h"
#include "OneShot.h"

#define FP_FIRMWARE_VERSION "1.53.0"

namespace fp {
constexpr uint16_t Full = 16383;    // ADC14
constexpr int Top = 30;             // 3% neutral band, per thousand
constexpr int MinSpan = 200;
constexpr uint32_t Lease = 3500;
constexpr unsigned Fields = 12;
inline int limit(int x, int lo, int hi) { return x < lo ? lo : x > hi ? hi : x; }
inline int distance(int x, int y) { return x < y ? y-x : x-y; }
inline bool allowed(int id) {
  return permittedKey(id);
}
struct Settings {
  // L and R each have usage ID, actuation %, re-press %, release % (zero pair = fixed).
  uint16_t v[Fields] = {29,25,8,8, 27,25,8,8, 0,70,0,0}; // Z X, flip, contrast, reverse, edition
  uint16_t rest[2] = {};
  uint16_t floor[2] = {};
  bool controlsOK() const {
    for (unsigned k=0;k<8;k+=4) {
      if (!allowed(v[k]) || v[k+1]<5 || v[k+1]>95) return false;
      if (v[k+2] || v[k+3]) {
        if (v[k+2]<2 || v[k+2]>50 || v[k+3]<2 || v[k+3]>50) return false;
      }
    }
    return v[0]!=v[4] && v[8]<=1 && v[9]<=100 && v[10]<=1 && v[11]<=2;
  }
  bool calibrated() const {
    for (int i=0;i<2;++i) {
      if (rest[i]<32 || floor[i]<32 || rest[i]>Full-32 || floor[i]>Full-32 ||
          distance(rest[i],floor[i])<MinSpan) return false;
    }
    return true;
  }
  int travel(int i, int raw,int resolution=1000) const {
    int span=int(floor[i])-rest[i];
    return span ? limit((raw-int(rest[i]))*resolution/span,0,resolution) : 0;
  }
};

struct Key {
  bool armed:1,active:1,down:1,bottomed:1,holdingRebound:1,cooling:1,pendingFixed:1;
  uint16_t metricAt=0, at=0, extreme=0;
  // The rebound and post-release timers run on opposite sides of the key state.
  uint32_t edgeAt=0;
  uint32_t taps=0;
  constexpr Key():armed(false),active(false),down(false),bottomed(false),holdingRebound(false),
                  cooling(false),pendingFixed(false) {}
  void reset() {
    armed=active=down=bottomed=holdingRebound=cooling=pendingFixed=false;
    metricAt=at=extreme=0;
  }
  void releaseKey(int position,uint32_t now,unsigned delay){
    if(down&&delay){cooling=true;edgeAt=now;}
    down=bottomed=holdingRebound=pendingFixed=false;
    extreme=position;
  }
  void clearRapidTrigger(int position,uint32_t now,unsigned delay) {
    releaseKey(position,now,delay);
    active=false;
  }
  void tickRange(int previous,int position,int act,int start,int end,int reset,int press,int release,
                 uint32_t now,unsigned delay) {
    const int top=limit(reset,start,end);
    const int depth=limit(position,top,end);
    const int anchor=limit(extreme,top,end);
    if(down){
      extreme=depth>anchor?depth:anchor;
      if(extreme-depth>=release)releaseKey(depth,now,delay);
    }else{
      extreme=depth<anchor?depth:anchor;
      const bool fixedActuation=act<start||act>end||start==end;
      const int threshold=act>reset?act:reset+1;
      const bool crossed=fixedActuation&&position>=threshold&&(previous<threshold||pendingFixed);
      pendingFixed=cooling&&crossed;
      if(!cooling&&(crossed||depth-extreme>=press)){
        down=active=true;
        extreme=depth;
        ++taps;
      }
    }
  }
  void tick(const uint16_t *k, int p,const Analog &tuning=Analog{},unsigned matchUs=0,uint32_t now=0,bool atFloor=false,
            FineHall fine={},const MetricHall &metric=MetricHall{},int span=1000,int depthUm=0,unsigned delayUs=0) {
    if(cooling&&now-edgeAt>=delayUs)cooling=false;
    const bool precise=metric.enabled();
    const int previous=precise?metricAt:at;
    at=p;
    if(precise)p=metricAt=depthUm;
    const int rest=precise?int(metric[HallRest]):limit(fine.resolve(HallRest,tuning.rest),0,120);
    if (p<=rest) {
      armed=true;
      clearRapidTrigger(p,now,delayUs);
      return;
    }
    if (!armed) return;  // wait for neutral after plugging in or leaving setup
    const int act=precise?int(metric[HallActuation]):limit(fine.resolve(HallActuation,k[1]),50,950);
    const int fixed=precise?(metric[HallRelease]==MetricHall::AutomaticRelease?act-(4*span+50)/100:int(metric[HallRelease])):
      tuning.fixedRelease?limit(fine.resolve(HallRelease,tuning.fixedRelease),0,act-(fine.enabled()?1:10)):act-40;
    const bool rt=precise?metric[HallPressDelta]!=0:k[2]!=0;
    const bool global=rt&&tuning.globalRt();
    const bool ranged=rt&&tuning.rangedRt();
    if((global||ranged)&&p<=fixed){
      clearRapidTrigger(p,now,delayUs);
      return;
    }
    const int start=limit(precise?int(metric[HallStart]):fine.resolve(HallStart,tuning.rangeStart()),ranged?0:rest,span);
    const int end=limit(precise?int(metric[HallEnd]):fine.resolve(HallEnd,tuning.rtEnd),start,span);
    const int press=precise?int(metric[HallPressDelta]):limit(fine.resolve(HallPressDelta,k[2]),20,500);
    if(ranged){
      const int release=limit(precise?int(metric[HallReleaseDelta]):fine.resolve(HallReleaseDelta,k[3]),press,precise?span:500);
      tickRange(previous,p,act,start,end,fixed>rest?fixed:rest,press,release,now,delayUs);
      return;
    }
    const bool inWindow=global||(p>=start&&p<=end);
    const bool match=matchUs&&rt&&(global||(start==rest&&end==span));
    if (!down) {
      if (p<extreme) extreme=p;
      if (!cooling&&((active && inWindow) ? p-extreme>=press : p>=act)) {
        active=rt;
        down=true;
        bottomed=match && atFloor;
        extreme=p;
        ++taps;
      }
    } else {
      if(match){
        if(holdingRebound){
          if(now-edgeAt<matchUs)return;
          holdingRebound=false;
          extreme=p;
          bottomed=atFloor;
          return;
        }
        if(bottomed&&!atFloor){
          holdingRebound=true;
          edgeAt=now;
          bottomed=false;
          return;
        }
        bottomed=atFloor;
      }
      if (p>extreme) extreme=p;
      const int release=precise?limit(metric[HallReleaseDelta],global?press:1,span):
        limit(fine.resolve(HallReleaseDelta,k[3]),global?press:20,500);
      if ((active && inWindow) ? extreme-p>=release : p<=fixed)releaseKey(p,now,delayUs);
    }
  }
};

// A small IIR in fixed point. No movement is generated just by connecting USB.
struct Filter {
  int32_t q=-1;
  int read(int x, unsigned div) {
    if (q<0) q=x*256;
    q+=(x*256-q)/int(div);
    return (q+128)/256;
  }
};
struct HallSampleClock {
  uint32_t last=0;
  bool fast=false, longer=false;
  bool due(uint32_t now,bool accelerated){
    if(fast!=accelerated){
      fast=accelerated;longer=false;last=now;
      return true;
    }
    const unsigned interval=fast?(longer?63:62):250;
    if(now-last<interval)return false;
    last=now;
    longer=fast&&!longer;
    return true;
  }
};
struct HallSampleAverage {
  // Forty 14-bit samples fit in twenty bits. Count and setting each fit in six.
  uint32_t sum:20, count:6, setting:6;
  constexpr HallSampleAverage():sum(0),count(0),setting(0){}
  void clear(){sum=0;count=0;}
  bool add(int &sample,unsigned samples,bool accelerated){
    // Keep a standard switch at its normal cadence beside a faster switch.
    const unsigned requested=samples?samples:accelerated?Analog::MaxSamples+1:0;
    if(requested!=setting){clear();setting=requested;}
    if(sample<16||sample>Full-16){clear();return true;}
    if(samples<=1&&requested<=1)return true;
    const unsigned window=samples?samples:4;
    if(samples)sum+=sample;
    if(++count<window)return false;
    if(samples)sample=(sum+window/2)/window;
    clear();
    return true;
  }
};
struct Dial {
  int8_t anchor=-1, pending=0;
  void sync() { anchor=-1; pending=0; }
  void tick(int raw,bool reverse) {
    // 50 Windows volume key steps over the physical arc. Schmitt gap at boundaries.
    int x=reverse ? Full-raw : raw;
    if (anchor<0) anchor=(x*50+Full/2)/Full;
    int was=anchor;
    while (anchor<50 && x*50>anchor*Full+Full*7/10) ++anchor;
    while (anchor>0 && x*50<anchor*Full-Full*7/10) --anchor;
    pending=limit(pending+anchor-was,-50,50);
  }
};

struct Capture {
  uint16_t lo[2]={Full,Full},hi[2]={},mean[2]={};
  uint32_t sum[2]={};
  unsigned count=0;
  void add(int l,int r) {
    if (count>=64) return;
    int x[]={limit(l,0,Full),limit(r,0,Full)};
    ++count;
    for (int i=0;i<2;++i) {
      if (x[i]<lo[i]) lo[i]=x[i];
      if (x[i]>hi[i]) hi[i]=x[i];
      sum[i]+=x[i];
      mean[i]=(sum[i]+count/2)/count;
    }
  }
  const char* check(unsigned mask=3) const {
    for (int i=0;i<2;++i) if(mask&(1u<<i)) {
      if (lo[i]<32 || hi[i]>Full-32) return "RAIL";
      if (count!=64 || hi[i]-lo[i]>100) return "UNSTABLE";
    }
    return nullptr;
  }
};

inline uint32_t crc32(const uint8_t *data,size_t size) {
  uint32_t c=0xffffffff;
  for(size_t i=0;i<size;++i){
    c^=data[i];
    for(int bit=0;bit<8;++bit)c=(c>>1)^((c&1)?0xedb88320u:0);
  }
  return ~c;
}

struct SequenceLabels {
  static constexpr unsigned LabelBytes=24, Bytes=SeqCount*LabelBytes;
  uint8_t data[Bytes]={};
  bool empty() const {
    for(uint8_t byte:data)if(byte)return false;
    return true;
  }
  bool valid() const {
    for(unsigned start=0;start<Bytes;start+=LabelBytes){
      const unsigned end=start+LabelBytes;
      for(unsigned i=start;i<end;){
        const unsigned first=data[i++];
        if(!first){
          while(i<end)if(data[i++])return false;
          break;
        }
        if(first<0x80){
          if(first<32||first==127)return false;
          continue;
        }
        if(first<0xc2||first>0xf4)return false;
        const unsigned count=first<0xe0?1:first<0xf0?2:3;
        if(i+count>end)return false;
        uint32_t code=first&(0x7f>>(count+1));
        for(unsigned byte=0;byte<count;++byte){
          const unsigned next=data[i++];
          if((next&0xc0)!=0x80)return false;
          code=(code<<6)|(next&63);
        }
        const unsigned minimum=count==1?0xa0:count==2?0x800:0x10000;
        if(code<minimum||code>0x10ffff||(code>=0xd800&&code<=0xdfff))return false;
      }
    }
    return true;
  }
};
struct LabelRecord {
  SequenceLabels labels;
  uint32_t crc=0;
  uint32_t checksum(uint32_t profileCrc) const {return crc32(labels.data,sizeof labels.data)^profileCrc;}
  bool valid(uint32_t profileCrc) const {return labels.valid()&&crc==checksum(profileCrc);}
};

struct FullRecord {
  static constexpr uint32_t LabelSignature=0x46500211, Signature=0x46500210,
                            ReleaseDelayLabelSignature=0x4650020f, ReleaseDelaySignature=0x4650020e,
                            MetricHallLabelSignature=0x4650020d, MetricHallSignature=0x4650020c,
                            FineHallLabelSignature=0x4650020b, FineHallSignature=0x4650020a,
                            PreviousLabelSignature=0x46500209, PreviousSignature=0x46500208, TimedSignature=0x46500207,
                            SocdSignature=0x46500206, ControlSignature=0x46500205,
                            DksSignature=0x46500204, MatchSignature=0x46500203,
                            ScriptSignature=0x46500202, LegacySignature=0x46500201;
  uint32_t signature,sequence;
  Settings basic;
  Extended extra;
  uint32_t crc;
  unsigned oldProfileBytes() const {
    if(signature==PreviousSignature||signature==PreviousLabelSignature)return HallTravelExtBytes;
    if(signature==FineHallSignature||signature==FineHallLabelSignature)return FineHallExtBytes;
    if(signature==MetricHallSignature||signature==MetricHallLabelSignature)return MetricHallExtBytes;
    if(signature==ReleaseDelaySignature||signature==ReleaseDelayLabelSignature)return ReleaseDelayExtBytes;
    return 0;
  }
  bool hasLabels() const {
    return signature==LabelSignature||signature==ReleaseDelayLabelSignature||signature==MetricHallLabelSignature||
      signature==FineHallLabelSignature||signature==PreviousLabelSignature;
  }
  unsigned labelOffset() const {
    const unsigned previous=oldProfileBytes();
    return previous?offsetof(FullRecord,extra)+previous+sizeof(crc):sizeof(FullRecord);
  }
  uint32_t checksum() const {
    return crc32(reinterpret_cast<const uint8_t*>(this),offsetof(FullRecord,crc));
  }
  bool valid() const {
    return (signature==Signature||signature==LabelSignature) && basic.controlsOK() && basic.calibrated() &&
           fp::valid(extra) && crc==checksum();
  }
  bool readValid() {
    if(signature==Signature||signature==LabelSignature)return valid();
    const unsigned previous=oldProfileBytes();
    if(!previous&&signature!=LegacySignature&&signature!=ScriptSignature&&signature!=MatchSignature&&
       signature!=DksSignature&&signature!=ControlSignature&&signature!=SocdSignature&&signature!=TimedSignature)return false;
    const bool legacy=signature==LegacySignature;
    const bool hasTimed=signature==TimedSignature;
    const size_t oldCrcOffset=offsetof(FullRecord,extra)+
      (previous?previous:legacy?LegacyExtBytes:signature==ScriptSignature?ScriptExtBytes:signature==MatchSignature?MatchExtBytes:
       signature==DksSignature?KeyboardDksExtBytes:signature==ControlSignature?DeviceControlExtBytes:
       hasTimed?TimedExtBytes:LayerSocdExtBytes);
    const auto *bytes=reinterpret_cast<const uint8_t*>(this);
    uint32_t oldCrc=0;
    memcpy(&oldCrc,bytes+oldCrcOffset,sizeof(oldCrc));
    if(oldCrc!=crc32(bytes,oldCrcOffset))return false;
    extra.screenArea=ScreenArea{};
    if(previous<ReleaseDelayExtBytes){
      extra.releaseDelayMs=0;
      memset(extra.timingReserved,0,sizeof extra.timingReserved);
    }
    if(previous<MetricHallExtBytes)extra.metricHall[0]=extra.metricHall[1]=MetricHall{};
    if(previous<FineHallExtBytes)extra.fineHall[0]=extra.fineHall[1]=FineHall{};
    if(previous){
      crc=oldCrc;
      return basic.controlsOK()&&basic.calibrated()&&fp::valid(extra);
    }
    if(legacy)for(auto &slot:extra.tail)for(auto &step:slot)step=Step{};
    const bool hasSocd=signature==SocdSignature||hasTimed;
    const bool hasControls=signature==ControlSignature||hasSocd;
    const bool hasDks=signature==DksSignature||hasControls;
    if(signature!=MatchSignature&&!hasDks)extra.rtMatchUs[0]=extra.rtMatchUs[1]=0;
    if(!hasDks)for(auto &layer:extra.dynamic)for(auto &profile:layer)profile=Keystrokes{};
    if(!hasControls)memset(extra.dynamicOutput,0,sizeof extra.dynamicOutput);
    if(!hasSocd)for(auto &pair:extra.socdPair)pair=SocdPair{};
    if(!hasTimed)for(auto &layer:extra.timed)for(auto &key:layer)for(auto &row:key)row=TimedOutput{};
    extra.switchTravelUm[0]=extra.switchTravelUm[1]=0;
    return basic.controlsOK()&&basic.calibrated()&&fp::valid(extra)&&(hasDks||!usesDynamicProfile(extra))&&
           (hasTimed||!usesTimedModes(extra))&&(!legacy||!requiresFlowProfile(extra));
  }
};
static_assert(sizeof(FullRecord)+sizeof(LabelRecord)<=3072,"Extension exceeds its two independent journal slots");

constexpr uint32_t NoScriptLight=0xffffffffu;
struct SequenceTest {
  enum Stage : uint8_t { Idle, Queued, Running, Finished, Stopped };
  static constexpr uint32_t FocusDelay=2000;
  uint32_t since=0;
  uint8_t slot=0, key=0, layer=0;
  Stage stage=Idle;
  bool active() const {return stage==Queued||stage==Running;}
};
struct Pad {
  Settings saved, cfg;
  Extended savedExt, ext;
  // Serial uploads and flash operations run sequentially and share one buffer.
  FullRecord staging={};
  OneShot oneShot;
  uint16_t uploaded=0;
  uint8_t extensionWireVersion=1;
  Arbitration arbitration;
  Arbitration layerArbitration[2];
  uint8_t outputs=0;
  uint8_t layerOutputs[2]={};
  Key key[2];
  uint32_t totalTaps[2]={};
  Dial dial;
  Filter hall[2], pot;
  HallSampleAverage hallAverage[2];
  uint16_t raw[2]={}, knob=0;
  bool editing=false, ready=false, hasRest=false, localMenu=false;
  bool socdEnabled=true;
  uint8_t lastLedEffect=1;
  uint8_t playLayer=0;
  uint8_t hostLocks=UnknownLocks;
  uint8_t activeHid=HidDefault;
  bool activeUsbDelay=false;
  LockResult lockResult=LockUnused;
  uint8_t captureMask=3;
  uint32_t oledRevision=0;
  uint32_t scriptLight=NoScriptLight;
  SequenceTest sequenceTest;
  uint32_t last=0;
  uint16_t neutralMean[2]={}, neutralSpread[2]={};
  bool outputPaused() const {return editing||localMenu;}
  void resetKeys() {
    for (auto &k:key) k.reset();
    for(auto &average:hallAverage)average.clear();
    dial.sync();
    arbitration.reset();
    for(auto &pair:layerArbitration)pair.reset();
    outputs=layerOutputs[0]=layerOutputs[1]=0;
    ready=cfg.calibrated();
  }
  void session(bool enabled,uint32_t now,bool retainOneShot=false) {
    cfg=saved;
    ext=savedExt;
    ++oledRevision;
    uploaded=0;
    extensionWireVersion=1;
    last=now;
    editing=enabled;
    localMenu=false;
    socdEnabled=true;
    lastLedEffect=ext.ledMode?ext.ledMode:1;
    scriptLight=NoScriptLight;
    sequenceTest=SequenceTest{};
    playLayer=ext.layerBoot;
    hasRest=false;
    if(!retainOneShot)oneShot.clear();
    resetKeys();
  }
  void watch(uint32_t now, bool connected) {
    if (editing && (!connected || now-last>=Lease)) session(false,now);
  }
  const Extended &playbackProfile() const {return sequenceTest.active()?staging.extra:ext;}
  void control(unsigned command){
    if(outputPaused())return;
    if(ext.ledMode)lastLedEffect=ext.ledMode;
    switch(command){
      case LedOn:ext.ledMode=lastLedEffect;break;
      case LedOff:ext.ledMode=0;break;
      case LedToggle:ext.ledMode=ext.ledMode?0:lastLedEffect;break;
      case LedBrighter:ext.ledLevel=limit(int(ext.ledLevel)+16,0,255);break;
      case LedDimmer:ext.ledLevel=limit(int(ext.ledLevel)-16,0,255);break;
      case LedFaster:ext.ledRate=limit(int(ext.ledRate)+5,1,100);break;
      case LedSlower:ext.ledRate=limit(int(ext.ledRate)-5,1,100);break;
      case LedNextEffect:ext.ledMode=ext.ledMode%4+1;break;
      case ToggleSocd:socdEnabled=!socdEnabled;break;
    }
  }
  bool fastHallSampling() const {return usesHallSampling(playbackProfile());}
  void sampleHall(int l,int r,uint32_t now) {
    const auto &profile=playbackProfile();
    const bool fast=usesHallSampling(profile);
    int value[]={l,r};
    unsigned mask=0;
    for(unsigned i=0;i<2;++i)
      if(hallAverage[i].add(value[i],profile.analog[i].samples(),fast))mask|=1u<<i;
    if(mask)scan(value[0],value[1],now,mask);
  }
  void scan(int l,int r,uint32_t now=0,unsigned mask=3) {
    const auto &profile=playbackProfile();
    const int x[]={l,r};
    int position[2]={};
    for (int i=0;i<2;++i) {
      if(!(mask&(1u<<i))){
        if(ready&&key[i].armed)position[i]=cfg.travel(i,raw[i]);
        continue;
      }
      if(x[i]<16||x[i]>Full-16){
        hall[i]=Filter{};
        raw[i]=limit(x[i],0,Full);
        key[i].reset();
        continue;
      }
      raw[i]=hall[i].read(x[i],profile.analog[i].smoothingDivisor());
      if(!ready){
        key[i].reset();
        continue;
      }
      position[i]=cfg.travel(i,raw[i]);
      const auto fine=profile.fineHall[i];
      const auto &metric=profile.metricHall[i];
      const int tuned=fine.enabled()||metric.enabled()?position[i]:shape(position[i],profile.analog[i].responseCurve());
      const int span=metric.enabled()?profile.switchTravelUm[i]:1000;
      const int physical=metric.enabled()?cfg.travel(i,raw[i],span):0;
      const uint32_t playTaps=key[i].taps;
      key[i].tick(cfg.v+i*4,tuned,profile.analog[i],profile.rtMatchUs[i],now,position[i]>=990,
                  fine,metric,span,physical,unsigned(profile.releaseDelayMs)*1000);
      if(localMenu)key[i].taps=playTaps;
      if(!outputPaused()&&key[i].taps!=playTaps&&totalTaps[i]!=UINT32_MAX)++totalTaps[i];
    }
    const uint8_t policy=socdEnabled?ext.socd:uint8_t(Independent);
    outputs=arbitration.enter(key[0].down,key[1].down,key[0].at,key[1].at,policy);
    for(unsigned layer=0;layer<2;++layer){
      const auto &pair=ext.socdPair[layer];
      if(pair.mode==InheritSocd)continue;
      layerOutputs[layer]=layerArbitration[layer].enter(key[0].down,key[1].down,key[0].at,key[1].at,socdMode(layer));
      if(socdEnabled&&pair.bottomChord&&key[0].down&&key[1].down&&
         position[0]>=1000-pair.bottomBand[0]&&position[1]>=1000-pair.bottomBand[1])layerOutputs[layer]=3;
    }
  }
  uint32_t hallDepthUm(unsigned index) const {
    if(index>=2||!ready||!key[index].armed||raw[index]<16||raw[index]>Full-16)return 0;
    const auto &profile=playbackProfile();
    if(profile.metricHall[index].enabled())return key[index].metricAt;
    return (uint32_t(cfg.travel(index,raw[index]))*profile.switchTravelUm[index]+500)/1000;
  }
  uint8_t socdMode(unsigned layer) const {
    if(!socdEnabled)return Independent;
    const auto mode=ext.socdPair[layer].mode;
    return mode==InheritSocd?ext.socd:mode;
  }
  unsigned outputsForLayer(unsigned layer) const {
    return ext.socdPair[layer].mode==InheritSocd?outputs:layerOutputs[layer];
  }
  void volume(int adc,bool online) {
    if (adc<0 || adc>Full) { dial.sync(); pot=Filter{}; return; }
    knob=pot.read(adc,6);
    if (outputPaused() || !online || !(activeHid&(HidConsumer|HidRadial))) dial.sync();
    else dial.tick(knob,cfg.v[10]);
  }
  const char* calibrate(bool first,const Capture& capture,unsigned mask=3) {
    if (first) hasRest=false;
    if (!first && !hasRest) return "REST_FIRST";
    if(first&&mask!=3&&!cfg.calibrated())return "CALIBRATE";
    if(!first)mask=captureMask;
    const char *err=capture.check(mask);
    if (err) return err;
    if (first) {
      for(int i=0;i<2;++i){
        neutralMean[i]=capture.mean[i];
        neutralSpread[i]=capture.hi[i]-capture.lo[i];
      }
      captureMask=mask;
      hasRest=true;
      return nullptr;
    }
    Settings candidate=cfg;
    for (int i=0;i<2;++i) if(mask&(1u<<i)) {
      candidate.rest[i]=neutralMean[i];
      candidate.floor[i]=capture.mean[i];
      int span=distance(candidate.rest[i],candidate.floor[i]);
      if (span<MinSpan) return i ? "SHORT_R" : "SHORT_L";
      if (10*neutralSpread[i]>span ||
          10*(capture.hi[i]-capture.lo[i])>span) return "UNSTABLE";
    }
    cfg=candidate;
    hasRest=false;
    resetKeys();
    return nullptr;
  }
  const char *zero(const Capture &c,unsigned mask){
    if(!cfg.calibrated())return "CALIBRATE";
    if(const char *err=c.check(mask))return err;
    Settings updated=cfg;
    for(int i=0;i<2;++i)if(mask&(1u<<i)){
      const int old=int(cfg.floor[i])-cfg.rest[i], next=int(cfg.floor[i])-c.mean[i];
      if((old>0)!=(next>0) || distance(c.mean[i],cfg.floor[i])<MinSpan ||
         distance(c.mean[i],cfg.rest[i])>distance(cfg.rest[i],cfg.floor[i])/4)
        return i?"SHORT_R":"SHORT_L";
      updated.rest[i]=c.mean[i];
    }
    cfg=updated;hasRest=false;resetKeys();
    return nullptr;
  }
  void keyboard(uint8_t report[8]) const {
    memset(report,0,8);
    if (outputPaused() || !ready) return;
    int next=2;
    for (int i=0;i<2;++i) if (outputs&(1u<<i)) {
      int u=cfg.v[4*i];
      if (u>=224) report[0]|=1u<<(u-224);
      else report[next++]=u;
    }
  }
};
// A/B records in separate RA4M1 data-flash erase blocks.
struct Record {
  uint32_t signature, sequence;
  Settings settings;
  uint32_t crc;
  uint32_t checksum() const {
    return crc32(reinterpret_cast<const uint8_t*>(this),offsetof(Record,crc));
  }
  bool valid() const {
    return signature==0x46500101 && crc==checksum() &&
           settings.controlsOK() && settings.calibrated();
  }
};
static_assert(sizeof(Record)==44,"Changed save format");
template<class Storage> struct Journal {
  Storage &store;
  int slot=-1;
  uint32_t seq=0;
  explicit Journal(Storage &s):store(s) {}
  bool load(Settings &s) {
    slot=-1;
    seq=0;
    for (int i=0;i<2;++i) {
      Record r={};
      store.get(1024*i,r);
      if (r.valid() && (slot<0 || int32_t(r.sequence-seq)>0)) {
        s=r.settings;
        slot=i;
        seq=r.sequence;
      }
    }
    return slot>=0;
  }
  bool save(const Settings &s) {
    if (!s.controlsOK() || !s.calibrated()) return false;
    Record r={};
    r.signature=0x46500101;
    r.sequence=seq+1;
    r.settings=s;
    r.crc=r.checksum();
    int dest=slot==0?1:0;
    store.put(1024*dest,r);
    Record copy={};
    store.get(1024*dest,copy);
    if (!copy.valid() || memcmp(&copy,&r,sizeof r)) return false;
    slot=dest;
    seq=r.sequence;
    return true;
  }
};

template<class Storage> struct FullJournal {
  Storage &store;
  FullRecord &record;
  int slot=-1;
  uint32_t seq=0;
  uint32_t profileCrc=0;
  uint16_t labelOffset=sizeof(FullRecord);
  bool named=false;
  FullJournal(Storage &s,FullRecord &staging):store(s),record(staging) {}
  static constexpr int address(int index){return 2048+3072*index;}
  bool readLabels(int index,uint32_t link,LabelRecord &titles,unsigned trailer=sizeof(FullRecord)){
    store.get(address(index)+trailer,titles);
    return titles.valid(link);
  }
  bool readLabels(LabelRecord &titles){
    titles=LabelRecord{};
    return !named||readLabels(slot,profileCrc,titles,labelOffset);
  }
  bool load(Settings &basic,Extended &extra) {
    slot=-1;seq=0;profileCrc=0;named=false;labelOffset=sizeof(FullRecord);
    LabelRecord titles;
    for(int i=0;i<2;++i){
      store.get(address(i),record);
      if(record.readValid()&&(slot<0||int32_t(record.sequence-seq)>0)){
        if(record.hasLabels()&&!readLabels(i,record.crc,titles,record.labelOffset()))continue;
        basic=record.basic;extra=record.extra;seq=record.sequence;slot=i;
        named=record.hasLabels();labelOffset=record.labelOffset();
        profileCrc=named?record.crc:0;
      }
    }
    return slot>=0;
  }
  bool save(const Settings &basic,const Extended &extra,LabelRecord &titles) {
    if(!basic.controlsOK()||!basic.calibrated()||!fp::valid(extra)||!titles.labels.valid())return false;
    const uint32_t next=seq+1;
    const bool withNames=!titles.labels.empty();
    record.signature=withNames?FullRecord::LabelSignature:FullRecord::Signature;
    record.sequence=next;record.basic=basic;record.extra=extra;
    record.crc=record.checksum();
    const int dest=slot==0?1:0;
    if(withNames){
      // Write the linked trailer first. Neither half alone makes a valid new profile.
      titles.crc=titles.checksum(record.crc);
      store.put(address(dest)+sizeof(FullRecord),titles);
    }
    store.put(address(dest),record);
    store.get(address(dest),record);
    if(!record.valid()||record.sequence!=next||memcmp(&record.basic,&basic,sizeof basic)||
       memcmp(&record.extra,&extra,sizeof extra)||withNames!=(record.signature==FullRecord::LabelSignature))return false;
    if(withNames){
      const uint32_t expected=titles.crc;
      if(!readLabels(dest,record.crc,titles)||expected!=titles.crc)return false;
    }
    slot=dest;seq=next;
    named=withNames;labelOffset=sizeof(FullRecord);profileCrc=withNames?record.crc:0;
    return true;
  }
  bool save(const Settings &basic,const Extended &extra) {
    LabelRecord titles;
    return readLabels(titles)&&save(basic,extra,titles);
  }
};
} // namespace fp
