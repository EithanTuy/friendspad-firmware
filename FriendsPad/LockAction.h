#pragma once
#include "Advanced.h"

namespace fp {

// A lock press is issued once, then checked against the host's LED report.
// Rollback only touches locks whose changes were confirmed by the host.
struct LockAction {
  enum Stage : uint8_t { Idle, Neutral, Select, ReleaseLock, Confirm, Lead, Press, ReleaseShortcut };
  enum Pass : uint8_t { Before, After, Rollback };
  Action mapping;
  Stage stage=Idle;
  Pass pass=Before;
  LockResult result=LockUnused;
  uint32_t since=0;
  uint8_t initial=UnknownLocks, remaining=0, changed=0, awaiting=0;
  bool expected=false;

  bool active() const {return stage!=Idle;}
  void start(const Action &action,uint32_t ms) {
    *this=LockAction{};
    mapping=action;
    stage=Neutral;remaining=7;since=ms;
  }
  void startStatus(uint8_t target,uint32_t ms){
    Action action;
    for(unsigned bit=0;bit<3;++bit)action.extraCode|=((target&(1u<<bit))?1u:2u)<<(2*bit);
    start(action,ms);
  }
  void rollback(uint32_t ms) {
    pass=Rollback;
    remaining=changed;
    stage=Neutral;since=ms;
  }
  void cancel(uint32_t ms) {
    if(!active()||result!=LockUnused)return;
    result=LockCancelled;
    if(stage!=ReleaseLock&&stage!=Confirm)rollback(ms);
  }

  template<class Send> bool tick(uint32_t ms,uint8_t host,Send send) {
    static constexpr uint8_t usages[]={83,57,71}; // Num Lock, Caps Lock, Scroll Lock.
    switch(stage){
      case Idle:return false;
      case Neutral:
        if(!send(0,0))return false;
        stage=Select;since=ms;
        return true;
      case Select:{
        if(initial==UnknownLocks&&host!=UnknownLocks)initial=host;
        const unsigned policies=pass==Before?mapping.extraCode:mapping.extraMods;
        if(host==UnknownLocks&&(pass==Rollback?remaining!=0:mapping.extraCode||mapping.extraMods)){
          if(ms-since>=500){if(result==LockUnused)result=LockUnavailable;stage=Idle;}
          return false;
        }
        for(unsigned index=0;index<3;++index){
          const unsigned bit=1u<<index;
          if(!(remaining&bit))continue;
          const unsigned policy=pass==Rollback?3:(policies>>(2*index))&3;
          const bool target=policy==1||(policy==3&&(pass==Before?!(host&bit):bool(initial&bit)));
          if(policy&&target!=bool(host&bit)){
            if(!send(usages[index],0))return false;
            remaining&=~bit;
            awaiting=bit;expected=target;
            stage=ReleaseLock;since=ms;
            return true;
          }
          remaining&=~bit;
        }
        if(pass==Before){
          if(mapping.code||mapping.mods){stage=Lead;return false;}
          pass=After;remaining=7;since=ms;
        }else{
          if(result==LockUnused)result=LockCompleted;
          stage=Idle;
        }
        return false;
      }
      case ReleaseLock:
        if(ms-since<24||!send(0,0))return false;
        stage=Confirm;since=ms;
        return true;
      case Confirm:
        if(host!=UnknownLocks&&bool(host&awaiting)==expected){
          if(pass!=Rollback)changed|=awaiting;
          if(result==LockCancelled&&pass!=Rollback)rollback(ms);
          else {stage=Select;since=ms;}
        }else if(ms-since>=400){
          if(pass==Rollback){stage=Select;since=ms;}
          else {if(result==LockUnused)result=LockUnconfirmed;rollback(ms);}
        }
        return false;
      case Lead:
        if(mapping.code&&mapping.mods){
          if(!send(0,mapping.mods))return false;
          stage=Press;since=ms;
          return true;
        }
        if(!send(mapping.code,mapping.mods))return false;
        stage=ReleaseShortcut;since=ms;
        return true;
      case Press:
        if(ms-since<20||!send(mapping.code,mapping.mods))return false;
        stage=ReleaseShortcut;since=ms;
        return true;
      case ReleaseShortcut:
        if(ms-since<32||!send(0,0))return false;
        pass=After;remaining=7;
        stage=Select;since=ms;
        return true;
    }
    return false;
  }
};

} // namespace fp
