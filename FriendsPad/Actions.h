#pragma once
#include "PadCore.h"
#include "ScriptHeap.h"
#include <stdlib.h>

namespace fp {
enum MouseAxis : unsigned { MouseX, MouseY, MouseWheel, MousePan, MouseAxes };
enum ReportRequest : uint8_t { NoReportRequest, KeyboardReports, ChangedReports, AllReports };
struct HidState {
  uint8_t keys[8]={};
  uint16_t media=0;
  uint8_t buttons=0;
  int motion[MouseAxes]={};
  int8_t sayoMotion[MousePan]={};
  uint8_t gamepad[GamepadButtonBytes]={};
  int8_t axes[GamepadAxes]={};
  uint8_t mappedAxes=0;
  int hatX=0,hatY=0;
  bool absolute=false,scriptAbsolute=false;
  uint16_t absoluteX=0,absoluteY=0;
  uint8_t absoluteButtons=0;
  bool composing=false;
  uint8_t textKey=0,textMods=0;
  bool requestsLocks=false;
  Action lockMapping;
  uint8_t scriptLocks=UnknownLocks;
  bool radialButton=false;
  ReportRequest reportRequest=NoReportRequest;
  int radialSteps=0;
  // Each Hall key can cross two stages with four commands at each stage.
  uint8_t deviceActions[16]={}, deviceCount=0;
  void deviceCommand(uint8_t command){
    if(deviceCount<sizeof(deviceActions))deviceActions[deviceCount++]=command;
  }
  void key(unsigned u,unsigned modifiers) {
    keys[0]|=modifiers;
    if(!u)return;
    if(u>=224){keys[0]|=1u<<(u-224);return;}
    for(int index=2;index<8;++index){
      if(keys[index]==u)return;
      if(!keys[index]){keys[index]=u;return;}
    }
  }
  void textReport(){
    if(!composing)return;
    memset(keys,0,sizeof(keys));
    key(textKey,textMods);
  }
  void button(unsigned code) {
    const unsigned bit=code-1;
    gamepad[bit/8]|=1u<<(bit%8);
  }
  void axis(unsigned target,int position) {
    const unsigned bit=1u<<target;
    const int previous=(mappedAxes&bit)?axes[target]:0;
    axes[target]=limit(previous+position,-127,127);
    mappedAxes|=bit;
  }
  void hatDirection(unsigned code) {
    static constexpr int8_t vectors[8][2]={{0,-1},{1,-1},{1,0},{1,1},{0,1},{-1,1},{-1,0},{-1,-1}};
    hatX+=vectors[code-1][0];hatY+=vectors[code-1][1];
  }
  uint8_t hat() const {
    static constexpr uint8_t codes[3][3]={{8,1,2},{7,0,3},{6,5,4}};
    return codes[1+limit(hatY,-1,1)][1+limit(hatX,-1,1)];
  }
};
struct BoundOutput {
  bool moved=false;
  uint32_t lastMove=0;
  void emit(unsigned kind,unsigned value,const uint8_t *codes,uint32_t ms,HidState &out){
    switch(kind){
      case DksKeyboard:
        out.keys[0]|=value;
        for(unsigned i=0;i<3;++i)if(codes[i])out.key(codes[i],0);
        break;
      case DksMedia:if(!out.media)out.media=MediaUsages[value];break;
      case DksGamepad:out.button(value);break;
      case DksMouse:
        out.buttons|=value;
        if(!moved||ms-lastMove>=50){
          moved=true;
          lastMove=ms;
          out.motion[MouseX]+=signedDelta(codes[0]);
          out.motion[MouseY]-=signedDelta(codes[1]);
          out.motion[MouseWheel]+=signedDelta(codes[2]);
        }
        break;
    }
  }
};
struct KeyboardPattern {
  enum MediaPhase : uint8_t { MediaWaiting, MediaPressed, MediaGap };
  uint32_t since=0;
  uint8_t stage=0,index=0,queued=0;
  bool active=false,released=false,queuedRelease=false;

  void startMedia(unsigned count,uint32_t ms){
    if(active){
      if(queued<255)++queued;
      return;
    }
    *this=KeyboardPattern{};
    active=true;index=count;since=ms;
  }
  bool mediaReady(unsigned count,uint32_t ms){
    if(stage==MediaPressed)return ms-since>=30;
    if(stage==MediaWaiting)return true;
    if(ms-since<20)return false;
    if(index)return true;
    if(!queued){active=false;return false;}
    --queued;index=count;
    return true;
  }
  void mediaSent(uint32_t ms){
    if(stage==MediaPressed){--index;stage=MediaGap;}
    else stage=MediaPressed;
    since=ms;
  }

  void start(unsigned mode,uint32_t ms){
    if(active&&(mode==TwoStep||mode==TimedShortcut)){
      if(queued!=255){++queued;queuedRelease=false;}
      return;
    }
    *this=KeyboardPattern{};
    active=true;since=ms;
  }
  void recordRelease(bool down){
    if(!down){released=true;if(queued)queuedRelease=true;}
  }
  void advanceQueue(uint32_t ms){
    const unsigned pending=queued;
    const bool up=queuedRelease;
    *this=KeyboardPattern{};
    if(pending){
      queued=pending-1;
      queuedRelease=up;
      active=true;released=queued||up;since=ms;
    }
  }
  void timedShortcut(const Action &a,bool down,uint32_t ms,unsigned reportDelay,HidState &out){
    enum : uint8_t { Lead, Pressed, Gap };
    recordRelease(down);
    if(stage==Gap){
      if(ms-since<reportDelay)return;
      advanceQueue(ms);
      if(!active)return;
    }
    if(stage==Lead){
      if(a.code&&a.mods&&ms-since<20){out.key(0,a.mods);return;}
      stage=Pressed;since=ms;
    }
    if(released&&ms-since>=20){stage=Gap;since=ms;return;}
    out.key(a.code,a.mods);
  }
  void twoStep(const Action &a,bool down,uint32_t ms,HidState &out){
    recordRelease(down);
    const unsigned age=ms-since;
    if((stage==0||stage==3)&&age>=20){++stage;since=ms;}
    else if(stage==1&&age>=30){stage=2;since=ms;}
    else if(stage==2&&released){stage=3;since=ms;}
    else if(stage==4&&age>=30){
      advanceQueue(ms);
      return;
    }
    if(stage<2)out.key(stage==1?a.mods:0,a.code);
    if(stage>=3)out.key(stage==4?a.extraMods:0,a.extraCode);
  }
  void tick(const Action &a,bool down,uint32_t ms,unsigned reportDelay,HidState &out){
    if(!active)return;
    if(a.mode==TwoStep){twoStep(a,down,ms,out);return;}
    if(a.mode==TimedShortcut){timedShortcut(a,down,ms,reportDelay,out);return;}
    const unsigned gap=reportDelay>2?reportDelay:2;
    const uint8_t input[]={a.code,a.mods,a.extraCode,a.extraMods};
    uint8_t keys[4]={};
    unsigned count=0;
    const unsigned first=a.mode==ShortcutSeries?1:0;
    const unsigned end=a.mode==CyclingKeys?3:4;
    for(unsigned i=first;i<end;++i)if(input[i])keys[count++]=input[i];
    const unsigned age=ms-since;
    if(a.mode==OrderedKeys){
      if(index+1u<count&&age>=gap){++index;since=ms;}
      else if(index+1u>=count&&!down&&age>=20)active=false;
      if(active)for(unsigned i=0;i<count&&i<=index;++i)out.key(keys[i],0);
    }else if(a.mode==CyclingKeys){
      if(!down||!count){active=false;return;}
      unsigned period=6u*(a.extraMods?a.extraMods:1);
      if(period<2*gap)period=2*gap;
      if(!stage&&age>=period-gap){stage=1;since=ms;}
      else if(stage&&age>=gap){stage=0;index=(index+1)%count;since=ms;}
      if(!stage)out.key(keys[index],0);
    }else if(a.mode==ShortcutSeries){
      if(stage==0&&age>=20){stage=1;since=ms;}
      else if(stage==1&&age>=30){stage=2;since=ms;}
      else if(stage==2&&age>=20){
        if(index+1u>=count){active=false;return;}
        ++index;stage=1;since=ms;
      }
      out.key(stage==1&&count?keys[index]:0,a.code);
    }
  }
};
struct RunningKey {
  Action action;
  KeyboardPattern keyboard;
  uint32_t since=0;
  uint32_t lastRelative=0,nextAxisMove=0;
  uint32_t shallowUp=0, deepUp=0;
  uint8_t layer=0;
  bool down=false, tap=false, held=false, deeper=false,numOn=false;
  bool axisMoving=false,shallowPulse=false,deepPulse=false;
};
struct ScriptArguments {
  uint8_t value[4]={};
};
struct RegisterText {
  uint32_t remaining=0, place=0;
  bool minus=false;
  void start(uint32_t value,bool signedValue){
    minus=signedValue&&(value&0x80000000u);
    remaining=minus?0u-value:value;
    place=1;
    while(remaining/place>=10)place*=10;
  }
  uint8_t usage() const {
    if(minus)return 45;
    const unsigned digit=remaining/place;
    return digit?29+digit:39;
  }
  void advance(){
    if(minus){minus=false;return;}
    remaining%=place;
    place/=10;
  }
};
struct SequencePlayer;
struct ScriptThreads;
struct ScriptLight {
  const SequencePlayer *owner=nullptr;
  uint32_t color=NoScriptLight;
  void show(const SequencePlayer *player,uint32_t rgb){
    owner=player;
    color=rgb&0xffffffu;
  }
  void release(const SequencePlayer *player){
    if(owner==player)*this=ScriptLight{};
  }
};
struct ScriptGlobals {
  static constexpr unsigned Capacity=RegisterLimit-GlobalFirst;
  uint32_t values[Capacity]={};
  unsigned count=Capacity;
  uint32_t randomState=0;
  ScriptHeap heap;
  RegisterText number;
  ScriptLight light;
  ScriptThreads *threads=nullptr;
  void reset(){
    memset(values,0,sizeof values);
    count=Capacity;
    randomState=0;
    heap.clear();
    number=RegisterText{};
    light=ScriptLight{};
  }
  uint32_t nextRandom(){
    uint32_t value=randomState?randomState:0x6d2b79f5u;
    value^=value<<13;
    value^=value>>17;
    value^=value<<5;
    return randomState=value;
  }

  uint32_t read(unsigned address) const {
    if(address==GlobalSize)return count;
    const unsigned index=address-GlobalFirst;
    return index<count?values[index]:0;
  }
  void write(unsigned address,uint32_t value){
    if(address==GlobalSize){
      if(value<4||value>Capacity)return;
      for(unsigned i=value;i<count;++i)values[i]=0;
      count=value;
      return;
    }
    const unsigned index=address-GlobalFirst;
    if(index<count)values[index]=value;
  }
};
struct ScriptKeyboard {
  uint8_t &baseLayer;
  int8_t heldLayer;
  uint8_t lockTarget=UnknownLocks;
  // Apply requests after the current interpreter calls return.
  uint8_t starts=0,stops=0,startLayers=0,active=0;
  uint8_t layer() const {return heldLayer>=0?uint8_t(heldLayer):baseLayer;}
  void startKeys(uint8_t keys) {
    keys&=~(active&~stops);
    starts|=keys;
    if(layer())startLayers|=keys;
    else startLayers&=~keys;
  }
  void stopKeys(uint8_t keys) {
    stops|=keys;
    starts&=~keys;
  }
};
struct ScriptInput {
  uint32_t presses=0;
  bool down=false;
  uint8_t locks=UnknownLocks;
  ScriptGlobals *globals=nullptr;
  bool reportsPending=false;
  const Extended *profile=nullptr;
  ScriptKeyboard *keyboard=nullptr;
  bool mayWriteLocks=true;
  const Pad *sensors=nullptr;
  unsigned physicalKey=0;
  const SequencePlayer *threadRoot=nullptr;
  unsigned threadDepth=0;
};
struct SequencePlayer {
  static_assert(SeqCount<=4&&SeqSteps<256,"Program coordinates must fit the player and stack fields.");
  int8_t id=-1; // Binding that started the player.
  uint8_t index=0, stackSize=0;
  uint8_t slot:2, axisMask:6;
  uint32_t phase=0;
  uint8_t pressed[6]={}, modifiers=0, buttons=0, media=0;
  uint8_t controller[GamepadButtonBytes]={};
  int8_t axisPositions[GamepadAxes]={};
  uint8_t textPhase=IdleText;
  uint8_t repetitions[SeqSteps]={};
  uint32_t registers[TriggerIO]={}, firstPresses=0;
  ScriptArguments arguments, initialArguments;
  uint32_t stack[16]={}, stackSlots=0, operand=0;
  uint8_t selectedLed=0;
  bool released:1,entered:1,dialButton:1,carry:1,different:1,compared:1,jog:1;
  static constexpr uint8_t IdleText=255;
  static_assert(GamepadAxes<=6,"The player axis mask uses six bits.");

  SequencePlayer():slot(0),axisMask(0),released(false),entered(false),dialButton(false),
                   carry(false),different(false),compared(false),jog(false) {}

  void stop(ScriptGlobals *globals);
  void start(unsigned sequence,uint32_t ms,uint32_t presses=0,const ScriptArguments &args={},
             ScriptGlobals *globals=nullptr,unsigned physicalKey=0) {
    stop(globals);
    *this=SequencePlayer{};
    id=slot=sequence;phase=ms;firstPresses=presses;
    arguments=initialArguments=args;
    selectedLed=physicalKey;
  }
  void trigger(const Extended &ext,unsigned sequence,uint32_t ms,uint32_t presses=0,const ScriptArguments &args={},
               ScriptGlobals *globals=nullptr,unsigned physicalKey=0) {
    const Step &first=ext.step(sequence,0);
    if(id==int(sequence)){
      if(jog)return;
      if(first.key==ScriptMode){
        if(first.mods==1){stop(globals);return;}
        if(first.mods==3)return;
      }
    }
    start(sequence,ms,presses,args,globals,physicalKey);
  }
  bool composing() const {return id>=0&&textPhase!=IdleText;}
  bool momentaryReleased(const Extended &ext,bool held) const {
    const auto &first=ext.step(id,0);
    return first.key==ScriptMode&&first.mods==2&&!held;
  }
  void keyDown(uint8_t usage) {
    for(auto key:pressed)if(key==usage)return;
    for(auto &key:pressed)if(!key){key=usage;return;}
  }
  void keyUp(uint8_t usage) {
    for(auto &key:pressed)if(key==usage)key=0;
  }
  void controllerButton(unsigned bit,bool down) {
    const unsigned mask=1u<<(bit%8);
    if(down)controller[bit/8]|=mask;
    else controller[bit/8]&=~mask;
  }
  static uint8_t readRom(const Extended *profile,uint32_t address){
    if(!profile||address<ScriptRomBase)return 0;
    const uint32_t relative=address-ScriptRomBase;
    const unsigned source=relative>>16;
    if(source>=SeqCount)return 0;
    const unsigned byte=relative&0xffffu;
    unsigned start=0;
    bool mapped=false;
    for(unsigned row=0;row<SeqSteps;++row){
      const auto &s=profile->step(source,row);
      if(s.key==RomRange){
        start=word(s);
        mapped=true;
        if(start>byte)return 0;
      }else if(s.key==RomBytes&&mapped){
        if(byte==start)return s.mods;
        if(byte==start+1)return s.ticks;
        start+=2;
      }else if(mapped)return 0;
    }
    return 0;
  }
  uint32_t reg(unsigned address,const ScriptInput &input,uint32_t ms) const {
    if(address<TriggerIO)return registers[address];
    if(scriptParameter(address))return arguments.value[address-ParameterFirst];
    if(indirectRegister(address)){
      const unsigned index=address-IndirectFirst;
      return input.globals?input.globals->heap.read(registers[index%8],1u<<(index/8)):0;
    }
    if(address==RandomRegister)return input.globals?input.globals->nextRandom():0;
    if(address==ScriptAddress)return scriptRomAddress(slot);
    if(address==RomByte)return readRom(input.profile,registers[4]);
    if(address==KeyboardLayer)return input.keyboard?input.keyboard->layer():0;
    if(address==HallTravel)return input.sensors?input.sensors->hallDepthUm(input.physicalKey):0;
    if(address==SelectedLed)return selectedLed;
    if(address==SelectedLedColor||address==AllLedColor){
      if(address==SelectedLedColor&&selectedLed>=2)return 0;
      if(input.globals&&input.globals->light.color!=NoScriptLight)return input.globals->light.color;
      const auto *profile=input.profile;
      return profile&&profile->ledMode?(uint32_t(profile->ledR)<<16)|(uint32_t(profile->ledG)<<8)|profile->ledB:0;
    }
    if(address>=GlobalSize)return input.globals?input.globals->read(address):0;
    switch(address){
      case TriggerIO:return input.down?0u:1u;
      case PressCount:return input.presses;
      case TimeMs:return ms%1000;
      case TimeSeconds:return ms/1000;
      case KeyboardLEDs:
        if(input.keyboard&&input.keyboard->lockTarget!=UnknownLocks)return input.keyboard->lockTarget;
        return input.locks==UnknownLocks?0:input.locks;
      default:return 0;
    }
  }
  enum FlowResult : uint8_t { Advance, Branched, Yield, Stop };
  FlowResult setReg(unsigned address,uint32_t value,const ScriptInput &input){
    if(address<TriggerIO)registers[address]=value;
    else if(scriptParameter(address))arguments.value[address-ParameterFirst]=uint8_t(value);
    else if(indirectRegister(address)){
      const unsigned index=address-IndirectFirst;
      if(input.globals)input.globals->heap.write(registers[index%8],1u<<(index/8),value);
    }
    else if(address==RandomRegister){
      if(input.globals)input.globals->randomState=value;
    }
    else if(address==KeyboardLayer){
      const uint8_t layer=uint8_t(value);
      if(input.keyboard&&layer<2)input.keyboard->baseLayer=layer;
    }
    else if(address==KeyboardLEDs){
      const uint8_t target=uint8_t(value);
      if(input.keyboard&&input.mayWriteLocks&&target<8&&target!=input.locks)input.keyboard->lockTarget=target;
    }
    else if(address==HallTravel)return push(input.sensors?input.sensors->hallDepthUm(value):0);
    else if(address==SelectedLed){
      selectedLed=uint8_t(value);
      if(selectedLed>=2&&input.globals)input.globals->light.release(this);
    }
    // Both logical switches share the single RGB pixel on the XIAO.
    else if(address==AllLedColor||(address==SelectedLedColor&&selectedLed<2)){
      if(input.globals)input.globals->light.show(this,value);
    }
    else if(address>=GlobalSize&&address<RegisterLimit&&input.globals)input.globals->write(address,value);
    return Advance;
  }
  FlowResult jump(unsigned target){index=target;return Branched;}
  FlowResult switchSlot(unsigned destination,unsigned target){
    if(destination>=SeqCount||target>SeqSteps)return Stop;
    if(destination!=slot)memset(repetitions,0,sizeof repetitions);
    slot=destination;
    return jump(target);
  }
  FlowResult delay(const Step &s,const ScriptInput &input,uint32_t ms){
    if(!entered){
      const bool immediate=s.key==RandomDelay;
      const bool random=immediate||s.key==RandomRegisterDelay;
      const uint32_t value=immediate?word(s):reg(s.mods,input,ms);
      const unsigned shift=s.key==ScaledRegisterDelay?8:s.key==RandomRegisterDelay?s.ticks:0;
      constexpr uint32_t MaxDelay=0x7fffffffu;
      const uint32_t bound=value>(MaxDelay>>shift)?MaxDelay:value<<shift;
      const uint32_t duration=random&&bound?(input.globals?input.globals->nextRandom()%bound+1:1):bound;
      // Keep the deadline in phase while entered. The half-range bound permits rollover.
      phase=ms+duration;
      entered=true;
    }
    return ms-phase<0x80000000u?Advance:Yield;
  }
  static FlowResult calculate(unsigned op,uint32_t &target,uint32_t left,uint32_t right){
    switch(op){
      case AddValue:target=left+right;break;
      case SubValue:target=left-right;break;
      case AndValue:target=left&right;break;
      case OrValue:target=left|right;break;
      case XorValue:target=left^right;break;
      case MulValue:target=left*right;break;
      case DivValue:if(!right)return Stop;target=left/right;break;
      case ModValue:if(!right)return Stop;target=left%right;break;
      case ShiftLeft:target=right<32?left<<right:0;break;
      case ShiftRight:target=right<32?left>>right:0;break;
      default:return Stop;
    }
    return Advance;
  }
  FlowResult push(uint32_t value){
    if(stackSize==sizeof(stack)/sizeof(*stack))return Stop;
    // Keep the address space of each stack entry without widening its value.
    const unsigned shift=2*stackSize;
    stackSlots=(stackSlots&~(uint32_t(3)<<shift))|(uint32_t(slot)<<shift);
    stack[stackSize++]=value;
    return Advance;
  }
  FlowResult applyMath(unsigned op,unsigned address,uint32_t left,uint32_t right,const ScriptInput &input){
    uint32_t value=0;
    const auto result=calculate(op,value,left,right);
    return result==Advance?setReg(address,value,input):result;
  }
  FlowResult math(const Step &s,const ScriptInput &input,uint32_t ms){
    if(s.key<MathImmediate){
      const uint32_t left=reg(s.mods,input,ms),right=reg(s.ticks,input,ms);
      return applyMath(s.key-MathRegister,s.mods,left,right,input);
    }
    if(s.key<MathLiteral)
      return applyMath(s.key-MathImmediate,s.mods,reg(s.mods,input,ms),s.ticks,input);
    if(s.key<MathTriple)
      return applyMath(s.key-MathLiteral,s.mods,reg(s.mods,input,ms),operand,input);
    if(s.key<LiteralLow)
      return applyMath(s.key-MathTriple,s.mods,operand,reg(s.ticks,input,ms),input);
    switch(s.key){
      case LiteralLow:operand=word(s);break;
      case LiteralHigh:operand=(operand&0xffffu)|(uint32_t(word(s))<<16);break;
      case LoadOperand:operand=reg(s.mods,input,ms);break;
      case InvertRegister:return setReg(s.mods,~reg(s.mods,input,ms),input);
      case SwapRegisters:{
        const uint32_t previous=reg(s.mods,input,ms);
        if(setReg(s.mods,reg(s.ticks,input,ms),input)==Stop)return Stop;
        return setReg(s.ticks,previous,input);
      }
      case CompareRegisters:case CompareUnequal:{
        const uint32_t left=reg(s.mods,input,ms), right=reg(s.ticks,input,ms);
        different=left!=right;
        if(s.key==CompareRegisters||different)carry=left<right;
        break;
      }
      case JumpCarry:return carry?jump(s.mods):Advance;
      case JumpNoCarry:return !carry?jump(s.mods):Advance;
      case JumpUnequal:return different?jump(s.mods):Advance;
      case CallProgram:return push(index+1)==Advance?jump(s.mods):Stop;
      case ReturnProgram:
        if(!stackSize)return Stop;
        --stackSize;
        return switchSlot((stackSlots>>(2*stackSize))&3,stack[stackSize]);
      case PushRegister:return push(reg(s.mods,input,ms));
      case PopRegister:
        if(!stackSize)return Stop;
        return setReg(s.mods,stack[--stackSize],input);
      case SignExtend8:case SignExtend16:{
        const uint32_t sign=s.key==SignExtend8?0x80u:0x8000u;
        return setReg(s.mods,((reg(s.ticks,input,ms)&(sign*2-1))^sign)-sign,input);
      }
      case MultiplyAB:registers[6]*=registers[7];break;
      default:return Stop;
    }
    return Advance;
  }
  FlowResult control(unsigned command,uint32_t value){
    switch(command){
      case ModifierDown:case ModifierUp:
        if(value>255)return Stop;
        if(command==ModifierDown)modifiers|=value;else modifiers&=~value;
        break;
      case MouseButtonDown:case MouseButtonUp:
        if(value>MouseButtonMask)return Stop;
        if(command==MouseButtonDown)buttons|=value;else buttons&=~value;
        break;
      case ConsumerDown:case ConsumerUp:{
        if(value>=sizeof SayoConsumer||!SayoConsumer[value])return Stop;
        const unsigned mapped=SayoConsumer[value];
        if(command==ConsumerDown){
          if(media&&media!=mapped)return Stop;
          media=mapped;
        }else if(media==mapped)media=0;
        break;
      }
      case ControllerDown:case ControllerUp:
        if(value>=GamepadButtons)return Stop;
        controllerButton(value,command==ControllerDown);
        break;
      default:return Stop;
    }
    return Advance;
  }
  static uint16_t pointerCoordinate(uint32_t value){
    const uint16_t raw=uint16_t(value);
    return raw<0x8000?raw:0;
  }
  FlowResult hid(const Step &s,HidState &out,const ScriptInput &input,uint32_t ms){
    switch(s.key){
      case MouseMoveImmediate:case MouseMoveRegister:
        out.motion[s.mods]+=signedDelta(s.key==MouseMoveImmediate?s.ticks:uint8_t(reg(s.ticks,input,ms)));
        break;
      case GamepadAxisLiteral:case GamepadAxisRegister:{
        const uint32_t value=uint16_t(s.key==GamepadAxisLiteral?operand:reg(s.ticks,input,ms));
        axisPositions[s.mods]=int((value*254+32767)/65535)-127;
        axisMask|=1u<<s.mods;
        break;
      }
      case PointerLiteral:case PointerRegister:{
        const bool fromRegister=s.key==PointerRegister||pixelPointerRegisters(s);
        const uint32_t x=fromRegister?reg(firstRegister(s),input,ms):operand;
        const uint32_t y=fromRegister?reg(s.ticks,input,ms):operand>>16;
        if(pixelPointer(s)){
          const auto &area=input.profile->screenArea;
          out.absoluteX=ScreenArea::coordinate(x,area.left,area.right);
          out.absoluteY=ScreenArea::coordinate(y,area.top,area.bottom);
        }else{
          out.absoluteX=pointerCoordinate(x);
          out.absoluteY=pointerCoordinate(y);
        }
        out.scriptAbsolute=true;
        break;
      }
      case DialImmediate:case DialRegister:{
        const uint32_t value=s.key==DialImmediate?s.mods:reg(s.mods,input,ms);
        if(value<=1)dialButton=bool(value);
        else if(value<=3)out.radialSteps+=value==2?1:-1;
        else return Stop;
        break;
      }
      case HidControlRegister:return control(s.mods,reg(s.ticks,input,ms));
      default:return Stop;
    }
    return Advance;
  }
  FlowResult flow(const Step &s,const ScriptInput &input,uint32_t ms) {
    if(mathOp(s.key))return math(s,input,ms);
    if(s.key<LoadHigh){registers[s.key-LoadLow]=word(s);return Advance;}
    if(s.key<CopyRegister){
      auto &target=registers[s.key-LoadHigh];
      target=(target&0xffffu)|(uint32_t(word(s))<<16);
      return Advance;
    }
    switch(s.key){
      case CopyRegister:return setReg(s.mods,reg(s.ticks,input,ms),input);
      case AddRegister:case SubRegister:{
        const uint32_t left=reg(s.mods,input,ms),right=reg(s.ticks,input,ms);
        return setReg(s.mods,s.key==AddRegister?left+right:left-right,input);
      }
      case AddImmediate:return setReg(s.mods,reg(s.mods,input,ms)+s.ticks,input);
      case SubImmediate:return setReg(s.mods,reg(s.mods,input,ms)-s.ticks,input);
      case Increment:return setReg(s.mods,reg(s.mods,input,ms)+1,input);
      case Decrement:return setReg(s.mods,reg(s.mods,input,ms)-1,input);
      case StoreOperand:return setReg(s.mods,operand,input);
      case ReloadParameter:
        arguments.value[s.mods-ParameterFirst]=initialArguments.value[s.mods-ParameterFirst];
        break;
      case AllocateScriptMemory:{
        const auto size=reg(s.mods,input,ms);
        const auto address=input.globals?input.globals->heap.allocate(size,input.threadRoot?input.threadRoot:this):0;
        return setReg(s.mods,address,input);
      }
      case FreeScriptMemory:
        if(input.globals)input.globals->heap.free(reg(s.mods,input,ms),input.threadRoot?input.threadRoot:this);
        return setReg(s.mods,0,input);
      case DivideAB:{
        const uint32_t dividend=registers[6],divisor=registers[7];
        if(!divisor)return Stop;
        registers[6]=dividend/divisor;
        registers[7]=dividend%divisor;
        break;
      }
      case JumpIfZero:return !reg(s.mods,input,ms)?jump(s.ticks):Advance;
      case JumpIfNonzero:return reg(s.mods,input,ms)?jump(s.ticks):Advance;
      case DecrementJump:
        if(setReg(s.mods,reg(s.mods,input,ms)-1,input)==Stop)return Stop;
        return reg(s.mods,input,ms)?jump(s.ticks):Advance;
      case FlowJump:return jump(s.mods);
      case WaitForKey:return input.down==bool(s.mods)?Advance:Yield;
      case EndIfKey:return (s.mods==2?input.presses!=firstPresses:input.down==bool(s.mods))?Stop:Advance;
      case EndProgram:return Stop;
      case SleepRegister:case ScaledRegisterDelay:case RandomDelay:case RandomRegisterDelay:
        return delay(s,input,ms);
      case CompareSignedGreater:case CompareSignedLess:{
        const uint32_t sign=(s.mods&UnsignedCompare)?0:0x80000000u;
        const uint32_t left=reg(firstRegister(s),input,ms)^sign,right=reg(s.ticks,input,ms)^sign;
        compared=s.key==CompareSignedGreater?left>right:left<right;
        break;
      }
      case JumpCompared:return compared?jump(s.mods):Advance;
      case KeyDownRegister:case KeyUpRegister:{
        const unsigned usage=reg(s.mods,input,ms);
        if(!scriptKey(usage))return Stop;
        if(s.key==KeyDownRegister)keyDown(usage);else keyUp(usage);
        break;
      }
      default:
        if(!entered){
          switch(s.key){
            case SetModifierBits:modifiers|=s.mods;break;
            case ClearModifierBits:modifiers&=~s.mods;break;
            case SetButtonBits:buttons|=s.mods;break;
            case ClearButtonBits:buttons&=~s.mods;break;
            case PressConsumer:if(media&&media!=s.mods)return Stop;media=s.mods;break;
            case ReleaseConsumer:if(media==s.mods)media=0;break;
            default:return Stop;
          }
          entered=true;
        }
        if(ms-phase<s.ticks)return Yield;
        break;
    }
    return Advance;
  }
  static int sourceRow(const Extended &ext,unsigned slot,uint32_t address){
    for(unsigned row=0;row<SeqSteps;++row){
      const auto &mapped=ext.step(slot,row);
      if(mapped.key==SourceAddress&&word(mapped)==address)return row;
    }
    return -1;
  }
  FlowResult startThread(const Step &s,const Extended &ext,const ScriptInput &input,uint32_t ms);
  FlowResult sourceFlow(const Step &s,const Extended &ext,const ScriptInput &input,uint32_t ms){
    if(s.key==SourceAddress)return Advance;
    if(s.key==ReadProgramCounter){
      for(unsigned row=index+1;row<SeqSteps;++row){
        const auto &next=ext.step(slot,row);
        if(next.key!=SourceAddress)continue;
        return setReg(s.mods,word(next),input);
      }
      return Stop;
    }
    if(transfersSequence(s)){
      if(s.mods==slot)memset(repetitions,0,sizeof repetitions);
      return switchSlot(s.mods,0);
    }
    if(startsThread(s))return startThread(s,ext,input,ms);
    if(controlsKeyScript(s)){
      if(!input.keyboard||s.mods>2)return Stop;
      const uint8_t keys=s.mods?1u<<(s.mods-1):3u;
      if(s.ticks==StartKeyScript)input.keyboard->startKeys(keys);
      else {
        input.keyboard->stopKeys(keys);
        if(keys&(1u<<input.physicalKey))return Stop;
      }
      return Advance;
    }
    const bool conditions[]={carry,!carry,different,compared,!compared};
    if(s.ticks>=RegisterJumpLimit)return Stop;
    if(!conditions[s.ticks])return Advance;
    const int target=sourceRow(ext,slot,reg(s.mods,input,ms));
    return target>=0?jump(target):Stop;
  }
  void publish(HidState &out) const {
    out.key(0,modifiers);
    for(auto key:pressed)out.key(key,0);
    out.buttons|=buttons;
    if(!out.media)out.media=MediaUsages[media];
    for(unsigned i=0;i<GamepadButtonBytes;++i)out.gamepad[i]|=controller[i];
    for(unsigned i=0;i<GamepadAxes;++i)if(axisMask&(1u<<i))out.axis(i,axisPositions[i]);
    out.radialButton|=dialButton;
  }
  bool altCode(const Step &s,HidState &out,uint32_t ms,bool mayCompose) {
    if(!mayCompose)return false;
    const unsigned value=word(s);
    const bool gbk=s.key==WindowsGbk;
    const unsigned keys=gbk?(value<=0xff?4:6):5;
    const unsigned release=2*keys+1;
    if(textPhase==IdleText){textPhase=0;phase=ms;}
    if(ms-phase>=20){++textPhase;phase=ms;}
    if(textPhase>release){textPhase=IdleText;return true;}
    out.composing=true;
    out.textMods=textPhase<release?4:0;
    if(!(textPhase%2)||textPhase>=release)return false;
    const unsigned position=textPhase/2;
    if(!gbk&&!position){out.textKey=87;return false;} // Keypad + opens hexadecimal input.
    unsigned digit=0; // A leading zero selects the Windows ANSI code page.
    if(gbk){
      const unsigned powers[]={1,10,100,1000,10000};
      if(position)digit=value/powers[keys-position-1]%10;
    }else digit=(value>>(4*(keys-position-1)))&15;
    out.textKey=digit>9?4+(digit-10):digit?88+digit:98;
    return false;
  }
  bool printRegister(const Step &s,HidState &out,uint32_t ms,bool mayCompose,const ScriptInput &input){
    enum : uint8_t { Neutral, Digit };
    if(!mayCompose)return false;
    auto &number=input.globals->number;
    if(textPhase==IdleText){
      if(input.reportsPending)return false;
      number.start(reg(s.mods,input,ms),s.ticks!=0);
      textPhase=Neutral;entered=false;
      out.composing=true;
      if(out.reportRequest<KeyboardReports)out.reportRequest=KeyboardReports;
      return false;
    }
    out.composing=true;
    out.textKey=textPhase==Digit?number.usage():0;
    if(input.reportsPending)return false;
    if(!entered){phase=ms;entered=true;}
    if(ms-phase<16)return false;
    if(textPhase==Digit){
      number.advance();textPhase=Neutral;out.textKey=0;
    }else if(number.place){
      textPhase=Digit;out.textKey=number.usage();
    }else{
      textPhase=IdleText;out.composing=false;
      return true;
    }
    entered=false;
    if(out.reportRequest<KeyboardReports)out.reportRequest=KeyboardReports;
    return false;
  }
  void read(const Extended &ext,HidState &out,uint32_t ms,bool held,bool mayCompose=true,ScriptInput input={}){
    if(id<0)return;
    input.profile=&ext;
    if(!input.threadRoot&&momentaryReleased(ext,held)){stop(input.globals);return;}
    if(released){
      if(ms-phase<12){publish(out);return;}
      ++index;phase=ms;released=false;
    }
    for(unsigned budget=0;index<SeqSteps;++budget){
      if(budget==32){publish(out);return;}
      const auto &s=ext.step(slot,index);
      if(romStep(s.key)){stop(input.globals);return;}
      if(!input.mayWriteLocks&&writesKeyboardLocks(s)){publish(out);return;}
      if(s.key==PrintRegister){
        if(!input.globals||(!mayCompose&&textPhase!=IdleText)){stop(input.globals);return;}
        if(!printRegister(s,out,ms,mayCompose,input)){publish(out);return;}
        ++index;phase=ms;entered=false;
        continue;
      }
      if(s.key==SyncReport){
        if(input.reportsPending){publish(out);return;}
        if(s.mods==ForceReports){
          out.reportRequest=AllReports;
          ++index;phase=ms;entered=false;
          publish(out);return;
        }
        if(!entered){
          if(out.reportRequest<ChangedReports)out.reportRequest=ChangedReports;
          entered=true;
          publish(out);return;
        }
        ++index;phase=ms;entered=false;
        continue;
      }
      if(s.key==UnicodeHex||s.key==WindowsGbk){
        if(!altCode(s,out,ms,mayCompose)){publish(out);return;}
        ++index;phase=ms;entered=false;
        continue;
      }
      if(flowOp(s.key)){
        FlowResult result;
        if(scriptHidOp(s.key))result=hid(s,out,input,ms);
        else if(s.key==SourceAddress||s.key==ReadProgramCounter||s.key==JumpRegister)result=sourceFlow(s,ext,input,ms);
        else result=flow(s,input,ms);
        if(result==Stop){stop(input.globals);return;}
        if(result==Yield){publish(out);return;}
        if(result==Advance)++index;
        phase=ms;entered=false;
        if(input.keyboard&&input.keyboard->lockTarget!=UnknownLocks){publish(out);return;}
        continue;
      }
      if(s.key<KeyDown)break;
      if(s.key==Jump){
        if(s.mods<index){
          if(ms-phase>=10){index=s.mods;phase=ms;}
          publish(out);return;
        }
        index=s.mods;phase=ms;continue;
      }
      if(s.key==ScriptMode){
        if(s.mods==EnterJogMode)jog=true;
      }else{
        if(!entered){
          switch(s.key){
            case KeyDown:keyDown(s.mods);break;
            case KeyUp:keyUp(s.mods);break;
            case SetModifiers:modifiers=s.mods;break;
            case SetButtons:buttons=s.mods;break;
            case SetMedia:media=s.mods;break;
            case GamepadDown:case GamepadUp:controllerButton(s.mods-1,s.key==GamepadDown);break;
            default:break;
          }
          phase=ms;entered=true;
        }
        const unsigned duration=s.key==SleepMs?word(s):s.ticks;
        if(ms-phase<duration){publish(out);return;}
      }
      ++index;phase=ms;entered=false;
    }
    if(index>=SeqSteps){stop(input.globals);return;}
    const auto &s=ext.step(slot,index);
    if(!s.ticks){stop(input.globals);return;}
    publish(out);
    if(s.key==WhileHeld||s.key==Repeat||s.key==SkipOnRelease){
      if(ms-phase<10)return;
      if(s.key==WhileHeld&&held)index=s.mods;
      else if(s.key==Repeat&&repetitions[index]<s.ticks){++repetitions[index];index=s.mods;}
      else if(s.key==SkipOnRelease&&!held)index=s.mods;
      else {repetitions[index]=0;++index;}
      if(index>=SeqSteps)stop(input.globals);
      phase=ms;
      return;
    }
    if(ms-phase<unsigned(s.ticks)*10u){
      if(s.key==MediaStep){if(!out.media)out.media=MediaUsages[s.mods];}
      else if(s.key==MouseStep)out.buttons|=1u<<(s.mods-1);
      else out.key(s.key,s.mods);
      return;
    }
    released=true;phase=ms;
  }
};

struct ScriptThreads {
  static constexpr unsigned Capacity=8;
  struct Slot {
    SequencePlayer player;
    SequencePlayer *parent=nullptr;
    const SequencePlayer *root=nullptr;
    uint8_t number=0, depth=0;
  };
  struct Pool {
    Slot slots[Capacity];
    static void *operator new(size_t,void *memory) noexcept {return memory;}
  };
  static_assert(sizeof(Pool)<=3072,"Parallel scripts must fit in the RA4M1 heap");
  Pool *pool=nullptr;

  ScriptThreads()=default;
  ScriptThreads(const ScriptThreads &)=delete;
  ScriptThreads &operator=(const ScriptThreads &)=delete;
  ~ScriptThreads(){clear();}

  void clear(){
    if(!pool)return;
    pool->~Pool();
    free(pool);
    pool=nullptr;
  }
  bool start(SequencePlayer &parent,unsigned number,unsigned slot,unsigned row,uint32_t address,
             uint32_t ms,const ScriptArguments &args,const ScriptInput &input){
    if(!pool){
      void *memory=malloc(sizeof(Pool));
      if(!memory)return false;
      pool=new(memory) Pool{};
    }
    Slot *available=nullptr;
    for(auto &entry:pool->slots){
      if(!entry.parent&&!available)available=&entry;
      if(entry.parent==&parent&&entry.number==number){available=&entry;break;}
    }
    if(!available)return false;
    available->player.start(slot,ms,input.presses,args,input.globals,input.physicalKey);
    available->player.index=row;
    available->parent=&parent;
    available->root=input.threadRoot?input.threadRoot:&parent;
    available->number=number;
    available->depth=input.threadDepth+1;
    parent.registers[12+number]=address;
    return true;
  }
  void prune(ScriptGlobals &globals){
    if(!pool)return;
    // Sweep up descendants without recursive calls on the small MCU stack.
    for(unsigned pass=0;pass<Capacity;++pass){
      bool removed=false;
      for(auto &entry:pool->slots){
        if(!entry.parent||(entry.player.id>=0&&entry.parent->id>=0))continue;
        entry.parent->registers[12+entry.number]=0;
        globals.light.release(&entry.player);
        entry.player.id=-1;
        entry.parent=nullptr;
        entry.root=nullptr;
        removed=true;
      }
      if(!removed)return;
    }
  }
  const SequencePlayer *composing() const {
    if(pool)for(const auto &entry:pool->slots)
      if(entry.parent&&entry.player.composing())return &entry.player;
    return nullptr;
  }
  void publish(const SequencePlayer &root,HidState &state) const {
    if(pool)for(const auto &entry:pool->slots)if(entry.root==&root)entry.player.publish(state);
  }
  void run(const Extended &ext,const SequencePlayer &root,HidState &state,uint32_t ms,bool held,bool mayCompose,ScriptInput input){
    if(!pool)return;
    const auto *textOwner=composing();
    input.threadRoot=&root;
    for(unsigned depth=1;depth<=Capacity;++depth){
      bool found=false;
      for(auto &entry:pool->slots)if(entry.root==&root&&entry.depth==depth){
        found=true;
        if(input.keyboard&&input.keyboard->lockTarget!=UnknownLocks){entry.player.publish(state);continue;}
        const bool canCompose=mayCompose&&!state.composing&&(!textOwner||textOwner==&entry.player);
        input.mayWriteLocks=input.mayWriteLocks&&!state.composing;
        input.threadDepth=depth;
        entry.player.read(ext,state,ms,held,canCompose,input);
      }
      if(!found)return;
    }
  }
};

inline void SequencePlayer::stop(ScriptGlobals *globals){
  if(id<0)return;
  id=-1;
  if(!globals)return;
  globals->heap.releaseOwned(this);
  globals->light.release(this);
  if(globals->threads)globals->threads->prune(*globals);
}

inline SequencePlayer::FlowResult SequencePlayer::startThread(const Step &s,const Extended &ext,
                                                               const ScriptInput &input,uint32_t ms){
  if(!input.globals||!input.globals->threads)return Stop;
  const uint32_t address=reg(s.mods,input,ms);
  unsigned destination=slot;
  uint32_t offset=address;
  if(address>=ScriptRomBase){
    const uint32_t relative=address-ScriptRomBase;
    destination=relative>>16;
    offset=relative&0xffffu;
  }
  if(destination>=SeqCount||offset>65535)return Stop;
  const int row=sourceRow(ext,destination,offset);
  if(row<0)return Stop;
  const ScriptArguments args{{uint8_t(operand),uint8_t(operand>>8),uint8_t(operand>>16),uint8_t(operand>>24)}};
  return input.globals->threads->start(*this,s.ticks-FirstThread,destination,row,address,ms,args,input)?Advance:Stop;
}

struct AdvancedSequences {
  // Two timed rows per layer or four travel rows, with six slots when a key
  // has one Dynamic Keystrokes layer and one timed layer.
  struct Slot {
    SequencePlayer program;
    uint8_t layer=0, row=0;
    bool timed=false;
  } slots[6];
  void cancel(){for(auto &slot:slots)slot.program.id=-1;}
  bool composing() const {
    for(const auto &slot:slots)if(slot.program.composing())return true;
    return false;
  }
  void trigger(const Extended &ext,unsigned index,unsigned layer,unsigned row,bool timed,unsigned kind,
               uint32_t ms,uint32_t presses,const ScriptArguments &args,ScriptGlobals &globals,unsigned physicalKey){
    auto &slot=slots[index];
    if(slot.layer!=layer||slot.timed!=timed)slot.program.stop(&globals);
    slot.layer=layer;slot.row=row;slot.timed=timed;
    slot.program.trigger(ext,kind-DksSequenceFirst,ms,presses,args,&globals,physicalKey);
  }
};
struct DynamicTravel {
  bool ready:1,shallow:1,deep:1,waitRelease:1,cooling:1;
  uint8_t layer:1;
  uint8_t held=0, pulsing[2]={};
  uint32_t releasedAt=0;
  uint32_t taps[2][4]={};
  BoundOutput outputs[2][4];
  DynamicTravel():ready(false),shallow(false),deep(false),waitRelease(false),cooling(false),layer(0) {}
  void reset(){
    ready=shallow=deep=waitRelease=cooling=false;
    held=pulsing[0]=pulsing[1]=0;
    for(auto &bank:outputs)for(auto &output:bank)output.moved=false;
  }
  unsigned activeRows(unsigned rowLayer) const {return pulsing[rowLayer]|(rowLayer==layer?held:0);}
  void stage(const Extended &ext,unsigned key,unsigned event,uint32_t ms,uint32_t presses,bool mayStart,
             HidState &out,AdvancedSequences &scripts,ScriptGlobals &globals){
    const auto &profile=ext.dynamic[layer][key];
    for(unsigned index=0;index<4;++index){
      const unsigned bit=1u<<index;
      const unsigned action=profile.rows[index].events>>(event*2)&3;
      switch(action){
        case 0:held&=~bit;break;
        case 1:
          held&=~bit;
          pulsing[layer]|=bit;
          taps[layer][index]=ms;
          break;
        case 2:break;
        case 3:held|=bit;break;
      }
      if(action!=1&&action!=3)continue;
      outputs[layer][index].moved=false;
      const unsigned output=ext.dynamicOutput[layer][key][index];
      if(output==DksDevice)out.deviceCommand(profile.rows[index].mods);
      if(dksSequence(output)&&mayStart){
        const auto &row=profile.rows[index];
        scripts.trigger(ext,index,layer,index,false,output,ms,presses,
                        ScriptArguments{{row.mods,row.codes[0],row.codes[1],row.codes[2]}},globals,key);
      }
    }
  }
  bool update(const Pad &p,unsigned key,unsigned current,uint32_t ms,bool available,HidState &out,
              AdvancedSequences &scripts,uint32_t presses,bool mayStart,ScriptGlobals &globals){
    const auto &sensor=p.key[key];
    if(!sensor.armed){
      reset();
      for(auto &slot:scripts.slots)if(!slot.timed)slot.program.stop(&globals);
      return false;
    }
    const unsigned releaseDelay=p.ext.releaseDelayMs;
    if(cooling&&ms-releasedAt>=releaseDelay)cooling=false;
    const bool mapped=available&&p.ext.maps[current][key].mode==DynamicKeystrokes;
    if(!sensor.down)waitRelease=false;
    const bool consumed=shallow||mapped||waitRelease;
    if(!shallow&&mapped){
      const auto &profile=p.ext.dynamic[current][key];
      if(sensor.at<profile.shallow)ready=true;
      else if(ready&&!cooling){
        layer=current;shallow=true;ready=false;
        stage(p.ext,key,0,ms,presses,mayStart,out,scripts,globals);
      }
    }else if(!shallow)ready=false;
    if(shallow){
      const auto &profile=p.ext.dynamic[layer][key];
      if(!deep&&sensor.at>=profile.deep){deep=true;stage(p.ext,key,1,ms,presses,mayStart,out,scripts,globals);}
      if(deep&&sensor.at<profile.deep){deep=false;stage(p.ext,key,2,ms,presses,mayStart,out,scripts,globals);}
      if(sensor.at<profile.shallow){
        stage(p.ext,key,3,ms,presses,mayStart,out,scripts,globals);
        shallow=false;held=0;ready=mapped;waitRelease=sensor.down;
        if(releaseDelay){cooling=true;releasedAt=ms;}
      }
    }
    for(unsigned layerIndex=0;layerIndex<2;++layerIndex){
      for(unsigned index=0;index<4;++index){
        const unsigned bit=1u<<index;
        if((pulsing[layerIndex]&bit)&&ms-taps[layerIndex][index]>=24)pulsing[layerIndex]&=~bit;
        if(activeRows(layerIndex)&bit){
          const auto &row=p.ext.dynamic[layerIndex][key].rows[index];
          outputs[layerIndex][index].emit(p.ext.dynamicOutput[layerIndex][key][index],row.mods,row.codes,ms,out);
        }
      }
    }
    return consumed;
  }
};
struct TimedPlayer {
  bool active=false;
  BoundOutput output;
  bool tick(const TimedOutput &row,bool down,uint32_t ms,HidState &out){
    const bool rising=down&&!active;
    if(rising){
      output.moved=false;
      if(row.kind==DksDevice)out.deviceCommand(row.value);
    }
    active=down;
    if(down)output.emit(row.kind,row.value,row.codes,ms,out);
    return rising;
  }
};
struct Actions {
  RunningKey key[2];
  DynamicTravel dynamic[2];
  SequencePlayer programs[2];
  AdvancedSequences advanced[2];
  TimedPlayer timed[2][2][2]; // Key, layer, action.
  ScriptGlobals scriptGlobals;
  ScriptThreads threads;
  bool toggled[2][2]={};
  uint8_t mode=0;
  uint32_t lastPointer=0;
  void cancelPrograms(){
    for(auto &program:programs)program.id=-1;
    for(auto &program:advanced)program.cancel();
    for(auto &running:key)if(running.action.mode==MediaRepeat)running.keyboard.active=false;
    threads.clear();
    scriptGlobals.heap.clear();
    scriptGlobals.light=ScriptLight{};
  }
  RunningKey *mediaRepeat(uint32_t ms){
    RunningKey *waiting=nullptr;
    for(auto &running:key){
      auto &pulse=running.keyboard;
      if(running.action.mode!=MediaRepeat||!pulse.active)continue;
      if(pulse.stage!=KeyboardPattern::MediaWaiting)return &running;
      if(!waiting||ms-pulse.since>ms-waiting->keyboard.since)waiting=&running;
    }
    return waiting;
  }
  void reset(uint8_t layer){
    for(auto &running:key)running=RunningKey{};
    for(auto &travel:dynamic)travel.reset();
    for(auto &key:timed)for(auto &layer:key)for(auto &row:layer)row.active=false;
    cancelPrograms();
    scriptGlobals.reset();
    memset(toggled,0,sizeof(toggled));
    mode=layer;lastPointer=0;
  }
  int8_t heldLayer() const {
    for(const auto &s:key)if(s.down&&s.action.mode==LayerHold)return s.action.code==1?0:1;
    return -1;
  }
  unsigned layer() const {const int held=heldLayer();return held>=0?unsigned(held):mode;}
  uint8_t runningScripts() const {
    return (programs[0].id>=0?1:0)|(programs[1].id>=0?2:0);
  }
  void triggerKeyScript(const Extended &ext,const Action &binding,unsigned key,uint32_t ms,uint32_t presses) {
    if(binding.mode!=Sequence&&binding.mode!=SequenceWithParameters)return;
    const ScriptArguments args=binding.mode==SequenceWithParameters?
      ScriptArguments{{binding.code,binding.mods,binding.extraCode,binding.extraMods}}:ScriptArguments{};
    programs[key].trigger(ext,binding.sequence,ms,presses,args,&scriptGlobals,key);
  }
  void applyScriptKeyControls(const Extended &ext,const ScriptKeyboard &commands,uint32_t ms,uint32_t presses) {
    if(!(commands.starts|commands.stops))return;
    for(unsigned i=0;i<2;++i){
      const unsigned bit=1u<<i;
      if(commands.stops&bit){
        programs[i].stop(&scriptGlobals);
        for(auto &slot:advanced[i].slots)slot.program.stop(&scriptGlobals);
      }
      if(commands.starts&bit&&programs[i].id<0)
        triggerKeyScript(ext,ext.maps[(commands.startLayers&bit)?1:0][i],i,ms,presses);
    }
  }
  uint8_t defaultCode(const Pad &p,int index) const {return uint8_t(p.cfg.v[4*index]);}
  void timedAction(const Extended &ext,unsigned key,unsigned layer,unsigned index,bool down,bool mayStart,
                   uint32_t ms,uint32_t presses,HidState &out){
    const auto &row=ext.timed[layer][key][index];
    if(timed[key][layer][index].tick(row,down,ms,out)&&mayStart&&dksSequence(row.kind)){
      const unsigned offset=ext.maps[layer^1][key].mode==DynamicKeystrokes?4:2*layer;
      advanced[key].trigger(ext,offset+index,layer,index,true,row.kind,ms,presses,
                            ScriptArguments{{row.value,row.codes[0],row.codes[1],row.codes[2]}},scriptGlobals,key);
    }
  }
  void travel(HidState &out,RunningKey &running,const Action &action,int depth,uint32_t ms) {
    if(!travelMode(action.mode)){running.axisMoving=false;return;}
    const auto target=action.code;
    if(target<GamepadAxes){
      const int positive=depth*127/1000;
      const int centered=(depth*254+500)/1000-127;
      const int positions[]={-positive,positive,centered,-centered};
      out.axis(target,positions[action.mods]);
      running.axisMoving=false;
      return;
    }
    const bool sayo=action.mode==SayoMouseTravel;
    int magnitude=sayo?(depth?1+depth/18000:0):depth*action.extraCode/1000;
    if(!magnitude){running.axisMoving=false;return;}
    if(!running.axisMoving||int32_t(ms-running.nextAxisMove)>=0){
      // Sayo uses 16-bit travel to set the repeat delay and vary the delta by one count.
      const unsigned interval=sayo?22-depth/3000:action.holdTicks;
      if(sayo&&unsigned((depth/160)%100)<scriptGlobals.nextRandom()%100)++magnitude;
      // The UI uses positive right and positive up. HID mouse Y is positive down.
      const bool positive=action.mods==CenterPositive;
      const bool vertical=target==GamepadAxes+1;
      const auto axis=target-GamepadAxes;
      const int delta=positive!=vertical?magnitude:-magnitude;
      if(sayo)out.sayoMotion[axis]=int8_t(delta);
      else out.motion[axis]+=delta;
      running.nextAxisMove=ms+interval;
    }
    running.axisMoving=true;
  }
  HidState tick(const Pad &p,uint32_t ms,bool lockOwnsKeyboard=false,bool reportsPending=false) {
    scriptGlobals.threads=&threads;
    HidState state;
    if(p.outputPaused()||!p.ready)return state;
    if(p.ext.usbOptions&LegacyTravelAxes){
      state.axes[0]=p.key[0].at*127/1000;
      state.axes[1]=p.key[1].at*127/1000;
    }
    const bool move=ms-lastPointer>=14;
    const uint32_t pressCount=p.key[0].taps+p.key[1].taps;
    if(move)lastPointer=ms;
    // Advanced keys observe physical input so arbitration cannot create false taps.
    const unsigned current=layer();
    bool independentInputs=false;
    for(int i=0;i<2;++i){
      const unsigned mode=key[i].down?key[i].action.mode:p.ext.maps[current][i].mode;
      independentInputs|=dynamic[i].shallow||dynamic[i].waitRelease||mode==DynamicKeystrokes||mode==DeviceControl||
        timedMode(mode)||mode==TwoStep;
    }
    for(int i=0;i<2;++i){
      RunningKey &s=key[i];
      const unsigned currentLayer=layer();
      const bool travelConsumed=dynamic[i].update(p,i,currentLayer,ms,!s.down,state,advanced[i],pressCount,
                                                  !lockOwnsKeyboard,scriptGlobals);
      const bool down=!travelConsumed&&(independentInputs?p.key[i].down:(p.outputsForLayer(currentLayer)&(1u<<i))!=0);
      const bool rising=down&&!s.down;
      if(rising){
        s.layer=layer();
        const auto &next=p.ext.maps[s.layer][i];
        if(memcmp(&next,&s.action,sizeof next))s.keyboard=KeyboardPattern{};
        s.action=next;
        if(keyPattern(next.mode))s.keyboard.start(next.mode,ms);
        if(next.mode==MediaRepeat&&(p.activeHid&HidConsumer))s.keyboard.startMedia(next.mods,ms);
        s.since=ms;s.tap=s.held=s.deeper=false;
        s.numOn=p.hostLocks!=UnknownLocks&&(p.hostLocks&NumLockBit);
        if(s.action.mode==Toggle)toggled[s.layer][i]=!toggled[s.layer][i];
        if(!lockOwnsKeyboard)triggerKeyScript(p.ext,s.action,i,ms,pressCount);
        if(s.action.mode==LockShortcut&&(s.action.code||s.action.mods||s.action.extraCode||s.action.extraMods)&&
           !lockOwnsKeyboard&&!state.requestsLocks&&p.oneShot.stage!=OneShot::Armed){
          state.requestsLocks=true;state.lockMapping=s.action;
        }
        if(s.action.mode==LayerToggle)mode^=1;
        if(s.action.mode==LayerSelect)mode=s.action.code;
        if(s.action.mode==DeviceControl)state.deviceCommand(s.action.code);
      }else if(!down&&s.down){
        if((s.action.mode==TapHold||timedMode(s.action.mode))&&
           !s.held&&ms-s.since<unsigned(s.action.holdTicks)*10u){
          if(s.action.mode==TimedToggle)toggled[s.layer][i]=!toggled[s.layer][i];
          else {s.since=ms;s.tap=true;}
        }
        if(s.action.mode==PressRelease){s.since=ms;s.tap=true;}
        if(s.action.mode==Depth){
          s.shallowUp=ms;s.shallowPulse=true;
          if(s.deeper){s.deepUp=ms;s.deepPulse=true;}
        }
        s.deeper=false;
      }
      s.down=down;
      const auto &a=s.action;
      const unsigned primary=a.code?a.code:defaultCode(p,i);
      if(keyPattern(a.mode)){
        s.keyboard.tick(a,s.down,ms,p.ext.reportDelay,state);
      }else if(a.mode==TapHold){
        if(s.down){
          if(ms-s.since>=unsigned(a.holdTicks)*10u)s.held=true;
          if(s.held)state.key(a.extraCode,a.extraMods);
        }else if(s.tap){
          if(ms-s.since<24)state.key(primary,a.mods);
          else s.tap=false;
        }
      }else if(timedMode(a.mode)){
        if(s.down&&ms-s.since>=unsigned(a.holdTicks)*10u)s.held=true;
        if(s.tap&&ms-s.since>=24)s.tap=false;
      }else if(a.mode==PressRelease&&!s.down&&s.tap){
        if(ms-s.since<24)state.key(a.extraCode,a.extraMods);
        else s.tap=false;
      }else if(s.down){
        switch(a.mode){
          case Direct:case PressRelease:state.key(primary,a.mods);break;
          case Depth:{
            const int depth=10*a.depth;
            if(p.key[i].at>=depth)s.deeper=true;
            else if(s.deeper&&p.key[i].at<=depth-30){
              s.deeper=false;s.deepUp=ms;s.deepPulse=true;
            }
            state.key(primary,a.mods);
            if(s.deeper)state.key(a.extraCode,a.extraMods);
          }break;
          case Media:if(!state.media)state.media=MediaUsages[a.code];break;
          case Mouse:
            if(a.code<=3)state.buttons|=1u<<(a.code-1);
            if(move){
              if(a.code==4||a.code==5)state.motion[MouseWheel]+=a.code==4?1:-1;
              if(a.code==6||a.code==7)state.motion[MouseX]+=a.code==6?-3:3;
            }
            break;
          case RelativeMouse:
            state.buttons|=a.code;
            if(rising||ms-s.lastRelative>=a.holdTicks){
              state.motion[MouseX]+=signedDelta(a.mods);
              state.motion[MouseY]-=signedDelta(a.extraCode);
              state.motion[MouseWheel]+=signedDelta(a.extraMods);
              state.motion[MousePan]+=signedDelta(a.depth);
              s.lastRelative=ms;
            }
            break;
          case Gamepad:state.button(a.code);break;
          case GamepadHat:state.hatDirection(a.code);break;
          case RadialButton:state.radialButton=true;break;
          case NumLockLayer:
            state.key(s.numOn?a.extraCode:a.code,s.numOn?a.extraMods:a.mods);
            break;
          case Absolute:
            if(ms-s.since<24&&!state.absolute){
              state.absolute=true;state.absoluteButtons=a.code;
              state.absoluteX=p.ext.pointer[s.layer][i].x*32767u/100;
              state.absoluteY=p.ext.pointer[s.layer][i].y*32767u/100;
            }break;
          default:break;
        }
      }
      const auto &release=p.ext.depthUp[s.layer][i];
      if(s.deepPulse){
        if(ms-s.deepUp<24 && release.deep)state.key(release.deep,release.deepMods);
        else s.deepPulse=false;
      }
      if(s.shallowPulse){
        if(ms-s.shallowUp<24 && release.shallow)state.key(release.shallow,release.shallowMods);
        else s.shallowPulse=false;
      }
      for(unsigned n=0;n<2;++n){
        const auto &gate=p.ext.maps[n][i];
        const bool onLayer=s.layer==n;
        const bool held=onLayer&&s.down&&s.held;
        const bool tap=gate.mode==MultiTap&&onLayer&&s.tap;
        const bool latched=gate.mode==TimedToggle&&(toggled[n][i]||held);
        timedAction(p.ext,i,n,0,tap||latched,!lockOwnsKeyboard,ms,pressCount,state);
        timedAction(p.ext,i,n,1,gate.mode==MultiTap&&held,!lockOwnsKeyboard,ms,pressCount,state);
        if(gate.mode==Toggle&&toggled[n][i])state.key(gate.code?gate.code:defaultCode(p,i),gate.mods);
      }
    }
    const unsigned activeLayer=layer();
    for(int i=0;i<2;++i){
      auto &running=key[i];
      const auto &current=p.ext.maps[activeLayer][i];
      const auto &mapping=running.down&&running.action.mode!=SayoMouseTravel&&current.mode!=SayoMouseTravel?running.action:current;
      int depth=0;
      if(travelMode(mapping.mode)&&p.key[i].armed){
        const auto &analog=p.ext.analog[i];
        const bool mouse=mapping.code>=GamepadAxes;
        const auto &metric=p.ext.metricHall[i];
        const bool exact=mouse&&metric.enabled();
        const int span=exact?p.ext.switchTravelUm[i]:1000;
        const int rest=exact?int(metric[HallRest]):mouse?limit(p.ext.fineHall[i].resolve(HallRest,analog.rest),0,120):analog.rest*10;
        const int position=exact?p.key[i].metricAt:p.key[i].at;
        if(span>rest&&position>rest){
          if(mapping.mode==SayoMouseTravel){
            const int travelUm=p.ext.switchTravelUm[i];
            if(travelUm){
              const int depthUm=exact?position:p.cfg.travel(i,p.raw[i],travelUm);
              depth=depthUm*65535/travelUm;
            }else depth=p.cfg.travel(i,p.raw[i],65535);
          }else depth=limit((position-rest)*1000/(span-rest),0,1000);
        }
      }
      travel(state,running,mapping,depth,ms);
    }
    // Keep the current text entry intact if another sequence reaches one.
    const bool advancedOwnsText=advanced[0].composing()||advanced[1].composing();
    const bool secondOwnsText=programs[1].composing();
    const bool textActive=advancedOwnsText||secondOwnsText||programs[0].composing()||threads.composing();
    const bool vaultArmed=p.oneShot.stage==OneShot::Armed;
    ScriptKeyboard keyboard{mode,heldLayer()};
    keyboard.active=runningScripts();
    const auto play=[&](SequencePlayer &program,unsigned physicalKey,bool held,bool physicalDown,bool mayCompose){
      if(program.id<0||(keyboard.stops&(1u<<physicalKey)))return;
      if(lockOwnsKeyboard||keyboard.lockTarget!=UnknownLocks){
        if(program.momentaryReleased(p.ext,held))program.stop(&scriptGlobals);
        else {program.publish(state);threads.publish(program,state);}
        return;
      }
      const ScriptInput input{pressCount,physicalDown,p.hostLocks,&scriptGlobals,reportsPending,
        nullptr,&keyboard,!vaultArmed&&!textActive&&!state.composing&&!state.requestsLocks,&p,physicalKey};
      program.read(p.ext,state,ms,held,mayCompose&&!threads.composing(),input);
      threads.run(p.ext,program,state,ms,held,mayCompose,input);
    };
    play(programs[0],0,key[0].down,p.key[0].down,!secondOwnsText&&!vaultArmed&&!advancedOwnsText);
    play(programs[1],1,key[1].down,p.key[1].down,!state.composing&&!vaultArmed&&!advancedOwnsText);
    for(unsigned i=0;i<2;++i)for(auto &slot:advanced[i].slots){
      if(slot.program.id<0)continue;
      const bool down=slot.timed?timed[i][slot.layer][slot.row].active:
        (dynamic[i].activeRows(slot.layer)&(1u<<slot.row))!=0;
      const bool mayCompose=!vaultArmed&&!state.composing&&(!advancedOwnsText||slot.program.composing());
      play(slot.program,i,down,down,mayCompose);
    }
    applyScriptKeyControls(p.ext,keyboard,ms,pressCount);
    state.scriptLocks=keyboard.lockTarget;
    state.textReport();
    return state;
  }
};
}
