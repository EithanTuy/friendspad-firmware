#pragma once
#include <stdint.h>
#include <string.h>

namespace fp {
constexpr unsigned BitmapBytes=1024, MinimumFrameMs=64;

// Count, then little-endian duration and packet length for each frame.
// Length bit 15 marks a frame XORed against the first frame.
struct OledFrame {
  unsigned duration=0,length=0;
  bool delta=false;
  const uint8_t *packets=nullptr;
};
struct OledAnimation {
  const uint8_t *bytes;
  static unsigned le16(const uint8_t *p){return p[0]+256u*p[1];}
  unsigned count() const {return bytes[0];}
  bool read(unsigned &offset,OledFrame &frame) const {
    if(offset+4>BitmapBytes)return false;
    const unsigned length=le16(bytes+offset+2);
    frame={le16(bytes+offset),length&32767u,bool(length&32768u),bytes+offset+4};
    offset+=4+frame.length;
    return offset<=BitmapBytes&&frame.length&&frame.duration>=MinimumFrameMs;
  }
  static bool expand(const OledFrame &frame,uint8_t *bitmap){
    unsigned input=0,pixel=0;
    while(input<frame.length){
      const unsigned control=frame.packets[input++];
      const bool repeat=control>=128;
      const unsigned count=(control&127)+1;
      const unsigned size=repeat?1:count;
      if(count>BitmapBytes-pixel||size>frame.length-input)return false;
      const auto *source=frame.packets+input;
      if(bitmap){
        if(frame.delta){
          for(unsigned i=0;i<count;++i)bitmap[pixel+i]^=source[repeat?0:i];
        }else if(repeat)memset(bitmap+pixel,*source,count);
        else memcpy(bitmap+pixel,source,count);
      }
      input+=size;
      pixel+=count;
    }
    return pixel==BitmapBytes;
  }
  bool valid() const {
    if(count()<2)return false;
    unsigned offset=1;
    for(unsigned i=0;i<count();++i){
      OledFrame frame;
      if(!read(offset,frame)||(!i&&frame.delta)||!expand(frame,nullptr))return false;
    }
    for(;offset<BitmapBytes;++offset)if(bytes[offset])return false;
    return true;
  }
  bool draw(unsigned index,uint8_t *bitmap,unsigned &duration) const {
    if(index>=count())return false;
    unsigned offset=1;
    OledFrame first,selected;
    if(!read(offset,first)||first.delta)return false;
    selected=first;
    for(unsigned i=0;i<index;++i)if(!read(offset,selected))return false;
    duration=selected.duration;
    return (!selected.delta||expand(first,bitmap))&&expand(selected,bitmap);
  }
};
}
