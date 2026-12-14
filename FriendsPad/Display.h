#pragma once
#include <Wire.h>
#include "PadCore.h"
#include "LocalMenu.h"

namespace fp {
struct Display {
  uint8_t addr=0, pix[1024]={}, sent[1024]={};
  uint32_t painted=0, moved=0, touched=0, lastPart=0;
  uint32_t frameSince=0, renderedRevision=0;
  int16_t lastKnob=-1;
  uint16_t cursor=0, frameDuration=MinimumFrameMs;
  int8_t flip=-1, contrast=-1;
  uint8_t frameIndex=0, unsentStrips=0;
  bool wasEditing=false, animating=false;
  bool write(uint8_t type,const uint8_t *p,int n) {
    Wire.beginTransmission(addr);
    Wire.write(type);
    Wire.write(p,n);
    return Wire.endTransmission()==0;
  }
  void begin() {
    Wire.begin();
    Wire.setClock(400000);
    const uint8_t init[]={0xae,0xd5,0x80,0xa8,63,0xd3,0,0x40,0x8d,0x14,0x20,2,
                          0xda,0x12,0xd9,0xf1,0xdb,0x40,0xa4,0xa6,0x2e};
    for (int a=0x3c;a<=0x3d;++a) {
      addr=a;
      if (write(0,init,sizeof(init))) {
        memset(sent,0xff,sizeof sent);
        return;
      }
    }
    addr=0;
  }
  static const uint8_t *glyph(char c) {
    static const uint8_t font[][5]={
      {62,81,73,69,62},{0,66,127,64,0},{98,81,73,73,70},{34,65,73,73,54},
      {24,20,18,127,16},{39,69,69,69,57},{62,73,73,73,50},{1,113,9,5,3},
      {54,73,73,73,54},{38,73,73,73,62},
      {126,9,9,9,126},{127,73,73,73,54},{62,65,65,65,34},{127,65,65,34,28},
      {127,73,73,73,65},{127,9,9,9,1},{62,65,73,73,122},{127,8,8,8,127},
      {0,65,127,65,0},{32,64,65,63,1},{127,8,20,34,65},{127,64,64,64,64},
      {127,2,12,2,127},{127,4,8,16,127},{62,65,65,65,62},{127,9,9,9,6},
      {62,65,81,33,94},{127,9,25,41,70},{70,73,73,73,49},{1,1,127,1,1},
      {63,64,64,64,63},{31,32,64,32,31},{127,32,24,32,127},{99,20,8,20,99},
      {3,4,120,4,3},{97,81,73,69,67},{0,0,0,0,0},{8,8,8,8,8},{99,19,8,100,99},
      {64,64,64,64,64},{0,0,64,0,0}
    };
    return font[c>='A'&&c<='Z'?c-'A'+10:c>='0'&&c<='9'?c-'0':c=='-'?37:c=='%'?38:c=='_'?39:c=='.'?40:36];
  }
  void text(int x,int page,const char *s,int scale=1) {
    for (;*s && x+5*scale<=128;++s,x+=6*scale) {
      auto g=glyph(*s);
      for (int i=0;i<5;++i) {
        if (scale==1) pix[128*page+x+i]=g[i];
        else {
          unsigned bits=0;
          for(int bit=0;bit<7;++bit) if(g[i]&(1<<bit)) bits|=3u<<(bit*2);
          int p=128*page+x+i*2;
          pix[p]=pix[p+1]=bits;
          pix[p+128]=pix[p+129]=bits>>8;
        }
      }
    }
  }
  void bar(int x,int page,int w,int value) {
    for(int i=0;i<w;++i)
      pix[128*page+x+i]=i==0||i==w-1||i*1000<value*w?0x7f:0x41;
  }
  void widgets(const Pad &p) {
    for(const auto &o:p.ext.overlays){
      if(!o.widget||(o.event==1&&!p.key[0].down)||(o.event==2&&!p.key[1].down)||
         (o.event==3&&!p.key[0].down&&!p.key[1].down)||
         (o.event==4&&(p.key[0].down||p.key[1].down)))continue;
      const int w=128-o.x<42?128-o.x:42;
      char buf[16];
      switch(o.widget){
        case 1:text(o.x,o.row,p.ext.caption);break;
        case 2:bar(o.x,o.row,w,p.key[0].at);break;
        case 3:bar(o.x,o.row,w,p.key[1].at);break;
        case 4:case 5:
          snprintf(buf,sizeof(buf),"%lu",static_cast<unsigned long>(p.totalTaps[o.widget-4]));
          text(o.x,o.row,buf);break;
        case 6:text(o.x,o.row,p.key[0].down?"L DOWN":"L UP");break;
        case 7:text(o.x,o.row,p.key[1].down?"R DOWN":"R UP");break;
      }
    }
  }
  const char *label(unsigned u,char *b) {
    if (u<40) { b[0]=u<30?'A'+u-4:"1234567890"[u-30]; b[1]=0; return b; }
    if (u<45) { const char *s[]={"RET","ESC","BSP","TAB","SPC"}; return s[u-40]; }
    if (u<57) { const char *s[]={"MIN","EQL","LB","RB","BSL","","SCL","QUO","GRV","COM","DOT","SL"}; return s[u-45]; }
    if (u<70) { snprintf(b,8,"F%u",u-57); return b; }
    if (u<83) { const char *s[]={"INS","HOM","PGU","DEL","END","PGD","RGT","LFT","DWN","UP"}; return s[u-73]; }
    const char *s[]={"LCT","LSH","LAL","LUI","RCT","RSH","RAL","RUI"};
    return s[u-224];
  }
  bool dialVisible(const Pad &p,uint32_t ms) const {
    return !p.outputPaused()&&moved&&ms-moved<1150;
  }
  bool animationVisible(const Pad &p,uint32_t ms) const {
    return p.ext.display==AnimatedGraphic&&p.ready&&!p.hasRest&&!p.localMenu&&!dialVisible(p,ms);
  }
  void paintMenu(const Pad &p,const LocalMenu &menu,uint32_t ms){
    using Menu=LocalMenu;
    static constexpr const char *home[]={"KEY TUNING","CALIBRATE","RT TEST","TAP COUNTS","DEVICE INFO","DEVICE OPTIONS",
                       "CLEAR OLED IMAGE","RESTORE DEFAULTS","BOOTLOADER","SAVE AND PLAY","DISCARD AND PLAY"};
    static constexpr const char *tuning[]={"ACTUATION","FIXED RELEASE","RT RE-PRESS","RT RELEASE","TOP DEADZONE",
                                          "RT START","RT END","RT MODE","TOTAL TRAVEL","TUNING UNITS"};
    static constexpr const char *modes[]={"OFF","CLASSIC","GLOBAL","SAYO RANGE"};
    static constexpr const char *units[]={"PERCENT","LEGACY MILLIMETERS","MILLIMETERS"};
    const char *line=nullptr,*foot="K1 BACK   K2 SELECT";
    char value[22]={};
    text(3,0,"FRIENDSPAD MENU");
    switch(menu.page){
      case Menu::Home:
        line=home[Menu::choose(p.knob,Menu::HomeItems)];
        text(3,4,"TURN KNOB TO CHOOSE");
        foot="K1 DISCARD  K2 OPEN";
        break;
      case Menu::PickCalibration:{
        static constexpr const char *choices[]={"CALIBRATE BOTH","CALIBRATE K1","CALIBRATE K2"};
        line=choices[Menu::choose(p.knob,3)];
        break;
      }
      case Menu::PickKey:line=Menu::choose(p.knob,2)?"TUNE RIGHT KEY":"TUNE LEFT KEY";break;
      case Menu::Tune:case Menu::Adjust:{
        text(102,0,menu.selectedKey?"K2":"K1");
        const unsigned f=menu.page==Menu::Tune?Menu::choose(p.knob,Menu::TuneItems):menu.field;
        line=tuning[f];
        const int picked=menu.page==Menu::Tune?Menu::point(p,menu.selectedKey,f):menu.draftValue(p);
        if(f==Menu::ModeField)snprintf(value,sizeof value,"%s",modes[picked]);
        else if(f==Menu::UnitsField)snprintf(value,sizeof value,"%s",units[picked]);
        else if(f==Menu::TravelField&&!picked)snprintf(value,sizeof value,"UNSET");
        else if(f==HallRelease&&(picked<0||(!Menu::metric(p,menu.selectedKey)&&!picked)))
          snprintf(value,sizeof value,"AUTO");
        else if(f==Menu::TravelField||Menu::units(p,menu.selectedKey)!=Menu::Percent){
          int microns=picked;
          if(f!=Menu::TravelField&&Menu::fine(p,menu.selectedKey))
            microns=(limit(picked,0,1000)*p.ext.switchTravelUm[menu.selectedKey]+500)/1000;
          snprintf(value,sizeof value,"%d.%03d MM",microns/1000,microns%1000);
        }else snprintf(value,sizeof value,"%d %%",picked);
        text(3,4,value);
        if(menu.page==Menu::Adjust&&f==Menu::TravelField&&!picked&&Menu::units(p,menu.selectedKey)!=Menu::Percent)
          text(3,5,"SWITCHES TO PERCENT");
        if(menu.page==Menu::Adjust)foot="K1 CANCEL  K2 SET";
        break;
      }
      case Menu::Rest:case Menu::Floor:{
        const bool rest=menu.page==Menu::Rest;
        line=rest?"RELEASE SWITCHES":"HOLD AT FULL PRESS";
        text(3,4,menu.mask==3?"BOTH KEYS":menu.mask==1?"LEFT KEY":"RIGHT KEY");
        if(menu.captureQueued){
          const unsigned progress=limit(ms-menu.captureSince,0,Menu::CaptureDelay);
          bar(4,6,116,1000*progress/Menu::CaptureDelay);
          foot="SAMPLING SHORTLY";
        }else if(p.saved.calibrated()&&menu.atMiddle(p))foot="K1 CANCEL";
        else foot=rest?"TURN KNOB TO LOW":"TURN KNOB TO HIGH";
        break;
      }
      case Menu::Review:
        line="RELEASE BOTH KEYS";
        text(3,4,"CALIBRATION READY");
        foot=p.saved.calibrated()&&menu.atMiddle(p)?"K1 CANCEL":"TURN KNOB TO LOW";
        break;
      case Menu::TravelTest:
        for(int k=0;k<2;++k){
          const int x=3+k*63;
          if(p.raw[k]<16||p.raw[k]>Full-16){text(x,2,"CHECK");continue;}
          text(x,2,p.key[k].down?"DOWN":"UP");
          const int depth=menu.physical(p,k);
          bar(x,4,54,depth);
          if(p.ext.switchTravelUm[k]){
            const unsigned microns=p.cfg.travel(k,p.raw[k],p.ext.switchTravelUm[k]);
            snprintf(value,sizeof value,"%u.%03u MM",microns/1000,microns%1000);
          }else snprintf(value,sizeof value,"%d.%d %%",depth/10,depth%10);
          text(x,5,value);
        }
        foot="TURN KNOB TO EXIT";
        break;
      case Menu::Counts:
        for(int k=0;k<2;++k){
          snprintf(value,sizeof value,"K%d %lu",k+1,static_cast<unsigned long>(p.totalTaps[k]));
          text(3,2+2*k,value);
        }
        foot="K1 BACK  K2 CLEAR";
        break;
      case Menu::ConfirmCounts:line="CLEAR TAP COUNTS";foot="K1 CANCEL  K2 YES";break;
      case Menu::Info:
        line="XIAO RA4M1 PCB5";
        text(3,4,"FW " FP_FIRMWARE_VERSION);
        text(3,5,"USB FULL SPEED");
        foot="PRESS KEY TO EXIT";
        break;
      case Menu::Options:case Menu::AdjustOption:{
        static constexpr const char *options[]={"REPORT INTERVAL","RELEASE DELAY","OLED CONTRAST"};
        const unsigned f=menu.page==Menu::Options?Menu::choose(p.knob,Menu::OptionItems):menu.field;
        line=options[f];
        const unsigned picked=menu.page==Menu::Options?menu.optionValue(p,f):menu.draftOption(p);
        snprintf(value,sizeof value,"%u %s",picked,f==Menu::Contrast?"%":"MS");
        text(3,4,value);
        if(menu.page==Menu::AdjustOption)foot="K1 CANCEL  K2 SET";
        break;
      }
      case Menu::ConfirmImage:line="CLEAR SAVED PICTURE";foot="K1 CANCEL  K2 YES";break;
      case Menu::ConfirmReset:line="STAGE DEFAULTS";foot="K1 CANCEL  K2 YES";break;
      case Menu::ConfirmBoot:
        line="ENTER DFU MODE";
        text(3,4,"SAVED PROFILE KEPT");
        foot="K1 CANCEL  K2 YES";
        break;
      default:break;
    }
    if(line)text(3,2,line);
    if(menu.message&&((menu.page!=Menu::Rest&&menu.page!=Menu::Floor)||!menu.captureQueued))text(3,6,menu.message);
    text(3,7,foot);
  }
  void paint(const Pad &p,uint32_t ms,const LocalMenu *menu=nullptr) {
    memset(pix,0,sizeof pix);
    if(menu&&p.localMenu){
      animating=false;
      paintMenu(p,*menu,ms);
      renderedRevision=p.oledRevision;
      return;
    }
    const bool animated=animationVisible(p,ms);
    if(!animated)animating=false;
    const char *tags[]={"TMA","REBARY","ETWI_"};
    text(2,0,tags[p.cfg.v[11]]);
    text(80,0,p.editing?"TEST":p.ready?"FRIENDS":"SETUP");
    memset(pix+128,1,128);
    char buf[12];
    if (!p.ready || p.hasRest) {
      text(4,2,p.hasRest?"HOLD BOTH":"CALIBRATE",2);
      text(5,5,p.hasRest?"CAPTURE FULL PRESS":"OPEN FRIENDSPAD");
      if(!p.hasRest)text(5,7,"CONNECT OVER USB");
    } else if (dialVisible(p,ms)) {
      text(4,2,"DIAL",2);
      int pos=p.cfg.v[10]? Full-p.knob:p.knob;
      snprintf(buf,sizeof(buf),"%d%%",(pos*100+Full/2)/Full);
      text(75,2,buf,2);
      bar(3,5,122,pos*1000/Full);
      text(4,7,"PC VOLUME STEPS");
    } else if(p.ext.display==Graphic||animated){
      if(animated){
        const OledAnimation clip{p.ext.bitmap};
        if(!animating||renderedRevision!=p.oledRevision){
          animating=true;frameIndex=0;frameSince=ms;
        }else if(ms-frameSince>=frameDuration){
          frameIndex=frameIndex+1<clip.count()?frameIndex+1:0;
          frameSince=ms;
        }
        unsigned duration=frameDuration;
        if(!clip.draw(frameIndex,pix,duration))memset(pix,0,sizeof pix);
        frameDuration=duration;
      }else memcpy(pix,p.ext.bitmap,sizeof pix);
      text(p.ext.oledX,p.ext.oledY,p.ext.caption);
    } else if(p.ext.display==Text){
      text(p.ext.oledX,p.ext.oledY,p.ext.caption);
    } else if(p.ext.display==Counts){
      for(int i=0;i<2;++i){
        int x=4+65*i;
        text(x,2,label(p.cfg.v[4*i],buf));
        snprintf(buf,sizeof(buf),"%lu",static_cast<unsigned long>(p.totalTaps[i]));
        text(x,4,buf);
      }
      text(p.ext.oledX,p.ext.oledY,p.ext.caption);
    } else if(p.ext.display==Bars){
      bar(3,2,122,p.key[0].at);
      bar(3,4,122,p.key[1].at);
      text(p.ext.oledX,p.ext.oledY,p.ext.caption);
    } else {
      for(int i=0;i<2;++i) {
        int x=4+65*i;
        text(x,2,label(p.cfg.v[4*i],buf),2);
        if (p.key[i].down) for (int j=0;j<12;++j) pix[128*2+x+42+j]=0xff;
        bar(x,5,55,p.key[i].at);
        text(x,7,p.cfg.v[4*i+2]?"RT":"FIX");
        snprintf(buf,sizeof(buf),"%d%%",p.key[i].at/10);
        text(x+28,7,buf);
      }
    }
    if(p.ready&&!p.hasRest)widgets(p);
    renderedRevision=p.oledRevision;
  }
  void tick(const Pad &p,uint32_t ms,uint32_t us,const LocalMenu *menu=nullptr) {
    if (!addr || us-lastPart<480) return;
    lastPart=us;
    if (lastKnob<0) lastKnob=p.knob;
    if (distance(lastKnob,p.knob)>150) { lastKnob=p.knob; moved=touched=ms; }
    if (p.key[0].down || p.key[1].down || p.outputPaused() || wasEditing!=p.outputPaused()) touched=ms;
    wasEditing=p.outputPaused();
    int light=p.cfg.v[9];
    if(p.localMenu&&light<50)light=50;
    if (p.ext.dimSeconds && ms-touched>1000UL*p.ext.dimSeconds && light>7) light=7;
    if (p.cfg.v[8]!=flip || light!=contrast) {
      flip=p.cfg.v[8]; contrast=light;
      // PCB5 mounts the four-pin header toward the player.
      uint8_t opts[]={uint8_t(flip?0xa1:0xa0),uint8_t(flip?0xc8:0xc0),
                      0x81,uint8_t(light*255/100),uint8_t(light?0xaf:0xae)};
      if (!write(0,opts,sizeof(opts))) addr=0;
    }
    if (!addr || !light) return;
    const bool revisionChanged=renderedRevision!=p.oledRevision;
    const bool showAnimation=animationVisible(p,ms);
    const bool advance=animating&&ms-frameSince>=frameDuration;
    if((revisionChanged||!painted||ms-painted>=42||advance)&&
       (!animating||!showAnimation||!unsentStrips||revisionChanged)){
      paint(p,ms,menu);painted=ms;
      unsentStrips=0;
      if(animating)for(unsigned n=0;n<sizeof pix;n+=8)
        if(memcmp(pix+n,sent+n,8))++unsentStrips;
    }
    // Bound the bus work per scan to a single changed strip.
    for (int k=0;k<8;++k) {
      int n=cursor;
      cursor=(cursor+8)%1024;
      if (!memcmp(pix+n,sent+n,8)) continue;
      uint8_t tile[]={uint8_t(0xb0+(n>>7)),uint8_t(n&15),uint8_t(0x10+((n>>4)&7))};
      if (!write(0,tile,3) || !write(0x40,pix+n,8)) addr=0;
      else {
        memcpy(sent+n,pix+n,8);
        if(unsentStrips)--unsentStrips;
      }
      break;
    }
  }
};
} // namespace fp
