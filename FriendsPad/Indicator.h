#pragma once
#include <Adafruit_NeoPixel.h>
#include "PadCore.h"

namespace fp {
// The RA4M1 has one built-in RGB pixel on the module. The carrier has no RGB strip.
struct Indicator {
  Adafruit_NeoPixel pixel{1,RGB_BUILTIN,NEO_GRB+NEO_KHZ800};
  bool powered=false;
  uint32_t last=0,previous=0xffffffffu;
  void begin(){
    pinMode(PIN_RGB_EN,OUTPUT);
    digitalWrite(PIN_RGB_EN,LOW);
    pixel.begin();
  }
  void tick(const Pad &p,uint32_t ms) {
    if(ms-last<22)return;
    last=ms;
    const Extended &e=p.playbackProfile();
    const bool scripted=p.scriptLight!=NoScriptLight;
    if(!scripted&&!e.ledMode){
      if(powered){digitalWrite(PIN_RGB_EN,LOW);powered=false;previous=0xffffffffu;}
      return;
    }
    if(!powered){
      digitalWrite(PIN_RGB_EN,HIGH);powered=true;
      return;
    }
    unsigned level=e.ledLevel;
    uint32_t rgb=p.scriptLight;
    if(!scripted){
      rgb=(uint32_t(e.ledR)<<16)|(uint32_t(e.ledG)<<8)|e.ledB;
      if(e.ledMode==2 && !(p.key[0].down||p.key[1].down))level/=12;
      if(e.ledMode==3){
        unsigned period=350+30*(101-e.ledRate);
        unsigned phase=ms%period*510/period;
        if(phase>255)phase=510-phase;
        level=level*phase*phase/(255u*255u);
      }
      if(e.ledMode==4 && !(p.key[0].down && p.key[1].down && p.socdMode(p.playLayer)))level/=10;
    }
    const uint32_t color=pixel.Color((rgb>>16&255u)*level/255,(rgb>>8&255u)*level/255,(rgb&255u)*level/255);
    if(color!=previous){
      previous=color;
      pixel.setPixelColor(0,color);
      pixel.show();
    }
  }
};
}
