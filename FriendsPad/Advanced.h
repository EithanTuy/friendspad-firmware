#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include "OledAnimation.h"

namespace fp {
// FPGA / external drivers are unnecessary for these two Hall inputs.
enum Socd : uint8_t { Independent, Neutral, LastInput, FirstInput, LeftPriority, RightPriority, Deeper, LastOverride, BottomOut };
enum ActionMode : uint8_t {
  Direct, Toggle, TapHold, Depth, Sequence, Media, Mouse, LayerHold, LayerToggle, Gamepad,
  PressRelease, Absolute, RelativeMouse, TravelAxis, GamepadHat, NumLockLayer, LockShortcut, RadialButton,
  SequenceWithParameters, DynamicKeystrokes, DeviceControl, MultiTap, TimedToggle,
  TwoStep, OrderedKeys, CyclingKeys, ShortcutSeries, LayerSelect, TimedShortcut, MediaRepeat, SayoMouseTravel
};
inline bool travelMode(unsigned mode){return mode==TravelAxis||mode==SayoMouseTravel;}
inline bool timedMode(unsigned mode){return mode==MultiTap||mode==TimedToggle;}
inline bool keyPattern(unsigned mode){return (mode>=TwoStep&&mode<=ShortcutSeries)||mode==TimedShortcut;}
// Keep the command numbers used by Sayo backup mode 63.
enum DeviceCommand : uint8_t {
  LedOn=1, LedOff=2, LedToggle=3, LedBrighter=16, LedDimmer=17,
  LedFaster=18, LedSlower=19, LedNextEffect=20, ToggleSocd=252
};
inline bool validDeviceCommand(unsigned command){
  return (command>=LedOn&&command<=LedToggle)||(command>=LedBrighter&&command<=LedNextEffect)||command==ToggleSocd;
}
enum TravelAlignment : uint8_t { CenterNegative, CenterPositive, NegativePositive, PositiveNegative };
constexpr unsigned GamepadButtons=128, GamepadAxes=6, GamepadButtonBytes=GamepadButtons/8;
constexpr unsigned MouseButtonMask=31;
enum HidFeature : uint8_t { HidConsumer=2, HidRelative=4, HidGamepad=8, HidAbsolute=16, HidRadial=64 };
constexpr uint8_t HidDefault=HidConsumer|HidRelative|HidGamepad|HidAbsolute;
constexpr uint8_t HidOptional=HidDefault|HidRadial;
constexpr uint8_t LegacyTravelAxes=1;
constexpr uint8_t UsbPowerOnDelay=32;
constexpr uint8_t AzertyText=128;
inline uint8_t enabledHid(uint8_t options) {return (HidDefault&~options)|(options&HidRadial);}
constexpr uint8_t NumLockBit=1, CapsLockBit=2, ScrollLockBit=4, UnknownLocks=255;
enum LockResult : uint8_t { LockUnused, LockCompleted, LockCancelled, LockUnavailable, LockUnconfirmed };
enum DisplayMode : uint8_t { Standard, Text, Counts, Graphic, Bars, AnimatedGraphic };

struct Analog {
  static constexpr uint8_t GlobalRt=0x80;
  static constexpr uint8_t RangedRt=0x80;
  static constexpr uint8_t CurveMask=0x03, SampleLowMask=0x7c, SampleHighBit=0x80;
  static constexpr unsigned MaxSamples=40;
  uint8_t rest=3, fixedRelease=0, rtStart=3,rtEnd=100,curve=0,smoothing=3;
  bool globalRt() const {return curve&GlobalRt;}
  bool rangedRt() const {return rtStart&RangedRt;}
  unsigned rangeStart() const {return rtStart&~RangedRt;}
  unsigned responseCurve() const {return curve&CurveMask;}
  unsigned smoothingDivisor() const {return smoothing&~SampleHighBit;}
  // The sample count uses spare bits in the existing Hall record.
  unsigned samples() const {return ((curve&SampleLowMask)>>2)|((smoothing&SampleHighBit)>>2);}
  bool ok() const {
    return rest<=12 && fixedRelease<=94 && rangeStart()<=rtEnd && rtEnd<=100 &&
      !(globalRt()&&rangedRt()) && responseCurve()<=2 &&
      smoothingDivisor()>=1 && smoothingDivisor()<=8 && samples()<=MaxSamples;
  }
  bool usesExtendedRange() const {return rangedRt()||rangeStart()<rest||rangeStart()>40||rtEnd<60;}
};
enum HallThreshold : uint8_t { HallActuation, HallRelease, HallPressDelta, HallReleaseDelta, HallRest, HallStart, HallEnd };
struct FineHall {
  static constexpr uint32_t Enabled=1u<<28;
  // Each signed nibble corrects the corresponding whole-percent field in permille.
  uint32_t word=0;
  bool enabled() const {return word&Enabled;}
  int correction(HallThreshold threshold) const {
    const int nibble=(word>>(4*threshold))&15;
    return !enabled()?0:nibble<8?nibble:nibble-16;
  }
  int resolve(HallThreshold threshold,int percent) const {return 10*percent+correction(threshold);}
  bool valid() const {
    if(!word)return true;
    if(!enabled()||(word&0xe0000000u))return false;
    for(unsigned i=0;i<=HallEnd;++i){
      const int value=correction(HallThreshold(i));
      if(value<-5||value>4)return false;
    }
    return true;
  }
};
struct MetricHall {
  static constexpr uint16_t AutomaticRelease=0xffff;
  uint16_t um[7]={};
  bool enabled() const {return um[HallActuation]!=0;}
  unsigned operator[](HallThreshold point) const {return um[point];}
  bool valid(unsigned travel) const {
    if(!enabled()){
      for(auto distance:um)if(distance)return false;
      return true;
    }
    return um[HallActuation]<=travel&&
      (um[HallRelease]==AutomaticRelease||um[HallRelease]<um[HallActuation])&&
      (bool(um[HallPressDelta])==bool(um[HallReleaseDelta]))&&
      um[HallPressDelta]<=travel&&um[HallReleaseDelta]<=travel&&um[HallRest]<=travel&&
      um[HallStart]<=um[HallEnd]&&um[HallEnd]<=travel;
  }
};
struct Action {
  // A keyboard usage is paired with an independent modifier mask.
  // Relative mouse uses code as a button mask, the next four bytes as signed deltas,
  // and holdTicks as a repeat interval in ms. Travel axis uses code as the target,
  // mods as the alignment, and extraCode and holdTicks for relative mouse rate.
  // Lock shortcut stores three two-bit policies each in extraCode and extraMods.
  // Parameterized sequences use code, mods, extraCode and extraMods as V0–V3.
  uint8_t mode=Direct, code=0, mods=0, extraCode=0, extraMods=0, depth=70;
  uint8_t holdTicks=18, sequence=0;
};
struct Step {
  uint8_t key=0,mods=0,ticks=0; // Timed taps use 10 ms units. Script events use milliseconds.
};
enum StepOp : uint8_t {
  Repeat=240, WhileHeld, SkipOnRelease, MediaStep, MouseStep,
  KeyDown, KeyUp, SetModifiers, SetButtons, SetMedia, ScriptMode, SleepMs, UnicodeHex, Jump,
  GamepadDown, GamepadUp
};
constexpr uint8_t EnterJogMode=4; // ScriptMode operand for an executable instruction.
enum FlowOp : uint8_t {
  WindowsGbk=99, PrintRegister, RomRange, RomBytes, SyncReport, LoadLow, LoadHigh=120, CopyRegister=136, AddImmediate, SubImmediate, Increment, Decrement,
  JumpIfZero, JumpIfNonzero, DecrementJump, WaitForKey, EndIfKey, EndProgram, FlowJump,
  SleepRegister, KeyDownRegister, KeyUpRegister, SetModifierBits, ClearModifierBits,
  SetButtonBits, ClearButtonBits, PressConsumer, ReleaseConsumer, DivideAB, SubRegister, AddRegister
};
enum ReportSyncMode : uint8_t { ForceReports, WaitForReports };
enum MathOperation : uint8_t {
  AddValue, SubValue, AndValue, OrValue, XorValue, MulValue, DivValue, ModValue, ShiftLeft, ShiftRight
};
enum MathOp : uint8_t {
  MathRegister=160, MathImmediate=MathRegister+10, MathLiteral=MathImmediate+10,
  MathTriple=MathLiteral+5, LiteralLow=MathTriple+8, LiteralHigh, LoadOperand,
  InvertRegister, SwapRegisters, CompareRegisters, CompareUnequal, JumpCarry, JumpNoCarry, JumpUnequal,
  CallProgram, ReturnProgram, PushRegister, PopRegister, SignExtend8, SignExtend16, MultiplyAB, MathLimit
};
enum RegisterOp : uint8_t { StoreOperand=MathLimit, ReloadParameter, RegisterOpLimit };
enum ScriptHidOp : uint8_t {
  MouseMoveImmediate=RegisterOpLimit, MouseMoveRegister, GamepadAxisLiteral, GamepadAxisRegister,
  PointerLiteral, PointerRegister, DialImmediate, DialRegister, HidControlRegister, ScriptHidLimit
};
constexpr uint8_t PointerPixels=1, PointerPixelRegisterBase=2;
enum ScriptMemoryOp : uint8_t { AllocateScriptMemory=ScriptHidLimit, FreeScriptMemory, ScriptMemoryLimit };
enum ScriptTimingOp : uint8_t {
  CompareSignedGreater=232, CompareSignedLess, JumpCompared, RandomDelay,
  ScaledRegisterDelay, RandomRegisterDelay, ScriptTimingLimit
};
enum ScriptAddressOp : uint8_t { SourceAddress=223, ReadProgramCounter=238, JumpRegister=239 };
enum RegisterJumpCondition : uint8_t { IfCarry, IfNoCarry, IfDifferent, IfCompared, IfNotCompared, RegisterJumpLimit };
constexpr uint8_t TransferSequence=RegisterJumpLimit;
constexpr unsigned ThreadIds=4;
constexpr uint8_t FirstThread=TransferSequence+1;
constexpr uint8_t StartKeyScript=FirstThread+ThreadIds, StopKeyScript=StartKeyScript+1;
constexpr uint8_t UnsignedCompare=0x80;
enum ScriptControl : uint8_t {
  ModifierDown, ModifierUp, MouseButtonDown, MouseButtonUp, ConsumerDown, ConsumerUp,
  ControllerDown, ControllerUp, ScriptControlLimit
};
constexpr unsigned ScriptMouseAxes=3;
enum ScriptRegister : uint8_t {
  TriggerIO=16, PressCount, TimeMs, TimeSeconds, KeyboardLEDs, Zero,
  ParameterFirst, ParameterEnd=ParameterFirst+4, GlobalSize=ParameterEnd, GlobalFirst,
  RegisterLimit=GlobalFirst+64, IndirectFirst=RegisterLimit, IndirectLimit=IndirectFirst+24,
  RandomRegister=IndirectLimit, ScriptAddress, RomByte, KeyboardLayer, HallTravel,
  SelectedLed, SelectedLedColor, AllLedColor, RegisterOperandLimit
};
inline bool scriptParameter(unsigned address){return address>=ParameterFirst&&address<ParameterEnd;}
inline bool indirectRegister(unsigned address){return address>=IndirectFirst&&address<IndirectLimit;}
inline bool scriptLightRegister(unsigned address){return address>=SelectedLed&&address<=AllLedColor;}
inline bool writableRegister(unsigned address){
  return address<TriggerIO||(address>=ParameterFirst&&address<=RandomRegister)||
         address==KeyboardLEDs||address==KeyboardLayer||address==HallTravel||scriptLightRegister(address);
}
inline bool readableRegister(unsigned address){return address<RegisterOperandLimit;}
constexpr unsigned SeqCount=4, LegacySeqSteps=24, SeqSteps=96;
constexpr uint32_t ScriptRomBase=0x53410000u;
inline uint32_t scriptRomAddress(unsigned slot){return ScriptRomBase+(uint32_t(slot)<<16);}
constexpr unsigned LegacyExtBytes=1436;
constexpr unsigned ScriptExtBytes=2300, MatchExtBytes=2304, MaxRtMatchUs=8000;
constexpr unsigned KeyboardDksExtBytes=2400, DeviceControlExtBytes=2416, LayerSocdExtBytes=2428;
constexpr unsigned TimedExtBytes=2468, MaxSwitchTravelUm=8000, MinSwitchTravelUm=500;
constexpr unsigned HallTravelExtBytes=2472, FineHallExtBytes=2480, MetricHallExtBytes=2508;
constexpr unsigned ReleaseDelayExtBytes=2512;
constexpr uint8_t InheritSocd=255;
struct SocdPair {
  uint8_t mode=InheritSocd, bottomChord=0;
  uint16_t bottomBand[2]={20,20};
};
enum DksOutput : uint8_t { DksKeyboard, DksMedia, DksGamepad, DksMouse, DksSequenceFirst,
                           DksDevice=DksSequenceFirst+SeqCount, DksOutputEnd };
inline bool dksSequence(unsigned output){return output>=DksSequenceFirst&&output<DksDevice;}
struct Keystrokes {
  uint16_t shallow=250, deep=700;
  struct Row {uint8_t mods=0, codes[3]={}, events=0;};
  Row rows[4];
};
struct TimedOutput {
  uint8_t kind=DksKeyboard, value=0, codes[3]={};
};
inline bool flowOp(unsigned opcode){
  return (opcode>=WindowsGbk&&opcode<=SourceAddress)||(opcode>=CompareSignedGreater&&opcode<=JumpRegister);
}
inline bool romStep(unsigned opcode){return opcode==RomRange||opcode==RomBytes;}
inline bool romRegister(unsigned address){return address==ScriptAddress||address==RomByte;}
inline bool comparisonOp(unsigned op){return op==CompareSignedGreater||op==CompareSignedLess;}
inline bool pixelPointer(const Step &s){return s.key==PointerLiteral&&s.mods>=PointerPixels;}
inline bool pixelPointerRegisters(const Step &s){return s.key==PointerLiteral&&s.mods>=PointerPixelRegisterBase;}
inline uint8_t firstRegister(const Step &s){
  if(pixelPointerRegisters(s))return s.mods-PointerPixelRegisterBase;
  return comparisonOp(s.key)?s.mods&~UnsignedCompare:s.mods;
}
inline bool transfersSequence(const Step &s){return s.key==JumpRegister&&s.ticks==TransferSequence;}
inline bool startsThread(const Step &s){return s.key==JumpRegister&&s.ticks>=FirstThread&&s.ticks<FirstThread+ThreadIds;}
inline bool controlsKeyScript(const Step &s){return s.key==JumpRegister&&(s.ticks==StartKeyScript||s.ticks==StopKeyScript);}
inline bool needsProgramAddress(const Step &s){
  return s.key==ReadProgramCounter||(s.key==JumpRegister&&!transfersSequence(s)&&!controlsKeyScript(s));
}
inline bool scriptAddressOp(const Step &s){
  return s.key==SourceAddress||needsProgramAddress(s)||(comparisonOp(s.key)&&(s.mods&UnsignedCompare));
}
inline bool mathOp(unsigned opcode){return opcode>=MathRegister&&opcode<MathLimit;}
inline bool scriptHidOp(unsigned opcode){return opcode>=MouseMoveImmediate&&opcode<ScriptHidLimit;}
struct ScreenArea {
  static constexpr uint16_t DefaultRight=1920, DefaultBottom=1080;
  uint16_t left=0, top=0, right=DefaultRight, bottom=DefaultBottom;
  bool custom() const {return left||top||right!=DefaultRight||bottom!=DefaultBottom;}
  static uint16_t coordinate(uint16_t raw,unsigned negativeExtent,unsigned positiveExtent){
    const bool negative=raw>=0x8000;
    const unsigned extent=negative?negativeExtent:positiveExtent;
    const unsigned pixels=negative?0x10000u-raw:raw;
    const unsigned bounded=pixels>extent?extent:pixels;
    // Sayo scales each sign using its own extent. Translate its signed HID
    // report to the unsigned range of the FriendsPad absolute collection.
    const int signedMagnitude=extent?bounded*(32767000u/extent)/1000:0;
    const int report=negative?-signedMagnitude:signedMagnitude;
    return (report+32768)/2;
  }
};
struct Extended {
  uint8_t socd=Independent,display=Standard,dimSeconds=60,layerBoot=0;
  uint8_t mediaUp=1,mediaDown=2,oledX=0,oledY=0;
  Analog analog[2];
  Action maps[2][2];
  Step sequence[SeqCount][LegacySeqSteps];
  char caption[24]={};
  uint8_t bitmap[BitmapBytes]={};
  uint8_t ledMode=0, ledR=22, ledG=96, ledB=80, ledLevel=32, ledRate=30;
  // Bit 0 is the original Hall-to-X/Y setting. Bits 1–4 disable HID collections.
  // Bit 5 delays USB startup, bit 6 enables the radial controller, and bit 7 selects AZERTY text.
  uint8_t usbOptions=0, reportDelay=1;
  // Four ordered overlays on top of the base screen. Row is in 8px units.
  struct Overlay {
    uint8_t widget=0,x=0,row=0,event=0;
  } overlays[4];
  struct DepthUp {
    uint8_t shallow=0,shallowMods=0,deep=0,deepMods=0;
  } depthUp[2][2];
  struct Target {
    uint8_t x=50,y=50;
  } pointer[2][2];
  // Keep the original 1436-byte profile as a prefix for older firmware and browsers.
  Step tail[SeqCount][SeqSteps-LegacySeqSteps];
  uint16_t rtMatchUs[2]={};
  Keystrokes dynamic[2][2];
  uint8_t dynamicOutput[2][2][4]={};
  SocdPair socdPair[2];
  TimedOutput timed[2][2][2]; // Layer, physical key, then tap and hold.
  uint16_t switchTravelUm[2]={};
  FineHall fineHall[2];
  MetricHall metricHall[2];
  uint8_t releaseDelayMs=0, timingReserved[3]={};
  ScreenArea screenArea;
  Step &step(unsigned slot,unsigned i){return i<LegacySeqSteps?sequence[slot][i]:tail[slot][i-LegacySeqSteps];}
  const Step &step(unsigned slot,unsigned i) const {return i<LegacySeqSteps?sequence[slot][i]:tail[slot][i-LegacySeqSteps];}
};
static_assert(offsetof(Extended,tail)==LegacyExtBytes&&offsetof(Extended,rtMatchUs)==ScriptExtBytes&&
              offsetof(Extended,dynamic)==MatchExtBytes&&sizeof(Keystrokes)==24&&
              offsetof(Extended,dynamicOutput)==KeyboardDksExtBytes&&
              offsetof(Extended,socdPair)==DeviceControlExtBytes&&
              offsetof(Extended,timed)==LayerSocdExtBytes&&sizeof(TimedOutput)==5&&
              offsetof(Extended,switchTravelUm)==TimedExtBytes&&offsetof(Extended,fineHall)==HallTravelExtBytes&&
              offsetof(Extended,metricHall)==FineHallExtBytes&&sizeof(MetricHall)==14&&
              offsetof(Extended,releaseDelayMs)==MetricHallExtBytes&&
              offsetof(Extended,screenArea)==ReleaseDelayExtBytes&&sizeof(ScreenArea)==8&&sizeof(Extended)==2520,
              "Check the published extension formats");
inline bool usesRtMatch(const Extended &e){return e.rtMatchUs[0]||e.rtMatchUs[1];}
inline bool usesFineHall(const Extended &e){return e.fineHall[0].word||e.fineHall[1].word;}
inline bool usesMetricHall(const Extended &e){return e.metricHall[0].enabled()||e.metricHall[1].enabled();}
inline bool usesScreenArea(const Extended &e){
  if(e.screenArea.custom())return true;
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index)
    if(pixelPointer(e.step(slot,index)))return true;
  return false;
}
inline bool usesGlobalRt(const Extended &e){return e.analog[0].globalRt()||e.analog[1].globalRt();}
inline bool usesHallSampling(const Extended &e){return e.analog[0].samples()||e.analog[1].samples();}
inline bool usesExtendedRtRange(const Extended &e){
  return e.analog[0].usesExtendedRange()||e.analog[1].usesExtendedRange();
}
inline bool usesDynamicProfile(const Extended &e){
  const Keystrokes defaults;
  for(unsigned layer=0;layer<2;++layer)for(unsigned key=0;key<2;++key)
    if(e.maps[layer][key].mode==DynamicKeystrokes||memcmp(&defaults,&e.dynamic[layer][key],sizeof defaults))return true;
  return false;
}
inline bool usesDksOutputs(const Extended &e){
  for(const auto &layer:e.dynamicOutput)for(const auto &key:layer)for(unsigned output:key)if(output)return true;
  return false;
}
inline bool usesDeviceControls(const Extended &e){
  for(unsigned layer=0;layer<2;++layer)for(unsigned key=0;key<2;++key){
    if(e.maps[layer][key].mode==DeviceControl)return true;
    for(unsigned output:e.dynamicOutput[layer][key])if(output==DksDevice)return true;
  }
  return false;
}
inline bool usesLayerSocd(const Extended &e){
  for(const auto &pair:e.socdPair)
    if(pair.mode!=InheritSocd||pair.bottomChord||pair.bottomBand[0]!=20||pair.bottomBand[1]!=20)return true;
  return false;
}
inline bool usesTimedModes(const Extended &e){
  for(unsigned layer=0;layer<2;++layer)for(unsigned key=0;key<2;++key){
    if(timedMode(e.maps[layer][key].mode))return true;
    for(const auto &output:e.timed[layer][key])
      if(output.kind||output.value||output.codes[0]||output.codes[1]||output.codes[2])return true;
  }
  return false;
}
inline bool usesKeyPatternProfile(const Extended &e){
  for(const auto &map:e.maps)for(const auto &a:map)
    if(keyPattern(a.mode)||a.mode==LayerSelect||(a.mode==LayerHold&&a.code==1)||
       (a.mode==TravelAxis&&a.code==GamepadAxes+2))return true;
  return false;
}
inline bool usesTimedShortcuts(const Extended &e){
  for(const auto &map:e.maps)for(const auto &a:map)if(a.mode==TimedShortcut)return true;
  return false;
}
inline bool usesMediaRepeat(const Extended &e){
  for(const auto &map:e.maps)for(const auto &a:map)if(a.mode==MediaRepeat)return true;
  return false;
}
inline bool usesSayoMouseTravel(const Extended &e){
  for(const auto &map:e.maps)for(const auto &action:map)if(action.mode==SayoMouseTravel)return true;
  return false;
}
inline bool usesScriptJog(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned row=0;row<SeqSteps;++row){
    const auto &step=e.step(slot,row);
    if(step.key==ScriptMode&&step.mods==EnterJogMode)return true;
  }
  return false;
}
constexpr unsigned FirstExpandedMedia=23;
// Stored FriendsPad indexes are stable. Extend the end of this HID Consumer table.
constexpr uint16_t MediaUsages[]={0,0xe9,0xea,0xe2,0xcd,0xb5,0xb6,0xb7,0x183,0x18a,0x192,0x221,0x224,0x225,
                                  0x6f,0x70,0x223,0x226,0x227,0x22a,0xb3,0xb4,0xb8,
                                  0x78,0xd1,0xd2,0xd3,0xd7,0xe5,0x152,0x153,0x154,0x155,0x194,0xd0};
constexpr unsigned MediaCount=sizeof(MediaUsages)/sizeof(MediaUsages[0]);
// Sayo's consumer control indices address a different table from the pad's UI.
constexpr uint8_t SayoConsumer[]={
  0,14,15,23,24,25,26,27,3,28,1,2,4,7,6,5,29,30,31,32,8,9,10,33,11,16,12,13,17,18,19
};
inline bool usesExpandedMedia(const Extended &e){
  if(e.mediaUp>=FirstExpandedMedia||e.mediaDown>=FirstExpandedMedia)return true;
  for(unsigned layer=0;layer<2;++layer)for(unsigned key=0;key<2;++key){
    const auto &mapping=e.maps[layer][key];
    if((mapping.mode==Media||mapping.mode==MediaRepeat)&&mapping.code>=FirstExpandedMedia)return true;
    for(unsigned row=0;row<4;++row){
      const auto &step=e.dynamic[layer][key].rows[row];
      if(e.dynamicOutput[layer][key][row]==DksMedia&&step.mods>=FirstExpandedMedia)return true;
    }
    for(const auto &row:e.timed[layer][key])if(row.kind==DksMedia&&row.value>=FirstExpandedMedia)return true;
  }
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned row=0;row<SeqSteps;++row){
    const auto &s=e.step(slot,row);
    if(s.mods<FirstExpandedMedia)continue;
    if(s.key==MediaStep||s.key==SetMedia||s.key==PressConsumer||s.key==ReleaseConsumer)return true;
  }
  return false;
}

inline bool permittedKey(int id) {
  return (id>=4 && id<=49) || (id>=51 && id<=56) ||
         (id>=58 && id<=69) || (id>=73 && id<=82) || (id>=224 && id<=231);
}
inline bool scriptKey(unsigned id) {
  return id>=4 && id<=0xdd;
}
inline unsigned word(const Step &s) {return unsigned(s.mods)|(unsigned(s.ticks)<<8);}
inline int signedDelta(uint8_t n) {return n<128?int(n):int(n)-256;}
inline bool lockPolicies(uint8_t before,uint8_t after) {
  return before<=63&&after<=63;
}
inline bool validMath(const Step &s,unsigned index){
  if(s.key<MathImmediate)return writableRegister(s.mods)&&readableRegister(s.ticks);
  if(s.key<MathLiteral)return writableRegister(s.mods);
  if(s.key<MathTriple)return writableRegister(s.mods)&&!s.ticks;
  if(s.key<LiteralLow)return writableRegister(s.mods)&&readableRegister(s.ticks);
  switch(s.key){
    case LiteralLow:case LiteralHigh:return true;
    case LoadOperand:case PushRegister:return readableRegister(s.mods)&&!s.ticks;
    case InvertRegister:case PopRegister:return writableRegister(s.mods)&&!s.ticks;
    case SwapRegisters:return writableRegister(s.mods)&&writableRegister(s.ticks);
    case SignExtend8:case SignExtend16:return writableRegister(s.mods)&&readableRegister(s.ticks);
    case CompareRegisters:case CompareUnequal:return readableRegister(s.mods)&&readableRegister(s.ticks);
    case JumpCarry:case JumpNoCarry:case JumpUnequal:return s.mods<=SeqSteps&&s.mods!=index&&!s.ticks;
    case CallProgram:return s.mods<SeqSteps&&!s.ticks;
    case ReturnProgram:case MultiplyAB:return !s.mods&&!s.ticks;
    default:return false;
  }
}
inline bool validScriptHid(const Step &s){
  switch(s.key){
    case MouseMoveImmediate:return s.mods<ScriptMouseAxes;
    case MouseMoveRegister:return s.mods<ScriptMouseAxes&&readableRegister(s.ticks);
    case GamepadAxisLiteral:return s.mods<GamepadAxes&&!s.ticks;
    case GamepadAxisRegister:return s.mods<GamepadAxes&&readableRegister(s.ticks);
    case PointerLiteral:return pixelPointerRegisters(s)?readableRegister(firstRegister(s))&&readableRegister(s.ticks):!s.ticks;
    case PointerRegister:return readableRegister(s.mods)&&readableRegister(s.ticks);
    case DialImmediate:return s.mods<=3&&!s.ticks;
    case DialRegister:return readableRegister(s.mods)&&!s.ticks;
    case HidControlRegister:return s.mods<ScriptControlLimit&&readableRegister(s.ticks);
    default:return false;
  }
}
inline bool validFlow(const Step &s,unsigned index){
  if(s.key==WindowsGbk){
    if(!s.ticks)return (s.mods>=32&&s.mods<=126)||s.mods==0x80;
    return s.ticks>=0x81&&s.ticks<=0xfe&&s.mods>=0x40&&s.mods<=0xfe&&s.mods!=0x7f;
  }
  if(s.key==PrintRegister)return readableRegister(s.mods)&&s.ticks<=1;
  if(s.key==RomRange)return !(s.mods&1);
  if(s.key==RomBytes)return true;
  if(s.key==SyncReport)return s.mods<=WaitForReports&&!s.ticks;
  if(s.key<CopyRegister)return true; // The opcode selects the destination register.
  if(mathOp(s.key))return validMath(s,index);
  if(scriptHidOp(s.key))return validScriptHid(s);
  switch(s.key){
    case CopyRegister:case SubRegister:case AddRegister:return writableRegister(s.mods)&&readableRegister(s.ticks);
    case AddImmediate:case SubImmediate:return writableRegister(s.mods);
    case Increment:case Decrement:return writableRegister(s.mods)&&!s.ticks;
    case JumpIfZero:case JumpIfNonzero:return readableRegister(s.mods)&&s.ticks<=SeqSteps&&s.ticks!=index;
    case DecrementJump:return writableRegister(s.mods)&&s.ticks<=SeqSteps;
    case WaitForKey:return s.mods<=1&&!s.ticks;
    case EndIfKey:return s.mods<=2&&!s.ticks;
    case EndProgram:case DivideAB:return !s.mods&&!s.ticks;
    case FlowJump:return s.mods<=SeqSteps&&s.mods!=index&&!s.ticks;
    case SleepRegister:case KeyDownRegister:case KeyUpRegister:return readableRegister(s.mods)&&!s.ticks;
    case SetModifierBits:case ClearModifierBits:return s.mods>0;
    case SetButtonBits:case ClearButtonBits:return s.mods>0&&s.mods<=MouseButtonMask;
    case PressConsumer:case ReleaseConsumer:return s.mods>0&&s.mods<MediaCount;
    case StoreOperand:return writableRegister(s.mods)&&!s.ticks;
    case ReloadParameter:return scriptParameter(s.mods)&&!s.ticks;
    case AllocateScriptMemory:case FreeScriptMemory:return writableRegister(s.mods)&&!s.ticks;
    case CompareSignedGreater:case CompareSignedLess:return readableRegister(firstRegister(s))&&readableRegister(s.ticks);
    case JumpCompared:return s.mods<=SeqSteps&&s.mods!=index&&!s.ticks;
    case RandomDelay:return true;
    case ScaledRegisterDelay:return readableRegister(s.mods)&&!s.ticks;
    case RandomRegisterDelay:return readableRegister(s.mods)&&(s.ticks==0||s.ticks==3);
    case SourceAddress:return true;
    case ReadProgramCounter:return writableRegister(s.mods)&&!s.ticks;
    case JumpRegister:
      if(controlsKeyScript(s))return s.mods<=2;
      return transfersSequence(s)?s.mods<SeqCount:readableRegister(s.mods)&&(s.ticks<RegisterJumpLimit||startsThread(s));
    default:return false;
  }
}
inline bool requiresFlowProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned i=0;i<SeqSteps;++i){
    const auto &s=e.step(slot,i);
    if(flowOp(s.key)||(i>=LegacySeqSteps&&(s.key||s.mods||s.ticks)))return true;
    if(i<LegacySeqSteps&&((s.key==Jump||s.key==SkipOnRelease)&&s.mods>LegacySeqSteps))return true;
  }
  return false;
}
inline bool usesScriptThreads(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned row=0;row<SeqSteps;++row)
    if(startsThread(e.step(slot,row)))return true;
  return false;
}
inline bool usesWindowsGbk(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned row=0;row<SeqSteps;++row)
    if(e.step(slot,row).key==WindowsGbk)return true;
  return false;
}
inline bool usesScriptKeyControl(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned row=0;row<SeqSteps;++row)
    if(controlsKeyScript(e.step(slot,row)))return true;
  return false;
}
inline bool requiresMathProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned i=0;i<SeqSteps;++i)
    if(mathOp(e.step(slot,i).key))return true;
  return false;
}
inline bool requiresScriptHidProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index)
    if(scriptHidOp(e.step(slot,index).key))return true;
  return false;
}
inline unsigned registerFields(const Step &s){
  const unsigned opcode=s.key;
  if(pixelPointerRegisters(s))return 3;
  if((opcode>=MathRegister&&opcode<MathImmediate)||(opcode>=MathTriple&&opcode<LiteralLow))return 3;
  if(opcode>=MathImmediate&&opcode<MathTriple)return 1;
  switch(opcode){
    case CopyRegister:case AddRegister:case SubRegister:case SwapRegisters:case CompareRegisters:case CompareUnequal:
    case SignExtend8:case SignExtend16:case PointerRegister:case CompareSignedGreater:case CompareSignedLess:return 3;
    case AddImmediate:case SubImmediate:case Increment:case Decrement:case JumpIfZero:case JumpIfNonzero:
    case DecrementJump:case SleepRegister:case KeyDownRegister:case KeyUpRegister:case LoadOperand:
    case InvertRegister:case PushRegister:case PopRegister:case StoreOperand:case DialRegister:
    case AllocateScriptMemory:case FreeScriptMemory:case ScaledRegisterDelay:case RandomRegisterDelay:
    case ReadProgramCounter:case JumpRegister:case PrintRegister:return 1;
    case MouseMoveRegister:case GamepadAxisRegister:case HidControlRegister:return 2;
    default:return 0;
  }
}
inline unsigned registerWriteFields(unsigned opcode){
  if(opcode>=MathRegister&&opcode<LiteralLow)return 1;
  switch(opcode){
    case SwapRegisters:return 3;
    case CopyRegister:case AddRegister:case SubRegister:case AddImmediate:case SubImmediate:
    case Increment:case Decrement:case DecrementJump:case StoreOperand:case InvertRegister:case PopRegister:
    case AllocateScriptMemory:case FreeScriptMemory:case SignExtend8:case SignExtend16:case ReadProgramCounter:return 1;
    default:return 0;
  }
}
inline bool writesKeyboardLocks(const Step &s){
  const unsigned fields=registerWriteFields(s.key);
  return ((fields&1)&&s.mods==KeyboardLEDs)||((fields&2)&&s.ticks==KeyboardLEDs);
}
inline bool requiresScriptKeyboardProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    const unsigned fields=registerFields(s);
    if(((fields&1)&&firstRegister(s)==KeyboardLayer)||((fields&2)&&s.ticks==KeyboardLayer)||writesKeyboardLocks(s))return true;
  }
  return false;
}
inline bool usesHallTravelProfile(const Extended &e){
  if(e.switchTravelUm[0]||e.switchTravelUm[1])return true;
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    const unsigned fields=registerFields(s);
    if(((fields&1)&&firstRegister(s)==HallTravel)||((fields&2)&&s.ticks==HallTravel))return true;
  }
  return false;
}
inline bool usesRegisterPrintProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index)
    if(e.step(slot,index).key==PrintRegister)return true;
  return false;
}
inline bool usesScriptLightProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    const unsigned fields=registerFields(s);
    if(((fields&1)&&scriptLightRegister(firstRegister(s)))||
       ((fields&2)&&scriptLightRegister(s.ticks)))return true;
  }
  return false;
}
inline bool requiresScriptMemoryProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    if(s.key==AllocateScriptMemory||s.key==FreeScriptMemory)return true;
    const unsigned fields=registerFields(s);
    if(((fields&1)&&indirectRegister(firstRegister(s)))||((fields&2)&&indirectRegister(s.ticks)))return true;
  }
  return false;
}
inline bool requiresScriptTimingProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    if(s.key>=CompareSignedGreater&&s.key<ScriptTimingLimit)return true;
    const unsigned fields=registerFields(s);
    if(((fields&1)&&firstRegister(s)==RandomRegister)||((fields&2)&&s.ticks==RandomRegister))return true;
  }
  return false;
}
inline bool requiresScriptAddressProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index)
    if(scriptAddressOp(e.step(slot,index)))return true;
  return false;
}
inline bool requiresSequenceTransferProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index)
    if(transfersSequence(e.step(slot,index)))return true;
  return false;
}
inline bool requiresReportSyncProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index)
    if(e.step(slot,index).key==SyncReport)return true;
  return false;
}
inline bool requiresScriptRomProfile(const Extended &e){
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    const unsigned fields=registerFields(s);
    if(romStep(s.key)||((fields&1)&&romRegister(firstRegister(s)))||((fields&2)&&romRegister(s.ticks)))return true;
  }
  return false;
}
inline bool validScriptRom(const Extended &e,unsigned slot){
  uint32_t offset=0;
  bool inRom=false, needsData=false, gap=false;
  for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    if(s.key==RomRange){
      if(needsData||gap||word(s)<offset)return false;
      offset=word(s);inRom=needsData=true;
    }else if(s.key==RomBytes){
      if(!inRom||gap||offset>=65536u)return false;
      offset+=2;needsData=false;
    }else if(!s.key&&!s.mods&&!s.ticks){
      if(needsData)return false;
      gap=true;
    }else if(inRom){
      return false;
    }
  }
  return !needsData;
}
inline bool validScriptAddresses(const Extended &e,unsigned slot){
  int last=-1;
  bool needsNext=false;
  for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    if(s.key==SourceAddress){
      const int address=word(s);
      if(address<=last||(last<0&&address!=0))return false;
      last=address;
      needsNext=false;
    }else if(needsProgramAddress(s)){
      if(last<0)return false;
      if(s.key==ReadProgramCounter)needsNext=true;
    }
  }
  return !needsNext;
}
inline bool requiresRegisterProfile(const Extended &e){
  for(const auto &map:e.maps)for(const auto &a:map)if(a.mode==SequenceWithParameters)return true;
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned index=0;index<SeqSteps;++index){
    const auto &s=e.step(slot,index);
    if(s.key==StoreOperand||s.key==ReloadParameter)return true;
    const unsigned fields=registerFields(s);
    if(((fields&1)&&firstRegister(s)>=ParameterFirst)||((fields&2)&&s.ticks>=ParameterFirst))return true;
  }
  return false;
}
inline bool validOutput(unsigned type,unsigned value,const uint8_t codes[3]){
  if(type>=DksOutputEnd)return false;
  if(type==DksKeyboard)for(unsigned code=0;code<3;++code)
    if(codes[code]&&!scriptKey(codes[code]))return false;
  if(type==DksMedia)return value&&value<MediaCount;
  if(type==DksGamepad)return value&&value<=GamepadButtons;
  if(type==DksMouse)return value<=MouseButtonMask&&codes[0]!=128&&codes[1]!=128&&codes[2]!=128;
  if(type==DksDevice)return validDeviceCommand(value);
  return true;
}
inline bool validKeyPattern(const Action &a){
  const auto key=[](unsigned usage){return !usage||scriptKey(usage);};
  if(a.mode==TimedShortcut)return key(a.code)&&!a.extraCode&&!a.extraMods;
  if(a.mode==TwoStep)return key(a.mods)&&key(a.extraMods);
  if(a.mode==ShortcutSeries)return key(a.mods)&&key(a.extraCode)&&key(a.extraMods);
  if(a.mode==CyclingKeys)return key(a.code)&&key(a.mods)&&key(a.extraCode);
  return key(a.code)&&key(a.mods)&&key(a.extraCode)&&key(a.extraMods);
}
inline bool valid(const Extended &e) {
  if(e.socd>BottomOut || e.display>AnimatedGraphic || e.layerBoot>1 || e.oledX>127 || e.oledY>7 ||
     e.mediaUp>=MediaCount || e.mediaDown>=MediaCount ||
     e.ledMode>4 || !e.ledRate || e.ledRate>100 || (e.usbOptions&~(LegacyTravelAxes|HidOptional|UsbPowerOnDelay|AzertyText)) ||
     !e.reportDelay || e.reportDelay>10) return false;
  for(const auto &overlay:e.overlays)if(overlay.widget>7||overlay.x>127||overlay.row>7||overlay.event>4)return false;
  for(const auto &layer:e.depthUp)for(const auto &release:layer)
    if((release.shallow&&!permittedKey(release.shallow))||(release.deep&&!permittedKey(release.deep)))return false;
  for(const auto &layer:e.pointer)for(const auto &xy:layer)if(xy.x>100||xy.y>100)return false;
  for(const auto &a:e.analog)if(!a.ok())return false;
  for(const auto reserved:e.timingReserved)if(reserved)return false;
  for(unsigned duration:e.rtMatchUs)if(duration>MaxRtMatchUs)return false;
  for(unsigned key=0;key<2;++key){
    const unsigned depth=e.switchTravelUm[key];
    if((depth&&(depth<MinSwitchTravelUm||depth>MaxSwitchTravelUm))||!e.fineHall[key].valid()||
       !e.metricHall[key].valid(depth)||
       (e.fineHall[key].enabled()&&(!depth||e.metricHall[key].enabled())))return false;
    const auto &analog=e.analog[key];
    const auto &fine=e.fineHall[key];
    if(fine.resolve(HallStart,analog.rangeStart())>fine.resolve(HallEnd,analog.rtEnd))return false;
  }
  if(e.display==AnimatedGraphic&&!OledAnimation{e.bitmap}.valid())return false;
  for(const auto &pair:e.socdPair)
    if((pair.mode!=InheritSocd&&pair.mode>BottomOut)||pair.bottomChord>1||
       pair.bottomBand[0]>100||pair.bottomBand[1]>100)return false;
  for(unsigned layer=0;layer<2;++layer)for(unsigned key=0;key<2;++key){
    const auto &profile=e.dynamic[layer][key];
    if(!profile.shallow||profile.shallow>=profile.deep||profile.deep>1000)return false;
    for(unsigned index=0;index<4;++index){
      const auto &row=profile.rows[index];
      if(!validOutput(e.dynamicOutput[layer][key][index],row.mods,row.codes))return false;
    }
    for(const auto &row:e.timed[layer][key])
      if(!validOutput(row.kind,row.value,row.codes))return false;
  }
  for(const auto &map:e.maps)for(const auto &a:map){
    if(a.mode>SayoMouseTravel||a.sequence>=SeqCount)return false;
    if(a.mode==SayoMouseTravel){
      if(a.code<GamepadAxes||a.code>=GamepadAxes+3||a.mods>CenterPositive)return false;
      continue;
    }
    if(a.mode==MediaRepeat){
      if(!a.code||a.code>=MediaCount||!a.mods||a.extraCode||a.extraMods)return false;
      continue;
    }
    if(keyPattern(a.mode)){
      if(!validKeyPattern(a))return false;
      continue;
    }
    if(a.mode==LayerSelect||(a.mode==LayerHold&&a.code==1)){
      if(a.code>1)return false;
      continue;
    }
    if(a.mode==SequenceWithParameters||a.mode==DynamicKeystrokes||timedMode(a.mode))continue;
    if(a.mode==DeviceControl){
      if(!validDeviceCommand(a.code))return false;
      continue;
    }
    if(a.mode==LockShortcut){
      if((a.code&&!permittedKey(a.code))||!lockPolicies(a.extraCode,a.extraMods))return false;
      continue;
    }
    if(a.mode==RelativeMouse){
      if(a.code>MouseButtonMask||a.mods==128||a.extraCode==128||a.extraMods==128||a.depth==128||
         a.holdTicks<5||a.holdTicks>250)return false;
      continue;
    }
    if(a.mode==TravelAxis){
      if(a.code>=GamepadAxes+3||a.mods>PositiveNegative||a.extraCode<1||a.extraCode>127||
         a.holdTicks<5||a.holdTicks>250||(a.code>=GamepadAxes&&a.mods>CenterPositive))return false;
      continue;
    }
    if(a.depth<5||a.depth>100||a.holdTicks<4||a.holdTicks>100||
       (a.extraCode&&!permittedKey(a.extraCode)))return false;
    if(a.mode==Media){if(!a.code||a.code>=MediaCount)return false;}
    else if(a.mode==Mouse){if(a.code<1||a.code>7)return false;}
    else if(a.mode==Gamepad){if(a.code<1||a.code>GamepadButtons)return false;}
    else if(a.mode==GamepadHat){if(a.code<1||a.code>8)return false;}
    else if(a.mode==Absolute){if(a.code>1)return false;}
    else if(a.code && !permittedKey(a.code))return false;
    if((a.mode==Depth||a.mode==TapHold||a.mode==PressRelease)&&!a.extraCode)return false;
  }
  for(unsigned slot=0;slot<SeqCount;++slot)for(unsigned i=0;i<SeqSteps;++i){
    const auto &s=e.step(slot,i);
    if(flowOp(s.key)){if(!validFlow(s,i))return false;continue;}
    if(s.key>=KeyDown){
      switch(s.key){
        case KeyDown:case KeyUp:if(!scriptKey(s.mods))return false;break;
        case SetModifiers:break;
        case SetButtons:if(s.mods>MouseButtonMask)return false;break;
        case SetMedia:if(s.mods>=MediaCount)return false;break;
        case ScriptMode:if(s.ticks||(s.mods!=EnterJogMode&&(i||s.mods<1||s.mods>3)))return false;break;
        case SleepMs:if(!word(s))return false;break;
        case UnicodeHex:{
          const unsigned value=word(s);
          if(value<32||(value>=0xd800&&value<=0xdfff)||value>=0xfffe)return false;
          break;
        }
        case Jump:if(s.ticks||s.mods==i||s.mods>SeqSteps)return false;break;
        case GamepadDown:case GamepadUp:if(!s.mods||s.mods>GamepadButtons)return false;break;
        default:return false;
      }
    }else{
      if(!s.ticks && (s.key||s.mods))return false;
      if(s.key==Repeat || s.key==WhileHeld){if(s.mods>=i)return false;}
      else if(s.key==SkipOnRelease){if(s.mods<=i || s.mods>SeqSteps)return false;}
      else if(s.key==MediaStep){if(!s.mods||s.mods>=MediaCount)return false;}
      else if(s.key==MouseStep){if(!s.mods||s.mods>5)return false;}
      else if(s.key&&!permittedKey(s.key))return false;
    }
  }
  for(unsigned slot=0;slot<SeqCount;++slot)
    if(!validScriptAddresses(e,slot)||!validScriptRom(e,slot))return false;
  for(unsigned i=0;i<sizeof e.caption;++i){
    unsigned c=uint8_t(e.caption[i]);
    if(c&&(c<32||c>126||i==sizeof(e.caption)-1))return false;
  }
  return true;
}
inline int shape(int position,uint8_t curve) {
  if(curve==1)return position*(2000-position)/1000;
  if(curve==2)return position*position/1000;
  return position;
}

struct Arbitration {
  bool prev[2]={};
  int8_t last=-1, first=-1;
  uint8_t blocked=0;
  void reset(){*this=Arbitration{};}
  unsigned enter(bool l,bool r,int leftDepth,int rightDepth,uint8_t policy) {
    const bool now[]={l,r};
    for(int i=0;i<2;++i)if(now[i]&&!prev[i]){
      if(!now[1-i]||!prev[1-i])first=i;
      last=i;
    }
    if(l&&r&&!prev[0]&&!prev[1])first=0;
    if(policy==LastOverride) {
      for(int i=0;i<2;++i)if(!now[i])blocked&=~(1u<<i);
      if(l&&r&&(!prev[0]||!prev[1]))blocked|=last==0?2u:1u;
    }else blocked=0;
    prev[0]=l;prev[1]=r;
    if(!l||!r){
      const unsigned active=(l?1:0)|(r?2:0);
      return policy==LastOverride?active&~blocked:active;
    }
    switch(policy){
      case Neutral:return 0;
      case LastInput:case LastOverride:return last==0?1:2;
      case FirstInput:return first==0?1:2;
      case LeftPriority:return 1;
      case RightPriority:return 2;
      case Deeper:return leftDepth==rightDepth?0:leftDepth>rightDepth?1:2;
      case BottomOut:return leftDepth>=980&&rightDepth>=980?3:last==0?1:2;
      default:return 3;
    }
  }
};
}
