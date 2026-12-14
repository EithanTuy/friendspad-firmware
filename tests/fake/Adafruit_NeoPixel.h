#pragma once
#include <stdint.h>

constexpr unsigned RGB_BUILTIN=0, PIN_RGB_EN=1, NEO_GRB=2, NEO_KHZ800=4;
constexpr unsigned OUTPUT=1, LOW=0, HIGH=1;
inline void pinMode(unsigned,unsigned) {}
inline void digitalWrite(unsigned,unsigned) {}

struct Adafruit_NeoPixel {
  uint32_t color=0;
  unsigned shows=0;
  Adafruit_NeoPixel(unsigned,unsigned,unsigned) {}
  void begin() {}
  static uint32_t Color(unsigned red,unsigned green,unsigned blue){
    return (uint32_t(red)<<16)|(uint32_t(green)<<8)|blue;
  }
  void setPixelColor(unsigned,uint32_t rgb){color=rgb;}
  void show(){++shows;}
};
