#pragma once
#include <stdint.h>
#include <string.h>

namespace fp {
struct ScriptHeap {
  static constexpr unsigned Capacity=384;
  static constexpr unsigned AddressStride=512, OffsetMask=AddressStride-1, Slots=12;
  struct Block {
    const void *owner=nullptr;
    uint16_t location=0,length=0; // Allocation offset and seven generation bits.
    unsigned offset() const {return location&OffsetMask;}
    unsigned generation() const {return location/AddressStride;}
    void release(){owner=nullptr;length=0;}
  } blocks[Slots];
  uint8_t bytes[Capacity]={};

  void clear(){for(auto &block:blocks)block.release();}
  void releaseOwned(const void *owner){
    for(auto &block:blocks)if(block.owner==owner)block.release();
  }
  static uint32_t address(unsigned slot,const Block &block){
    return (16u*block.generation()+slot+1)*AddressStride;
  }
  void free(uint32_t address,const void *owner){
    const auto slot=(address/AddressStride)%16;
    if(!slot||slot>Slots)return;
    auto &block=blocks[slot-1];
    if(block.owner==owner&&address==ScriptHeap::address(slot-1,block))block.release();
  }
  uint32_t allocate(uint32_t length,const void *owner){
    if(!length||length>Capacity)return 0;
    unsigned slot=0;
    while(slot<Slots&&blocks[slot].owner)++slot;
    if(slot==Slots)return 0;
    for(unsigned offset=0;offset+length<=Capacity;){
      unsigned next=offset;
      for(const auto &block:blocks){
        const unsigned start=block.offset(),end=start+block.length;
        if(block.owner&&start<offset+length&&offset<end&&end>next)next=end;
      }
      if(next!=offset){offset=next;continue;}
      auto &block=blocks[slot];
      const unsigned generation=(block.generation()+1)%128;
      block={owner,uint16_t(offset+generation*AddressStride),uint16_t(length)};
      memset(bytes+offset,0,length);
      return address(slot,block);
    }
    return 0;
  }
  int locate(uint32_t address,unsigned width) const {
    const auto slot=(address/AddressStride)%16;
    if(!slot||slot>Slots)return -1;
    const auto &block=blocks[slot-1];
    const unsigned offset=address&OffsetMask;
    if(!block.owner||address-offset!=ScriptHeap::address(slot-1,block)||offset+width>block.length)return -1;
    return int(block.offset()+offset);
  }
  uint32_t read(uint32_t address,unsigned width) const {
    const int start=locate(address,width);
    if(start<0)return 0;
    uint32_t value=0;
    for(unsigned byte=0;byte<width;++byte)value|=uint32_t(bytes[start+byte])<<(8*byte);
    return value;
  }
  void write(uint32_t address,unsigned width,uint32_t value){
    const int start=locate(address,width);
    if(start<0)return;
    for(unsigned byte=0;byte<width;++byte)bytes[start+byte]=uint8_t(value>>(8*byte));
  }
};
}
