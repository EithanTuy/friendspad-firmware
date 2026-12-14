#pragma once
#include "PadCore.h"

namespace fp {
struct LocalMenu {
  enum Page : uint8_t { Closed, Home, PickCalibration, PickKey, Tune, Adjust, Rest, Floor,
                        Review, TravelTest, Counts, ConfirmCounts, Info, Options, AdjustOption, ConfirmImage,
                        ConfirmReset, ConfirmBoot };
  enum HomeItem : uint8_t { KeyTuning, Calibrate, TestKeys, KeyCounts, DeviceInfo, DeviceOptions,
                           ClearImage, Defaults, Bootloader, Save, Discard, HomeItems };
  enum Option : uint8_t { ReportInterval, ReleaseDelay, Contrast, OptionItems };
  enum BootStage : uint8_t { FindStop, Cross, Return, Done };
  enum RtMode : uint8_t { Off, Classic, Global, SayoRange };
  enum Unit : uint8_t { Percent, LegacyMillimeters, Millimeters };
  static constexpr unsigned ModeField=HallEnd+1, TravelField=ModeField+1, UnitsField=TravelField+1, TuneItems=UnitsField+1;
  static constexpr unsigned TravelStepUm=10;
  static constexpr uint32_t GestureTime=6000, CaptureDelay=2000;
  static constexpr unsigned StopBand=500, Movement=200;
  Page page=Closed;
  BootStage boot=FindStop;
  bool startedHigh=false, adjusting=false, clearNames=false, captureQueued=false;
  bool waitNeutral=true;
  uint8_t keys=0, selectedKey=0, field=0, mask=3;
  uint16_t knobAtEntry=0;
  uint32_t captureSince=0;
  const char *message=nullptr;

  bool active() const {return page!=Closed;}
  bool guardDial() const {return boot==Cross||boot==Return;}
  static bool atStop(const Pad &p,bool high){
    return p.pot.q>=0&&(high?p.knob>=Full-StopBand:p.knob<=StopBand);
  }
  static bool atMiddle(const Pad &p){return p.pot.q>=0&&distance(p.knob,Full/2)<1500;}
  static unsigned choose(unsigned knob,unsigned choices){
    return (knob*(choices-1)+Full/2)/Full;
  }
  static unsigned adjustKnob(int knob,int low=StopBand){
    const int high=Full-StopBand,span=high-low;
    return ((limit(knob,low,high)-low)*Full+span/2)/span;
  }
  void show(Page next){page=next;message=nullptr;}
  void open(Pad &p){
    boot=Done;
    p.localMenu=true;
    p.oneShot.clear();
    p.resetKeys();
    clearNames=false;
    waitNeutral=true;
    keys=0;
    if(p.ready)show(Home);
    else startCalibration(p,3);
    ++p.oledRevision;
  }
  void close(Pad &p,uint32_t ms){
    show(Closed);
    p.session(false,ms);
  }
  void startCalibration(Pad &p,unsigned selectedMask){
    mask=selectedMask;
    p.hasRest=false;
    captureQueued=false;
    show(Rest);
  }
  int physical(const Pad &p,unsigned key) const {
    const unsigned raw=p.raw[key];
    return p.ready&&raw>=16&&raw<=Full-16?p.cfg.travel(key,raw):1000;
  }
  unsigned press(const Pad &p){
    if(!p.ready)return 0;
    const auto before=keys;
    for(unsigned k=0;k<2;++k){
      const unsigned raw=p.raw[k], bit=1u<<k;
      if(raw<16||raw>Full-16){waitNeutral=true;return 0;}
      const int depth=physical(p,k);
      if(depth>=350)keys|=bit;
      else if(depth<=150)keys&=~bit;
    }
    if(waitNeutral){
      if(!keys&&physical(p,0)<=150&&physical(p,1)<=150)waitNeutral=false;
      return 0;
    }
    return keys&~before;
  }

  static bool fine(const Pad &p,unsigned k){return p.ext.fineHall[k].enabled();}
  static bool metric(const Pad &p,unsigned k){return p.ext.metricHall[k].enabled();}
  static Unit units(const Pad &p,unsigned k){return metric(p,k)?Millimeters:fine(p,k)?LegacyMillimeters:Percent;}
  static unsigned span(const Pad &p,unsigned k){
    return metric(p,k)?p.ext.switchTravelUm[k]:fine(p,k)?1000:100;
  }
  static unsigned rtMode(const Pad &p,unsigned k){
    const bool enabled=metric(p,k)?p.ext.metricHall[k][HallPressDelta]!=0:p.cfg.v[4*k+2]!=0;
    const auto &a=p.ext.analog[k];
    return !enabled?Off:a.globalRt()?Global:a.rangedRt()?SayoRange:Classic;
  }
  static int basePoint(const Pad &p,unsigned k,unsigned f){
    const auto &a=p.ext.analog[k];
    switch(f){
      case HallActuation:return p.cfg.v[4*k+1];
      case HallRelease:return a.fixedRelease;
      case HallPressDelta:return p.cfg.v[4*k+2];
      case HallReleaseDelta:return p.cfg.v[4*k+3];
      case HallRest:return a.rest;
      case HallStart:return a.rangeStart();
      default:return a.rtEnd;
    }
  }
  static int point(const Pad &p,unsigned k,unsigned f){
    if(f==ModeField)return rtMode(p,k);
    if(f==TravelField)return p.ext.switchTravelUm[k];
    if(f==UnitsField)return units(p,k);
    if(metric(p,k)){
      const unsigned value=p.ext.metricHall[k].um[f];
      return value==MetricHall::AutomaticRelease?-1:int(value);
    }
    const int percent=basePoint(p,k,f);
    if(f==HallRelease&&!percent)return 0;
    return fine(p,k)?limit(p.ext.fineHall[k].resolve(HallThreshold(f),percent),0,1000):percent;
  }
  static void writeBase(Pad &p,unsigned k,unsigned f,int percent){
    auto &a=p.ext.analog[k];
    switch(f){
      case HallActuation:p.cfg.v[4*k+1]=percent;break;
      case HallRelease:a.fixedRelease=percent;break;
      case HallPressDelta:p.cfg.v[4*k+2]=percent;break;
      case HallReleaseDelta:p.cfg.v[4*k+3]=percent;break;
      case HallRest:a.rest=percent;break;
      case HallStart:a.rtStart=(a.rtStart&Analog::RangedRt)|percent;break;
      default:a.rtEnd=percent;break;
    }
  }
  static void writePoint(Pad &p,unsigned k,unsigned f,int value){
    const int scale=span(p,k);
    int percent=(100*value+scale/2)/scale;
    if(metric(p,k)){
      p.ext.metricHall[k].um[f]=value<0?MetricHall::AutomaticRelease:value;
      static constexpr uint8_t min[]={5,0,2,2,0,0,0},max[]={95,94,50,50,12,100,100};
      percent=value<=0?0:limit(percent,min[f],max[f]);
    }else if(fine(p,k)){
      const unsigned shift=4*f;
      auto &word=p.ext.fineHall[k].word;
      word=(word&~(15u<<shift))|((unsigned(value-10*percent)&15u)<<shift);
    }
    writeBase(p,k,f,percent);
  }
  static bool autoRelease(const Pad &p,unsigned k){
    return metric(p,k)?point(p,k,HallRelease)<0:basePoint(p,k,HallRelease)==0;
  }
  static bool changeUnits(Pad &p,unsigned k,Unit target){
    if(target==units(p,k))return true;
    const unsigned travel=p.ext.switchTravelUm[k];
    if(target!=Percent&&!travel)return false;
    const int oldSpan=span(p,k), newSpan=target==Millimeters?travel:target==LegacyMillimeters?1000:100;
    const unsigned mode=rtMode(p,k);
    const bool automatic=autoRelease(p,k);
    int values[HallEnd+1];
    for(unsigned f=0;f<=HallEnd;++f)values[f]=point(p,k,f);
    if(!metric(p,k)){
      const int step=oldSpan/100;
      values[HallActuation]=limit(values[HallActuation],5*step,95*step);
      values[HallRelease]=limit(values[HallRelease],0,values[HallActuation]-(fine(p,k)?1:step));
      values[HallRest]=limit(values[HallRest],0,12*step);
      for(unsigned f=HallPressDelta;f<=HallReleaseDelta;++f)values[f]=limit(values[f],2*step,50*step);
    }
    for(auto &value:values)value=(limit(value,0,oldSpan)*newSpan+oldSpan/2)/oldSpan;
    const int step=target==Percent?1:10;
    const bool full=target==Millimeters;
    values[HallActuation]=limit(values[HallActuation],full?1:5*step,full?newSpan:95*step);
    const int minimumRelease=full?0:target==LegacyMillimeters?5:1;
    const int fixedMax=limit(values[HallActuation]-1,0,full?newSpan:94*step);
    values[HallRelease]=automatic?(full?-1:0):limit(values[HallRelease],minimumRelease,fixedMax);
    values[HallRest]=limit(values[HallRest],0,full?newSpan:12*step);
    values[HallEnd]=limit(values[HallEnd],values[HallStart],newSpan);
    for(unsigned f=HallPressDelta;f<=HallReleaseDelta;++f)
      values[f]=mode==Off?0:limit(values[f],full?1:2*step,full?newSpan:50*step);
    if((mode==Global||mode==SayoRange)&&values[HallReleaseDelta]<values[HallPressDelta])
      values[HallReleaseDelta]=values[HallPressDelta];
    p.ext.fineHall[k].word=target==LegacyMillimeters?FineHall::Enabled:0;
    p.ext.metricHall[k]=MetricHall{};
    if(full)p.ext.metricHall[k].um[HallActuation]=values[HallActuation];
    for(unsigned f=0;f<=HallEnd;++f)writePoint(p,k,f,values[f]);
    return true;
  }
  static bool changeTravel(Pad &p,unsigned k,unsigned travel){
    if(travel&&(travel<MinSwitchTravelUm||travel>MaxSwitchTravelUm))return false;
    const unsigned previous=p.ext.switchTravelUm[k];
    if(travel==previous)return true;
    if(!travel){
      changeUnits(p,k,Percent);
      p.ext.switchTravelUm[k]=0;
      return true;
    }
    auto &exact=p.ext.metricHall[k];
    if(exact.enabled()){
      const bool followsTravel=exact[HallEnd]==previous;
      for(unsigned f=0;f<=HallEnd;++f){
        if(f==HallEnd&&followsTravel)continue;
        const unsigned value=exact.um[f];
        if(value!=MetricHall::AutomaticRelease&&value>travel)return false;
      }
      if(followsTravel)exact.um[HallEnd]=travel;
    }
    p.ext.switchTravelUm[k]=travel;
    if(exact.enabled())for(unsigned f=0;f<=HallEnd;++f)writePoint(p,k,f,point(p,k,f));
    return true;
  }
  static void writeMode(Pad &p,unsigned k,unsigned mode){
    const bool wasDisabled=rtMode(p,k)==Off;
    auto &a=p.ext.analog[k];
    a.curve=(a.curve&~Analog::GlobalRt)|(mode==Global?Analog::GlobalRt:0);
    a.rtStart=(a.rtStart&~Analog::RangedRt)|(mode==SayoRange?Analog::RangedRt:0);
    if(mode==Off){
      writePoint(p,k,HallPressDelta,0);
      writePoint(p,k,HallReleaseDelta,0);
    }else if(wasDisabled){
      const int delta=(8*span(p,k)+50)/100;
      writePoint(p,k,HallPressDelta,delta);
      writePoint(p,k,HallReleaseDelta,delta);
    }else if(mode!=Classic&&point(p,k,HallReleaseDelta)<point(p,k,HallPressDelta)){
      writePoint(p,k,HallReleaseDelta,point(p,k,HallPressDelta));
    }
  }
  static void bounds(const Pad &p,unsigned k,unsigned f,int &low,int &high){
    const int scale=span(p,k),step=scale/100;
    const bool precise=metric(p,k);
    low=0;high=scale;
    switch(f){
      case HallActuation:low=precise?1:5*step;high=precise?scale:95*step;break;
      case HallRelease:
        low=precise?-1:0;
        high=limit(point(p,k,HallActuation)-1,0,precise?scale:94*step);
        if(fine(p,k)&&high<5)high=0;
        break;
      case HallPressDelta:case HallReleaseDelta:low=precise?1:2*step;high=precise?scale:50*step;break;
      case HallRest:high=precise?scale:12*step;break;
      case HallStart:high=point(p,k,HallEnd);break;
      case HallEnd:low=point(p,k,HallStart);break;
      default:high=SayoRange;break;
    }
  }
  int draftValue(const Pad &p) const {
    if(!adjusting)return point(p,selectedKey,field);
    if(field==TravelField){
      if(p.knob<=StopBand)return 0;
      return MinSwitchTravelUm+TravelStepUm*choose(adjustKnob(p.knob),1+(MaxSwitchTravelUm-MinSwitchTravelUm)/TravelStepUm);
    }
    if(field==UnitsField)return choose(p.knob,Millimeters+1);
    int low,high;
    bounds(p,selectedKey,field,low,high);
    if(field==HallRelease){
      const bool full=metric(p,selectedKey);
      if(p.knob<=StopBand)return full?-1:0;
      if(!high)return 0;
      const int start=full?2*StopBand:StopBand;
      if(p.knob<=start)return 0;
      low=fine(p,selectedKey)?5:1;
      return low+int(choose(adjustKnob(p.knob,start),unsigned(high-low)+1));
    }
    return low+int(choose(adjustKnob(p.knob),unsigned(high-low)+1));
  }
  static unsigned optionValue(const Pad &p,unsigned option){
    if(option==ReportInterval)return p.ext.reportDelay;
    if(option==ReleaseDelay)return p.ext.releaseDelayMs;
    return p.cfg.v[9];
  }
  unsigned draftOption(const Pad &p) const {
    if(!adjusting)return optionValue(p,field);
    if(field==ReportInterval)return 1+choose(p.knob,10);
    return choose(p.knob,field==ReleaseDelay?256:101);
  }
  void applyOption(Pad &p) const {
    const unsigned value=draftOption(p);
    if(field==ReportInterval)p.ext.reportDelay=value;
    else if(field==ReleaseDelay)p.ext.releaseDelayMs=value;
    else p.cfg.v[9]=value;
  }
  bool applyAdjustment(Pad &p){
    if(!adjusting)return true;
    if(p.pot.q<0){message="CHECK KNOB";return false;}
    const int value=draftValue(p);
    const unsigned k=selectedKey;
    if(field==TravelField){
      if(changeTravel(p,k,value))return true;
      message="TRAVEL TOO SHORT";
      return false;
    }
    if(field==UnitsField){
      if(changeUnits(p,k,Unit(value)))return true;
      message="SET TOTAL TRAVEL";
      return false;
    }
    if(field==ModeField){writeMode(p,k,value);return true;}
    writePoint(p,k,field,value);
    if(field==HallActuation&&point(p,k,HallRelease)>=value){
      int low,high;
      bounds(p,k,HallRelease,low,high);
      writePoint(p,k,HallRelease,high);
    }
    const unsigned mode=rtMode(p,k);
    if((mode==Global||mode==SayoRange)&&point(p,k,HallReleaseDelta)<point(p,k,HallPressDelta)){
      if(field==HallReleaseDelta)writePoint(p,k,HallPressDelta,value);
      else writePoint(p,k,HallReleaseDelta,point(p,k,HallPressDelta));
    }
    return true;
  }

  template<class Device> void save(Pad &p,Device &device,uint32_t ms){
    if(!clearNames&&!memcmp(&p.saved,&p.cfg,sizeof(Settings))&&!memcmp(&p.savedExt,&p.ext,sizeof(Extended))){
      close(p,ms);
      return;
    }
    LabelRecord names;
    if(!p.cfg.controlsOK()||!p.cfg.calibrated()||!valid(p.ext)||
       (!clearNames&&!device.readLabels(names))||!device.commit(p.cfg,p.ext,names)){
      message="SAVE FAILED";
      return;
    }
    p.saved=p.cfg;p.savedExt=p.ext;
    close(p,ms);
  }
  template<class Device> void capture(Pad &p,Device &device,uint32_t ms){
    if(page==Review){
      if(!atStop(p,false)){captureQueued=false;return;}
      if(physical(p,0)>150||physical(p,1)>150)return;
      if(!p.saved.calibrated()){
        if(!captureQueued){captureQueued=true;save(p,device,ms);}
        return;
      }
      show(Home);waitNeutral=true;
      return;
    }
    const bool rest=page==Rest;
    if(!atStop(p,!rest)){captureQueued=false;return;}
    if(!captureQueued){captureQueued=true;captureSince=ms;return;}
    if(ms-captureSince<CaptureDelay)return;
    Capture samples;
    device.capture(samples);
    captureQueued=false;
    if(const auto err=p.calibrate(rest,samples,mask)){
      message=!strcmp(err,"RAIL")?"CHECK SENSORS":!strcmp(err,"UNSTABLE")?"HOLD STILL":"MOVE FULL TRAVEL";
      return;
    }
    show(rest?Floor:Review);
  }
  template<class Device> void tick(Pad &p,Device &device,uint32_t ms){
    if(p.editing){boot=Done;show(Closed);return;}
    if(!device.oled()){
      boot=Done;
      if(active())close(p,ms);
      return;
    }
    if(!active()){
      if(ms>=GestureTime)boot=Done;
      if(boot==FindStop&&(atStop(p,false)||atStop(p,true))){startedHigh=atStop(p,true);boot=Cross;}
      else if(boot==Cross&&atStop(p,!startedHigh))boot=Return;
      else if(boot==Return&&atStop(p,startedHigh))open(p);
      return;
    }
    if(page==Rest||page==Floor||page==Review){
      if(p.saved.calibrated()&&atMiddle(p)&&press(p)==1){
        p.hasRest=false;
        show(Home);
        waitNeutral=true;
      }else capture(p,device,ms);
      return;
    }
    const unsigned edge=press(p);
    if(page==TravelTest){
      if(p.pot.q>=0&&distance(p.knob,knobAtEntry)>Movement){show(Home);waitNeutral=true;}
      return;
    }
    if((page==Adjust||page==AdjustOption)&&p.pot.q>=0&&distance(p.knob,knobAtEntry)>Movement)adjusting=true;
    if(edge==1){
      if(page==Home)close(p,ms);
      else if(page==Adjust)show(Tune);
      else if(page==Tune)show(PickKey);
      else if(page==AdjustOption)show(Options);
      else if(page==ConfirmCounts)show(Counts);
      else show(Home);
      return;
    }
    if(edge!=2)return;
    switch(page){
      case Home:
        if(p.pot.q<0)return;
        switch(choose(p.knob,HomeItems)){
          case KeyTuning:show(PickKey);break;
          case Calibrate:show(PickCalibration);break;
          case TestKeys:show(TravelTest);knobAtEntry=p.knob;break;
          case KeyCounts:show(Counts);break;
          case DeviceInfo:show(Info);break;
          case DeviceOptions:show(Options);break;
          case ClearImage:show(ConfirmImage);break;
          case Defaults:show(ConfirmReset);break;
          case Bootloader:show(ConfirmBoot);break;
          case Save:save(p,device,ms);break;
          case Discard:close(p,ms);break;
        }
        break;
      case PickCalibration:
        if(p.pot.q>=0){
          const uint8_t masks[]={3,1,2};
          startCalibration(p,masks[choose(p.knob,3)]);
        }
        break;
      case PickKey:
        if(p.pot.q>=0){selectedKey=choose(p.knob,2);show(Tune);}
        break;
      case Tune:
        if(p.pot.q>=0){
          field=choose(p.knob,TuneItems);
          if((field==HallPressDelta||field==HallReleaseDelta)&&rtMode(p,selectedKey)==Off){message="ENABLE RT FIRST";break;}
          adjusting=false;knobAtEntry=p.knob;show(Adjust);
        }
        break;
      case Adjust:
        if(applyAdjustment(p)){p.resetKeys();show(Tune);}
        break;
      case Options:
        if(p.pot.q>=0){field=choose(p.knob,OptionItems);adjusting=false;knobAtEntry=p.knob;show(AdjustOption);}
        break;
      case AdjustOption:
        if(adjusting&&p.pot.q<0)message="CHECK KNOB";
        else {applyOption(p);show(Options);}
        break;
      case Counts:show(ConfirmCounts);break;
      case ConfirmCounts:
        show(Counts);
        message=device.resetTapCounts(p,ms)?"COUNTS CLEARED":"COUNT SAVE FAILED";
        break;
      case ConfirmImage:
        memset(p.ext.bitmap,0,sizeof p.ext.bitmap);
        if(p.ext.display==Graphic||p.ext.display==AnimatedGraphic)p.ext.display=Standard;
        ++p.oledRevision;
        show(Home);message="IMAGE CLEAR STAGED";
        break;
      case ConfirmReset:{
        static constexpr Extended defaults{};
        const Settings basic;
        memcpy(p.cfg.v,basic.v,sizeof basic.v);
        p.ext=defaults;
        clearNames=true;
        p.resetKeys();
        show(Home);message="DEFAULTS STAGED";
        break;
      }
      case ConfirmBoot:device.bootloader();break;
      default:show(Home);break;
    }
  }
};
}
