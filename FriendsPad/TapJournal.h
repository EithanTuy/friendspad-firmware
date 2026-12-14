#pragma once
#include "PadCore.h"

namespace fp {
struct TapRecord {
  static constexpr uint32_t Signature=0x46504354;
  uint32_t signature, sequence, totals[2], crc;
  uint32_t checksum() const {
    // An erased CRC cannot commit a row, even if its payload is complete.
    return crc32(reinterpret_cast<const uint8_t*>(this),offsetof(TapRecord,crc))&0x7fffffffu;
  }
  bool valid() const {return signature==Signature&&crc==checksum();}
  bool blank() const {
    return signature==UINT32_MAX&&sequence==UINT32_MAX&&totals[0]==UINT32_MAX&&totals[1]==UINT32_MAX&&crc==UINT32_MAX;
  }
};
static_assert(sizeof(TapRecord)==20,"Changed tap checkpoint layout");

struct TapJournal {
  static constexpr unsigned BankBytes=1024, LegacyPrefix=64, Banks=2;
  static constexpr unsigned Slots=(BankBytes-LegacyPrefix)/sizeof(TapRecord);
  static_assert(sizeof(Record)<=LegacyPrefix&&LegacyPrefix+Slots*sizeof(TapRecord)==BankBytes,
                "Counter slots must remain inside the existing legacy blocks");
  uint32_t sequence=0, saved[2]={};
  uint8_t next[Banks]={};
  int8_t active=-1;
  bool loaded=false;

  static unsigned address(unsigned bank,unsigned slot){return bank*BankBytes+LegacyPrefix+slot*sizeof(TapRecord);}
  bool changed(const uint32_t *totals) const {return saved[0]!=totals[0]||saved[1]!=totals[1];}
  bool needsErase() const {return next[0]>=Slots&&next[1]>=Slots;}

  template<class Flash> bool load(Flash &flash){
    *this=TapJournal{};
    for(unsigned bank=0;bank<Banks;++bank)for(unsigned slot=0;slot<Slots;++slot){
      TapRecord record;
      if(!flash.read(address(bank,slot),&record,sizeof record))return false;
      if(!record.blank())next[bank]=slot+1;
      if(record.valid()&&(active<0||int32_t(record.sequence-sequence)>0)){
        active=bank;sequence=record.sequence;
        saved[0]=record.totals[0];saved[1]=record.totals[1];
      }
    }
    loaded=true;
    return true;
  }
  template<class Flash> bool save(Flash &flash,const uint32_t *totals){
    if(!loaded&&!load(flash))return false;
    if(!changed(totals))return true;
    unsigned bank=active<0?0:unsigned(active);
    if(next[bank]>=Slots)bank^=1;
    if(next[bank]>=Slots){
      if(!flash.recycle(bank))return false;
      for(unsigned slot=0;slot<Slots;++slot){
        TapRecord erased;
        if(!flash.read(address(bank,slot),&erased,sizeof erased)||!erased.blank())return false;
      }
      next[bank]=0;
    }
    const unsigned slot=address(bank,next[bank]++);
    TapRecord record{TapRecord::Signature,sequence+1,{totals[0],totals[1]},0};
    record.crc=record.checksum();
    // A torn payload leaves the CRC erased. Never retry at the same location.
    constexpr unsigned payload=offsetof(TapRecord,crc);
    if(flash.program(slot,&record,payload))flash.program(slot+payload,&record.crc,sizeof record.crc);
    TapRecord check;
    if(!flash.read(slot,&check,sizeof check)){loaded=false;return false;}
    if(memcmp(&check,&record,sizeof record))return false;
    active=bank;sequence=record.sequence;
    saved[0]=record.totals[0];saved[1]=record.totals[1];
    return true;
  }
};

struct TapSchedule {
  static constexpr uint32_t Interval=2500, Quiet=1500, EraseQuiet=6000;
  uint32_t lastAttempt=0,lastInput=0;
  bool due(uint32_t now,bool busy,bool needsErase,bool paused){
    if(busy){lastInput=now;return false;}
    const uint32_t quiet=needsErase&&!paused?EraseQuiet:Quiet;
    return now-lastInput>=quiet&&now-lastAttempt>=Interval;
  }
};

template<class Flash,class Preserve> bool recycleTapBank(Flash &flash,unsigned bank,Preserve preserve){
  if(bank>=TapJournal::Banks)return false;
  const unsigned address=bank*TapJournal::BankBytes;
  Record original,other;
  if(!flash.read(address,&original,sizeof original)||
     !flash.read((bank^1)*TapJournal::BankBytes,&other,sizeof other))return false;
  if(original.valid()&&(!other.valid()||int32_t(original.sequence-other.sequence)>0)&&!preserve())return false;
  if(!flash.erase(address,TapJournal::BankBytes))return false;
  if(!original.valid())return true;
  flash.program(address,&original,sizeof original);
  Record restored;
  return flash.read(address,&restored,sizeof restored)&&!memcmp(&original,&restored,sizeof original);
}
}
