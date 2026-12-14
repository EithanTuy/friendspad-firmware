#pragma once
#include <stdint.h>
#include <string.h>
#include <assert.h>
struct TestWire {
  int display=0x3d, address=0, used=0, writes=0;
  unsigned speed=0;
  uint8_t payload[32]={};
  void begin() {}
  void setClock(unsigned hz){speed=hz;}
  void beginTransmission(uint8_t addr){address=addr;used=0;}
  void write(uint8_t v){assert(used<32);payload[used++]=v;}
  void write(const uint8_t *p,int n){assert(used+n<=32);memcpy(payload+used,p,n);used+=n;}
  int endTransmission(){++writes;return address==display?0:2;}
} Wire;
