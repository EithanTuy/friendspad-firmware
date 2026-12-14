#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>

namespace fp {
struct OneShot {
  enum Stage : uint8_t { Empty, Input, Prepared, Armed, Typing, WaitForRelease, WebRelease };
  enum WebOutput : uint8_t { WebIdle, WebWait, WebReport };
  enum WebStep : uint8_t { WebNeutral, WebOpen, WebOpenRelease, WebSelect, WebSelectRelease, WebAddress };
  static constexpr unsigned Max=96;
  static_assert(2*Max+WebAddress+1<=UINT8_MAX,"Web report phases must fit in one byte.");
  Stage stage=Empty;
  uint8_t strokes[2*Max]={};
  unsigned bytes=0, planned=0, key=0;
  uint32_t expiry=0, start=0;
  bool azerty=false;
  bool windows=false;
  uint8_t webStep=0;

  void clearBytes(){
    volatile uint8_t *dest=strokes;
    for(unsigned i=0;i<sizeof strokes;++i)dest[i]=0;
    bytes=planned=0;
  }
  void clear(){
    clearBytes();
    stage=Empty; expiry=start=0; key=0;
    azerty=windows=false;webStep=0;
  }
  bool expired(uint32_t ms) const {
    return stage!=Empty&&stage!=WaitForRelease&&stage!=WebRelease&&int32_t(ms-expiry)>=0;
  }
  bool begin(unsigned side,unsigned count,unsigned ttl,uint32_t ms,bool french=false,bool web=false){
    clear();
    if(side>1||!count||count>Max||ttl<2||ttl>120)return false;
    key=side;planned=web?count:count*2;expiry=ms+1000*ttl;stage=Input;azerty=french;windows=web;
    return true;
  }
  bool accepts(unsigned usage,unsigned modifiers) const {
    if(modifiers==1)return usage==15; // Ctrl+L for a browser address.
    if(azerty&&modifiers==64)return usage==8||(usage>=31&&usage<=39)||usage==45||usage==46||usage==48;
    if(modifiers!=0&&modifiers!=2)return false;
    return (usage>=4&&usage<=56)||(azerty&&usage==100);
  }
  static bool digit(unsigned c){return c>='0'&&c<='9';}
  static bool letter(unsigned c){return (c|32u)>='a'&&(c|32u)<='z';}
  static bool webStroke(unsigned c,bool french,uint8_t &usage,uint8_t &mods){
    mods=0;
    if(letter(c)){
      const unsigned lower=c|32u;
      usage=4+lower-'a';mods=c==lower?0:2;
      if(french){
        switch(lower){
          case 'a':usage=20;break;
          case 'm':usage=51;break;
          case 'q':usage=4;break;
          case 'w':usage=29;break;
          case 'z':usage=26;break;
        }
      }
      return true;
    }
    if(digit(c)){usage=c=='0'?39:29+c-'0';mods=french?2:0;return true;}
    static constexpr char punctuation[]="-_.:/?#=+";
    static constexpr uint8_t us[][2]={{45,0},{45,2},{55,0},{51,2},{56,0},{56,2},{32,2},{46,0},{46,2}};
    static constexpr uint8_t fr[][2]={{35,0},{37,0},{54,2},{55,0},{55,2},{16,2},{32,64},{46,0},{46,2}};
    for(unsigned i=0;i<sizeof punctuation-1;++i)if(c==unsigned(punctuation[i])){
      const auto &stroke=french?fr[i]:us[i];
      usage=stroke[0];mods=stroke[1];return true;
    }
    return false;
  }
  bool validWeb() const {
    if(bytes<=8||memcmp(strokes,"https://",8)||!(letter(strokes[8])||digit(strokes[8])))return false;
    for(unsigned offset=8;offset<bytes;++offset){
      uint8_t usage,mods;
      if(!webStroke(strokes[offset],azerty,usage,mods))return false;
    }
    unsigned i=9;
    while(i<bytes&&(letter(strokes[i])||digit(strokes[i])||strokes[i]=='.'||strokes[i]=='-'))++i;
    if(i<bytes&&strokes[i]==':'){
      const unsigned first=++i;
      unsigned port=0;
      while(i<bytes&&digit(strokes[i])){
        port=port*10+strokes[i++]-'0';
        if(port>65535||i-first>5)return false;
      }
      if(i==first)return false;
    }
    return i==bytes||strokes[i]=='/'||strokes[i]=='?'||strokes[i]=='#';
  }
  void adjustCapsLock(uint8_t report[8]) const {
    if(report[0]&~2u)return;
    const unsigned key=report[2];
    // Legacy French Caps Lock also swaps the digit and punctuation shift levels.
    const bool toggles=azerty?((key>=4&&key<=39)||(key>=45&&key<=56&&key!=53)):(key>=4&&key<=29);
    if(toggles)report[0]^=2;
  }
  bool end(uint32_t ms) {
    if(stage!=Input||bytes!=planned||expired(ms)||(windows&&!validWeb())){clear();return false;}
    stage=Prepared;
    return true;
  }
  void arm(uint32_t ms) {
    if(stage!=Prepared||expired(ms)){clear();return;}
    stage=Armed;
  }
  bool output(unsigned mask,uint32_t ms,uint8_t report[8]) {
    if(windows)return false;
    const unsigned chosen=1u<<key;
    if(expired(ms)){
      const bool wasTyping=stage==Typing;
      if(wasTyping&&(mask&chosen)){
        clearBytes();
        stage=WaitForRelease;
      }else clear();
      if(wasTyping){memset(report,0,8);return true;}
      return false;
    }
    if(stage==Armed){
      if(mask!=chosen)return false;
      stage=Typing;start=ms;
    }
    if(stage==Typing){
      const unsigned elapsed=ms-start, offset=(elapsed/32)*2;
      memset(report,0,8);
      if(offset>=bytes){
        clearBytes();
        stage=WaitForRelease;
      }else if(elapsed%32<19){
        report[0]=strokes[offset+1];
        report[2]=strokes[offset];
      }
      return true;
    }
    if(stage==WaitForRelease) {
      memset(report,0,8);
      if(!(mask&chosen))clear();
      return true;
    }
    return false;
  }
  WebOutput webOutput(unsigned mask,uint32_t ms,uint8_t report[8]){
    if(!windows)return WebIdle;
    if(expired(ms)){
      if(stage!=Typing){clear();return WebIdle;}
      clearBytes();stage=WebRelease;
    }
    if(stage==WaitForRelease){if(!mask)clear();return WebWait;}
    if(stage==Armed){
      if(mask!=(1u<<key))return WebIdle;
      stage=Typing;start=ms;
    }
    if(stage==WebRelease)return WebReport;
    if(stage!=Typing)return WebIdle;
    if(int32_t(ms-start)<0)return WebWait;
    if(webStep==WebOpen){report[0]=8;report[2]=21;} // Win+R
    else if(webStep==WebSelect){report[0]=1;report[2]=4;} // Select the Run history entry.
    else if(webStep>=WebAddress&&(webStep&1)){
      const unsigned character=(webStep-WebAddress)/2;
      if(character==bytes)report[2]=40;
      else webStroke(strokes[character],azerty,report[2],report[0]);
    }
    return WebReport;
  }
  void webSent(uint32_t ms){
    if(stage==WebRelease||webStep==WebAddress+1+2*bytes){clearBytes();stage=WaitForRelease;return;}
    start=ms+(webStep==WebOpenRelease?500:(webStep&1)?19:13);
    ++webStep;
  }
};
}
