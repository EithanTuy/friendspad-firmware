const LEGACY_EXT_BYTES=1436;
const SCRIPT_EXT_BYTES=LEGACY_EXT_BYTES+4*(sequenceLength-legacySequenceLength)*3;
const MATCH_EXT_BYTES=SCRIPT_EXT_BYTES+4, DKS_BYTES=24;
const DKS_OUTPUT_OFFSET=MATCH_EXT_BYTES+4*DKS_BYTES;
const LAYER_SOCD_OFFSET=DKS_OUTPUT_OFFSET+16, SOCD_PAIR_BYTES=6, INHERIT_SOCD=255;
const TIMED_OFFSET=LAYER_SOCD_OFFSET+2*SOCD_PAIR_BYTES, TIMED_ROW_BYTES=5;
const TIMED_EXT_BYTES=TIMED_OFFSET+8*TIMED_ROW_BYTES, HALL_TRAVEL_EXT_BYTES=TIMED_EXT_BYTES+4;
const FINE_HALL_EXT_BYTES=HALL_TRAVEL_EXT_BYTES+8, METRIC_HALL_EXT_BYTES=FINE_HALL_EXT_BYTES+28;
const RELEASE_DELAY_OFFSET=METRIC_HALL_EXT_BYTES, RELEASE_DELAY_EXT_BYTES=RELEASE_DELAY_OFFSET+4;
const SCREEN_AREA_OFFSET=RELEASE_DELAY_EXT_BYTES, EXT_BYTES=SCREEN_AREA_OFFSET+8, MAX_RT_MATCH_US=8000;
const screenAreaDefault=[0,0,1920,1080];
const MIN_SWITCH_TRAVEL_UM=500, MAX_SWITCH_TRAVEL_UM=8000;
const DKS_KEYBOARD=0, DKS_MEDIA=1, DKS_GAMEPAD=2, DKS_MOUSE=3, DKS_SEQUENCE=4, DKS_DEVICE=8;
const PICK_OFFSET=20, SEQ_OFFSET=52, CAPTION_OFFSET=340, IMAGE_OFFSET=364;
const OPTIONS_OFFSET=1388, DEPTH_UP_OFFSET=1412, POINTER_OFFSET=1428;
const USB_OPTIONS=1394, LEGACY_TRAVEL_AXES=1, STANDARD_HID=30, USB_DELAY=32, RADIAL_DIAL=64;
const AZERTY_TEXT=128;
const textLayouts=['US keyboard','French (Legacy, AZERTY)'];
const azertyText=bytes=>Boolean(bytes[USB_OPTIONS]&AZERTY_TEXT);
const HID_FEATURES=STANDARD_HID|RADIAL_DIAL;
const HALL_DEFAULT=[3,0,3,100,0,3];
const ACTION_DEFAULT=[0,0,0,0,0,70,18,0];
const mediaNames=['Off','Volume up','Volume down','Mute','Play / pause','Next track','Previous track','Stop','Media player','Mail','Calculator','Search','Browser back','Browser forward',
  'Brightness up','Brightness down','Browser home','Browser stop','Browser refresh','Browser favorites','Fast forward','Rewind','Eject',
  'Toggle camera access','Game recording','Save recent game clip','Game screenshot','Game broadcast','Bass boost',
  'Bass up','Bass down','Treble up','Treble down','File Explorer','Open game capture overlay'];
const firstExpandedMedia=23;
const SEQUENCE=4, RELATIVE_MOUSE=12, TRAVEL_AXIS=13, GAMEPAD_HAT=14, NUM_LOCK_LAYER=15, LOCK_SHORTCUT=16, RADIAL_BUTTON=17, PARAMETER_SEQUENCE=18;
const DKS=19, DEVICE_CONTROL=20, MULTI_TAP=21, TIMED_TOGGLE=22;
const TWO_STEP=23, ORDERED_KEYS=24, CYCLING_KEYS=25, SHORTCUT_SERIES=26, LAYER_SELECT=27, LAYER_HOLD=7;
const TIMED_SHORTCUT=28, MEDIA_REPEAT=29, SAYO_MOUSE_TRAVEL=30;
const actionModes=['Key or shortcut','Toggle on press','Tap / hold','Two-stage actuation','Sequence / text','Media','Mouse presets','Hold a layer','Toggle layer 2','Gamepad button','Press and release','Absolute pointer','Relative mouse','Key-to-axis','Gamepad direction','Num Lock virtual layer','Keyboard and locks','Windows Dial button','Script with parameters','Dynamic keystrokes','Device control','Multi-Tap (MT)','Toggle Key (TK)','Two-step key','A+B+C+D','Loop keys','Shortcut ×3','Select a layer','Timed shortcut','Media repeat','Sayo mouse travel'];
const mediaMode=mode=>mode===5||mode===MEDIA_REPEAT;
const travelAxisMode=mode=>mode===TRAVEL_AXIS||mode===SAYO_MOUSE_TRAVEL;
const timedMode=mode=>mode===MULTI_TAP||mode===TIMED_TOGGLE;
const keyPattern=mode=>(mode>=TWO_STEP&&mode<=SHORTCUT_SERIES)||mode===TIMED_SHORTCUT;
const timedOffset=(layer,key)=>TIMED_OFFSET+(layer*2+key)*2*TIMED_ROW_BYTES;
const deviceCommands=new Map([
  [1,'LED on'],[2,'LED off'],[3,'Toggle LED'],[16,'LED brighter'],[17,'LED dimmer'],
  [18,'Breathe faster'],[19,'Breathe slower'],[20,'Next LED effect'],[252,'Toggle SOCD']
]);
const keyboardLocks=['Num Lock','Caps Lock','Scroll Lock'];
const lockPolicies=[['Keep','On','Off','Toggle'],['Keep','On','Off','Restore']];
const mouseNames=['Left click','Right click','Middle click','Scroll up','Scroll down','Move left','Move right'];
const socdNames=['Independent','Neutral on overlap','Last input priority','First input priority','Left priority','Right priority','Deeper switch priority','Last input override','Allow both at bottom-out'];
const screenNames=['Standard','Custom caption','Press counters','Bitmap and caption','Two travel bars','Animation and caption'];
const gamepadButtons=Array.from({length:128},(_,i)=>[i+1,'Button '+(i+1)]);
const hats=['Up','Up-right','Right','Down-right','Down','Down-left','Left','Up-left'];
const axisNames=['Gamepad X','Gamepad Y','Gamepad Z','Gamepad Rx','Gamepad Ry','Gamepad Rz','Mouse X','Mouse Y','Mouse wheel'];
const alignments=['Center to negative','Center to positive','Negative to positive','Positive to negative'];
const mouseAxisLabels=[['Move left','Move right'],['Move down','Move up'],['Scroll down','Scroll up']];
const mouseTarget=target=>target>=6;
const lightModes=['Off','Steady','Key press','Breathing','SOCD overlap'];
const widgets=['Off','Caption','Left travel bar','Right travel bar','Left press counter','Right press counter','Left key state','Right key state'];
const events=['Always','Left pressed','Right pressed','Either pressed','Both released'];

function readScreenArea(bytes){
  return screenAreaDefault.map((_,side)=>{
    const offset=SCREEN_AREA_OFFSET+side*2;
    return wordValue(bytes[offset],bytes[offset+1]);
  });
}
function writeScreenArea(bytes,area){
  for(const [side,extent] of area.entries())bytes.set([extent&255,extent>>8],SCREEN_AREA_OFFSET+side*2);
}
function usesScreenAreaProfile(bytes){
  if(!equal(readScreenArea(bytes),screenAreaDefault))return true;
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(pixelPointerStep(bytes[offset],bytes[offset+1]))return true;
  }
  return false;
}
function extDefaults() {
  const result=new Uint8Array(EXT_BYTES);
  result.set([0,0,60,0,1,2,0,0]);
  for(let k=0;k<2;k++)result.set(HALL_DEFAULT,8+6*k);
  for(let k=0;k<4;k++)result.set(ACTION_DEFAULT,PICK_OFFSET+8*k);
  result.set([0,22,96,80,32,30,0,1],OPTIONS_OFFSET);
  result.fill(50,POINTER_OFFSET,LEGACY_EXT_BYTES);
  for(let offset=MATCH_EXT_BYTES;offset<DKS_OUTPUT_OFFSET;offset+=DKS_BYTES)result.set([250,0,188,2],offset);
  for(let layer=0;layer<2;++layer)result.set([INHERIT_SOCD,0,20,0,20,0],socdPairOffset(layer));
  writeScreenArea(result,screenAreaDefault);
  return result;
}
function sequenceOffset(slot,index=0){
  return index<legacySequenceLength?SEQ_OFFSET+(slot*legacySequenceLength+index)*3:
    LEGACY_EXT_BYTES+(slot*(sequenceLength-legacySequenceLength)+index-legacySequenceLength)*3;
}
function readSequenceBytes(data,slot){
  const bytes=new Uint8Array(sequenceLength*3);
  for(let step=0;step<sequenceLength;++step){
    const address=sequenceOffset(slot,step);
    bytes.set(data.subarray(address,address+3),step*3);
  }
  return bytes;
}
function writeSequenceBytes(data,slot,bytes){
  for(let step=0;step<sequenceLength;++step)
    data.set(bytes.subarray(step*3,step*3+3),sequenceOffset(slot,step));
}
function bytesHex(b) {
  return Array.from(b,value=>value.toString(16).padStart(2,'0')).join('');
}
function decodeBytes(encoded,n) {
  if(typeof encoded!=='string'||encoded.length!==2*n||!/^[\da-f]+$/i.test(encoded))throw Error('The extension data is invalid.');
  return Uint8Array.from({length:n},(_,index)=>parseInt(encoded.slice(index*2,index*2+2),16));
}
function readProfileExtension(encoded){
  if(encoded===undefined)return extDefaults();
  const size=typeof encoded==='string'?encoded.length/2:0;
  if([LEGACY_EXT_BYTES,SCRIPT_EXT_BYTES,MATCH_EXT_BYTES,DKS_OUTPUT_OFFSET,LAYER_SOCD_OFFSET,TIMED_OFFSET,TIMED_EXT_BYTES,
    HALL_TRAVEL_EXT_BYTES,FINE_HALL_EXT_BYTES,METRIC_HALL_EXT_BYTES,RELEASE_DELAY_EXT_BYTES].includes(size)){
    const result=extDefaults();
    result.set(decodeBytes(encoded,size));
    return result;
  }
  return decodeBytes(encoded,EXT_BYTES);
}
function rtMatchUs(bytes,key){
  const offset=SCRIPT_EXT_BYTES+2*key;
  return bytes[offset]+256*bytes[offset+1];
}
function setRtMatchUs(bytes,key,duration){
  bytes.set([duration&255,duration>>8],SCRIPT_EXT_BYTES+key*2);
}
function usesRtMatch(bytes){return Boolean(rtMatchUs(bytes,0)||rtMatchUs(bytes,1));}
function usesDksProfile(bytes){
  if(usesActionMode(bytes,DKS))return true;
  for(let offset=MATCH_EXT_BYTES;offset<DKS_OUTPUT_OFFSET;offset+=DKS_BYTES){
    if(bytes[offset]!==250||bytes[offset+1]||bytes[offset+2]!==188||bytes[offset+3]!==2)return true;
    if(bytes.subarray(offset+4,offset+DKS_BYTES).some(Boolean))return true;
  }
  return false;
}
function usesDksOutputs(bytes){return bytes.subarray(DKS_OUTPUT_OFFSET,LAYER_SOCD_OFFSET).some(Boolean);}
function usesDeviceControls(bytes){
  return usesActionMode(bytes,DEVICE_CONTROL)||bytes.subarray(DKS_OUTPUT_OFFSET,LAYER_SOCD_OFFSET).includes(DKS_DEVICE);
}
function socdPairOffset(layer){return LAYER_SOCD_OFFSET+layer*SOCD_PAIR_BYTES;}
function readSocdPair(bytes,layer){
  const offset=socdPairOffset(layer);
  const [mode,bottom,left,leftHi,right,rightHi]=bytes.subarray(offset,offset+SOCD_PAIR_BYTES);
  return {mode,bottom,bands:[left+256*leftHi,right+256*rightHi]};
}
function writeSocdPair(bytes,layer,{mode,bottom,bands}){
  bytes.set([mode,bottom,bands[0],0,bands[1],0],socdPairOffset(layer));
}
function usesLayerSocd(bytes){
  for(let layer=0;layer<2;++layer){
    const {mode,bottom,bands}=readSocdPair(bytes,layer);
    if(mode!==INHERIT_SOCD||bottom||bands.some(band=>band!==20))return true;
  }
  return false;
}
function usesTimedModes(bytes){
  return usesActionMode(bytes,MULTI_TAP,TIMED_TOGGLE)||bytes.subarray(TIMED_OFFSET,TIMED_EXT_BYTES).some(Boolean);
}
const switchTravelUm=(bytes,key)=>wordValue(bytes[TIMED_EXT_BYTES+key*2],bytes[TIMED_EXT_BYTES+key*2+1]);
const setSwitchTravelUm=(bytes,key,travel)=>bytes.set([travel&255,travel>>8],TIMED_EXT_BYTES+key*2);
const validSwitchTravelUm=travel=>travel===0||Number.isInteger(travel)&&travel>=MIN_SWITCH_TRAVEL_UM&&travel<=MAX_SWITCH_TRAVEL_UM;
const analogHallFields=[hallField.rest,hallField.fixed,hallField.start,hallField.end];
function hallControlBounds(key,field){
  const legacy=connected()&&extended.wireVersion<32;
  switch(field){
    case hallField.start:return [legacy?currentHallPoint(key,hallField.rest):0,
      Math.min(legacy?400:1000,currentHallPoint(key,hallField.end))];
    case hallField.end:return [Math.max(legacy?600:0,currentHallPoint(key,hallField.start)),1000];
    case hallField.fixed:return [0,metricKey(key)||hallMode(extended.data,key)!=='range'?fixedHallMaximum(key):940];
    default:return [0,metricHall(extended.data,key)?1000:120];
  }
}
function usesHallTravelProfile(bytes){
  if(switchTravelUm(bytes,0)||switchTravelUm(bytes,1))return true;
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesHallTravelStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function usesRegisterPrintProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index)
    if(bytes[sequenceOffset(slot,index)]===flowCodes['print-reg'])return true;
  return false;
}
function usesScriptLightProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesScriptLightStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function usesKeyPatternProfile(bytes){
  for(let offset=PICK_OFFSET;offset<SEQ_OFFSET;offset+=8){
    const [mode,code]=bytes.subarray(offset,offset+2);
    if(keyPattern(mode)||mode===LAYER_SELECT||(mode===LAYER_HOLD&&code===1)||
       (mode===TRAVEL_AXIS&&code===8))return true;
  }
  return false;
}
function fullStroke(bytes,offset){
  const key=(offset-8)/6;
  if(rangedRapidTrigger(bytes,key))return hallPoint(null,bytes,key,hallField.start)===0&&hallPoint(null,bytes,key,hallField.end)===1000;
  const {rest,start,end,span}=hallTriggers(cfg,bytes,key);
  return rest===start&&end===span;
}
function usesFlowProfile(bytes){
  for(let offset=LEGACY_EXT_BYTES;offset<SCRIPT_EXT_BYTES;++offset)if(bytes[offset])return true;
  for(let offset=SEQ_OFFSET;offset<CAPTION_OFFSET;offset+=3){
    const op=bytes[offset],arg=bytes[offset+1];
    if(flowOpcode(op)||((op===sequenceOps.goto||op===sequenceOps['if-released'])&&arg>legacySequenceLength))return true;
  }
  return false;
}
function usesMathProfile(bytes){
  for(let slot=0;slot<4;++slot)
    for(let index=0;index<sequenceLength;++index)
      if(mathOpcode(bytes[sequenceOffset(slot,index)]))return true;
  return false;
}
function usesScriptHidProfile(bytes){
  for(let slot=0;slot<4;++slot)
    for(let index=0;index<sequenceLength;++index)
      if(scriptHidOpcode(bytes[sequenceOffset(slot,index)]))return true;
  return false;
}
function usesScriptMemoryProfile(bytes){
  for(let slot=0;slot<4;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesScriptMemoryStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function usesScriptTimingProfile(bytes){
  for(let slot=0;slot<4;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesScriptTimingStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function usesScriptAddressProfile(bytes){
  for(let slot=0;slot<4;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesScriptAddressStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function usesSequenceTransferProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(sequenceTransferStep(bytes[offset],bytes[offset+2]))return true;
  }
  return false;
}
function usesScriptThreadsProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(threadStep(bytes[offset],bytes[offset+2]))return true;
  }
  return false;
}
function usesWindowsGbkProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let row=0;row<sequenceLength;++row)
    if(bytes[sequenceOffset(slot,row)]===flowCodes.gbk)return true;
  return false;
}
function usesScriptKeyControlProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let row=0;row<sequenceLength;++row){
    const offset=sequenceOffset(slot,row);
    if(keyScriptStep(bytes[offset],bytes[offset+2]))return true;
  }
  return false;
}
function usesScriptJogProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let row=0;row<sequenceLength;++row){
    const offset=sequenceOffset(slot,row);
    if(bytes[offset]===sequenceOps.mode&&bytes[offset+1]===enterJogMode)return true;
  }
  return false;
}
function usesReportSyncProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index)
    if(bytes[sequenceOffset(slot,index)]===flowCodes['sync-reports'])return true;
  return false;
}
function usesScriptRomProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesScriptRomStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function usesScriptKeyboardProfile(bytes){
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesScriptKeyboardStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function usesRegisterProfile(bytes){
  if(usesActionMode(bytes,PARAMETER_SEQUENCE))return true;
  for(let slot=0;slot<4;++slot)for(let index=0;index<sequenceLength;++index){
    const offset=sequenceOffset(slot,index);
    if(usesRegisterStep(bytes[offset],bytes[offset+1],bytes[offset+2]))return true;
  }
  return false;
}
function validBoundOutput(output,[value,x,y,wheel]){
  if(output>DKS_DEVICE)return false;
  if(output===DKS_KEYBOARD)return [x,y,wheel].every(code=>!code||keyboardUsage(code));
  if(output===DKS_MEDIA)return value>0&&value<mediaNames.length;
  if(output===DKS_GAMEPAD)return value>0&&value<=gamepadButtons.length;
  if(output===DKS_MOUSE)return value<=31&&![x,y,wheel].includes(128);
  if(output===DKS_DEVICE)return deviceCommands.has(value);
  return true;
}
function validateExtension(bytes){
  const validKey=code=>code===0||bindings.has(code);
  if(bytes.length!==EXT_BYTES||bytes[0]>8||bytes[1]>=screenNames.length||bytes[3]>1||bytes[4]>=mediaNames.length||bytes[5]>=mediaNames.length||bytes[6]>127||bytes[7]>7)return false;
  if(bytes.subarray(RELEASE_DELAY_OFFSET+1,RELEASE_DELAY_EXT_BYTES).some(Boolean))return false;
  for(let key=0;key<2;++key)if(!validSwitchTravelUm(switchTravelUm(bytes,key))||!validFineHall(bytes,key))return false;
  if(bytes[1]===OLED_ANIMATED&&!readOledAnimation(bytes.subarray(IMAGE_OFFSET,OPTIONS_OFFSET)))return false;
  if(bytes[1388]>4||bytes[1393]<1||bytes[1393]>100||(bytes[USB_OPTIONS]&~(HID_FEATURES|LEGACY_TRAVEL_AXES|USB_DELAY|AZERTY_TEXT))||bytes[1395]<1||bytes[1395]>10)return false;
  for(let i=1396;i<DEPTH_UP_OFFSET;i+=4)if(bytes[i]>7||bytes[i+1]>127||bytes[i+2]>7||bytes[i+3]>4)return false;
  for(let i=DEPTH_UP_OFFSET;i<POINTER_OFFSET;i+=4)if(!validKey(bytes[i])||!validKey(bytes[i+2]))return false;
  for(let i=POINTER_OFFSET;i<LEGACY_EXT_BYTES;i++)if(bytes[i]>100)return false;
  for(let i=0;i<2;i++){
    const [rest,reset,topByte,floor,curve]=bytes.slice(8+i*6,13+i*6);
    const top=topByte&~rangedRtFlag;
    const filter=hallSmoothing(bytes,i);
    if(rest>12||reset>94||top>floor||floor>100||(curve&hallResponseMask)>2||
       (rangedRapidTrigger(bytes,i)&&globalRapidTrigger(bytes,i))||
       filter<1||filter>8||hallSamples(bytes,i)>maxHallSamples||rtMatchUs(bytes,i)>MAX_RT_MATCH_US||
       hallPoint(null,bytes,i,hallField.start)>hallPoint(null,bytes,i,hallField.end)||!validMetricHall(bytes,i))return false;
    const {mode,bottom,bands}=readSocdPair(bytes,i);
    if((mode!==INHERIT_SOCD&&mode>8)||bottom>1||bands.some(band=>band>100))return false;
  }
  for(let i=0;i<4;i++){
    const [mode,key,mods,extra,extraMods,deep,ticks,seq]=bytes.subarray(PICK_OFFSET+8*i,PICK_OFFSET+8*(i+1));
    if(mode>=actionModes.length||seq>=4)return false;
    if(mode===SAYO_MOUSE_TRAVEL){
      if(!mouseTarget(key)||key>=axisNames.length||mods>1)return false;
      continue;
    }
    if(mode===MEDIA_REPEAT){
      if(!key||key>=mediaNames.length||!mods||extra||extraMods)return false;
      continue;
    }
    if(mode===TIMED_SHORTCUT){
      if((key&&!keyboardUsage(key))||extra||extraMods)return false;
      continue;
    }
    if(keyPattern(mode)){
      const keys=mode===TWO_STEP?[mods,extraMods]:mode===SHORTCUT_SERIES?[mods,extra,extraMods]:
        mode===CYCLING_KEYS?[key,mods,extra]:[key,mods,extra,extraMods];
      if(!keys.every(usage=>!usage||keyboardUsage(usage)))return false;
      continue;
    }
    if(mode===LAYER_SELECT||(mode===LAYER_HOLD&&key===1)){
      if(key>1)return false;
      continue;
    }
    if(mode===PARAMETER_SEQUENCE||mode===DKS||timedMode(mode))continue;
    if(mode===DEVICE_CONTROL){
      if(!deviceCommands.has(key))return false;
      continue;
    }
    if(mode===LOCK_SHORTCUT){
      if(!validKey(key)||extra>63||extraMods>63)return false;
      continue;
    }
    if(mode===RELATIVE_MOUSE){
      if(key>31||[mods,extra,extraMods,deep].includes(128)||ticks<5||ticks>250)return false;
      continue;
    }
    if(mode===TRAVEL_AXIS){
      if(key>=axisNames.length||mods>=(mouseTarget(key)?2:alignments.length)||extra<1||extra>127||ticks<5||ticks>250)return false;
      continue;
    }
    if(deep<5||deep>100||ticks<4||ticks>100||!validKey(extra))return false;
    if(mode===5&&(key<1||key>=mediaNames.length))return false;
    else if(mode===6&&(key<1||key>mouseNames.length))return false;
    else if(mode===9&&(key<1||key>gamepadButtons.length))return false;
    else if(mode===11&&key>1)return false;
    else if(mode===GAMEPAD_HAT&&(key<1||key>hats.length))return false;
    else if(![5,6,9,11,GAMEPAD_HAT].includes(mode)&&!validKey(key))return false;
    if([2,3,10].includes(mode)&&!extra)return false;
  }
  for(let keyIndex=0;keyIndex<4;++keyIndex){
    const offset=MATCH_EXT_BYTES+keyIndex*DKS_BYTES;
    const shallow=bytes[offset]+256*bytes[offset+1],deep=bytes[offset+2]+256*bytes[offset+3];
    if(!shallow||shallow>=deep||deep>1000)return false;
    for(let row=0;row<4;++row){
      const from=offset+4+row*5,output=bytes[DKS_OUTPUT_OFFSET+keyIndex*4+row];
      if(!validBoundOutput(output,bytes.subarray(from,from+4)))return false;
    }
  }
  for(let from=TIMED_OFFSET;from<TIMED_EXT_BYTES;from+=TIMED_ROW_BYTES)
    if(!validBoundOutput(bytes[from],bytes.subarray(from+1,from+TIMED_ROW_BYTES)))return false;
  for(let slot=0;slot<4;++slot)for(let step=0;step<sequenceLength;++step){
    const i=sequenceOffset(slot,step);
    if(!sequenceStepOK(bytes[i],bytes[i+1],bytes[i+2],step,validKey,mediaNames.length))return false;
  }
  for(let slot=0;slot<sequenceSlotCount;++slot){
    const offset=row=>sequenceOffset(slot,row);
    if(invalidScriptAddressRow(bytes,offset)>=0||invalidScriptRomRow(bytes,offset)>=0)return false;
  }
  for(let i=CAPTION_OFFSET;i<IMAGE_OFFSET;++i) {
    if(bytes[i]&&(bytes[i]<32||bytes[i]>126||i===IMAGE_OFFSET-1))return false;
  }
  return true;
}
function newHidSettings(bytes){
  const firstNewMedia=14;
  if(bytes[4]>=firstNewMedia||bytes[5]>=firstNewMedia)return true;
  for(let offset=PICK_OFFSET;offset<SEQ_OFFSET;offset+=8){
    const mode=bytes[offset],code=bytes[offset+1];
    if(mode>=RELATIVE_MOUSE||(mode===9&&code>32)||(mode===5&&code>=firstNewMedia))return true;
  }
  for(let offset=SEQ_OFFSET;offset<CAPTION_OFFSET;offset+=3){
    const op=bytes[offset],arg=bytes[offset+1];
    if(op>=sequenceOps['gamepad-down']||(op===sequenceOps.click&&arg>3)||(op===sequenceOps.buttons&&arg>7)||
       ([sequenceOps.media,sequenceOps.consumer].includes(op)&&arg>=firstNewMedia))return true;
  }
  return false;
}
function usesActionMode(bytes,...modes){
  for(let offset=PICK_OFFSET;offset<SEQ_OFFSET;offset+=8)if(modes.includes(bytes[offset]))return true;
  return false;
}
function usesExpandedMedia(bytes){
  if(bytes[4]>=firstExpandedMedia||bytes[5]>=firstExpandedMedia)return true;
  for(let key=0;key<4;++key){
    const offset=PICK_OFFSET+8*key;
    if(mediaMode(bytes[offset])&&bytes[offset+1]>=firstExpandedMedia)return true;
    for(let row=0;row<4;++row){
      const value=MATCH_EXT_BYTES+key*DKS_BYTES+4+row*5;
      if(bytes[DKS_OUTPUT_OFFSET+4*key+row]===DKS_MEDIA&&bytes[value]>=firstExpandedMedia)return true;
    }
  }
  for(let row=TIMED_OFFSET;row<TIMED_EXT_BYTES;row+=TIMED_ROW_BYTES)
    if(bytes[row]===DKS_MEDIA&&bytes[row+1]>=firstExpandedMedia)return true;
  for(let slot=0;slot<sequenceSlotCount;++slot)for(let row=0;row<sequenceLength;++row){
    const offset=sequenceOffset(slot,row);
    const op=bytes[offset];
    if(bytes[offset+1]<firstExpandedMedia)continue;
    if(op===sequenceOps.media||op===sequenceOps.consumer||op===flowCodes['media-down']||op===flowCodes['media-up'])return true;
  }
  return false;
}
function configuredHid(bytes){return (STANDARD_HID&~bytes[USB_OPTIONS])|(bytes[USB_OPTIONS]&RADIAL_DIAL);}
const extended={
  data:extDefaults(), base:extDefaults(), staged:extDefaults(), supported:false, activeHid:null, activeDelay:false, wireBytes:LEGACY_EXT_BYTES,
  wireVersion:1,
  changed(){return !equal(this.data,this.base);},
  include(){return !equal(this.data,extDefaults());},
  replace(bytes){this.data=bytes.slice();this.draw();},
  commit(bytes=this.data){this.base=bytes.slice();},
  revert(){this.replace(this.base);},
  async get(peer) {
    this.supported=false;
    this.activeHid=null;
    this.activeDelay=false;
    this.wireBytes=LEGACY_EXT_BYTES;
    this.wireVersion=1;
    if(peer.version==='1.0.0'){
      this.staged=extDefaults();
      return this.staged.slice();
    }
    const minor=Number(peer.version.split('.')[1]);
    const expected=minor>=53?39:minor>=52?38:minor>=50?37:minor>=49?36:minor>=45?35:minor>=44?34:minor>=43?33:minor>=42?32:minor>=41?31:minor>=40?30:minor>=39?29:minor>=38?28:minor>=37?27:minor>=36?26:minor>=35?25:minor>=34?24:minor>=30?23:minor===29?22:minor===28?21:minor===27?20:minor===26?19:minor===25?18:minor===24?17:minor===23?16:minor===22?15:minor===21?14:minor===20?13:minor===19?12:minor>=17?11:minor===16?10:minor===15?9:minor===14?8:minor===13?7:minor===12?6:minor===11?5:minor===10?4:minor===9?3:minor===8?2:1;
    const [format,length,...other]=await peer.ask(expected===1?'XINFO':'XINFO '+expected,'XINFO');
    const wireBytes=expected===1?LEGACY_EXT_BYTES:expected<6?SCRIPT_EXT_BYTES:expected===6?MATCH_EXT_BYTES:
      expected===7?DKS_OUTPUT_OFFSET:expected<10?LAYER_SOCD_OFFSET:expected===10?TIMED_OFFSET:expected<21?TIMED_EXT_BYTES:
      expected<28?HALL_TRAVEL_EXT_BYTES:expected<33?FINE_HALL_EXT_BYTES:expected<34?METRIC_HALL_EXT_BYTES:
      expected<35?RELEASE_DELAY_EXT_BYTES:EXT_BYTES;
    if(format!==String(expected)||length!==String(wireBytes)||other.length)
      throw Error('Unsupported firmware extension format.');
    this.wireVersion=expected;
    this.wireBytes=wireBytes;
    const bytes=extDefaults();
    for(let i=0;i<this.wireBytes;i+=56){
      const [offset,data]=await peer.ask('XGET '+i,'XDATA');
      if(offset!==String(i))throw Error('Extension read returned the wrong address.');
      bytes.set(decodeBytes(data,Math.min(56,this.wireBytes-i)),i);
    }
    if(!validateExtension(bytes))throw Error('The pad returned invalid extension settings.');
    if(minor>=6){
      const [field,delay,...other]=await peer.ask('HIDINFO','HIDINFO');
      const mask=Number(field);
      if(other.length||!/^\d+$/.test(field||'')||mask>HID_FEATURES||(mask&~HID_FEATURES)||!['0','1'].includes(delay))
        throw Error('The pad returned invalid USB feature information.');
      this.activeHid=mask;
      this.activeDelay=delay==='1';
    }
    this.staged=bytes.slice();
    this.supported=true;
    return bytes;
  },
  async prepare(peer,bytes,test) {
    if(!test&&equal(bytes,this.staged))return;
    if(!this.supported)throw new DeviceError('UPDATE');
    if(!validateExtension(bytes))throw Error('Check the advanced settings.');
    const minor=Number(peer.version.split('.')[1]);
    if((minor<53||this.wireVersion<39)&&(usesActionMode(bytes,SAYO_MOUSE_TRAVEL)||usesActionMode(this.staged,SAYO_MOUSE_TRAVEL)))
      throw new DeviceError('SAYO_MOUSE_TRAVEL_UPDATE');
    if((minor<52||this.wireVersion<38)&&(usesExpandedMedia(bytes)||usesExpandedMedia(this.staged)))
      throw new DeviceError('MEDIA_COMMAND_UPDATE');
    if((minor<50||this.wireVersion<37)&&(usesScriptJogProfile(bytes)||usesScriptJogProfile(this.staged)))
      throw new DeviceError('SCRIPT_JOG_UPDATE');
    if((minor<49||this.wireVersion<36)&&(usesActionMode(bytes,MEDIA_REPEAT)||usesActionMode(this.staged,MEDIA_REPEAT)))
      throw new DeviceError('MEDIA_REPEAT_UPDATE');
    if((minor<45||this.wireVersion<35)&&(usesScreenAreaProfile(bytes)||usesScreenAreaProfile(this.staged)))
      throw new DeviceError('SCREEN_AREA_UPDATE');
    if((minor<44||this.wireVersion<34)&&bytes[RELEASE_DELAY_OFFSET])throw new DeviceError('RELEASE_DELAY_UPDATE');
    if((minor<43||this.wireVersion<33)&&usesMetricHallProfile(bytes))throw new DeviceError('METRIC_HALL_UPDATE');
    if((minor<42||this.wireVersion<32)&&usesExtendedRtRange(bytes))throw new DeviceError('RANGED_RT_UPDATE');
    if((minor<41||this.wireVersion<31)&&usesHallSampling(bytes))throw new DeviceError('HALL_SAMPLING_UPDATE');
    if((minor<40||this.wireVersion<30)&&usesGlobalRapidTrigger(bytes))throw new DeviceError('GLOBAL_RT_UPDATE');
    if((minor<39||this.wireVersion<29)&&usesScriptKeyControlProfile(bytes))throw new DeviceError('SCRIPT_KEY_CONTROL_UPDATE');
    if((minor<38||this.wireVersion<28)&&usesFineHallProfile(bytes))throw new DeviceError('FINE_HALL_UPDATE');
    if((minor<37||this.wireVersion<27)&&usesWindowsGbkProfile(bytes))throw new DeviceError('WINDOWS_GBK_UPDATE');
    if((minor<36||this.wireVersion<26)&&usesScriptThreadsProfile(bytes))throw new DeviceError('SCRIPT_THREAD_UPDATE');
    if((minor<35||this.wireVersion<25)&&azertyText(bytes))throw new DeviceError('TEXT_LAYOUT_UPDATE');
    if((minor<34||this.wireVersion<24)&&usesActionMode(bytes,TIMED_SHORTCUT))throw new DeviceError('TIMED_SHORTCUT_UPDATE');
    if((minor<30||this.wireVersion<23)&&usesScriptLightProfile(bytes))throw new DeviceError('SCRIPT_LIGHT_UPDATE');
    if((minor<29||this.wireVersion<22)&&usesRegisterPrintProfile(bytes))throw new DeviceError('SCRIPT_PRINT_UPDATE');
    if((minor<28||this.wireVersion<21)&&usesHallTravelProfile(bytes))throw new DeviceError('HALL_TRAVEL_UPDATE');
    if((minor<27||this.wireVersion<20)&&usesScriptKeyboardProfile(bytes))throw new DeviceError('SCRIPT_KEYBOARD_UPDATE');
    if((minor<26||this.wireVersion<19)&&usesScriptRomProfile(bytes))throw new DeviceError('SCRIPT_ROM_UPDATE');
    if((minor<25||this.wireVersion<18)&&usesReportSyncProfile(bytes))throw new DeviceError('SCRIPT_REPORT_UPDATE');
    if((minor<24||this.wireVersion<17)&&usesSequenceTransferProfile(bytes))throw new DeviceError('SCRIPT_TRANSFER_UPDATE');
    if((minor<23||this.wireVersion<16)&&usesScriptAddressProfile(bytes))throw new DeviceError('SCRIPT_ADDRESS_UPDATE');
    if((minor<22||this.wireVersion<15)&&usesScriptTimingProfile(bytes))throw new DeviceError('SCRIPT_TIMING_UPDATE');
    if((minor<21||this.wireVersion<14)&&usesScriptMemoryProfile(bytes))throw new DeviceError('SCRIPT_MEMORY_UPDATE');
    if((minor<20||this.wireVersion<13)&&usesKeyPatternProfile(bytes))throw new DeviceError('KEY_PATTERN_UPDATE');
    if((minor<19||this.wireVersion<12)&&bytes[1]===OLED_ANIMATED)throw new DeviceError('OLED_ANIMATION_UPDATE');
    if((minor<17||this.wireVersion<11)&&usesTimedModes(bytes))throw new DeviceError('TIMED_ACTIONS_UPDATE');
    if((minor<16||this.wireVersion<10)&&usesLayerSocd(bytes))throw new DeviceError('LAYER_SOCD_UPDATE');
    if((minor<15||this.wireVersion<9)&&usesDeviceControls(bytes))throw new DeviceError('DEVICE_CONTROL_UPDATE');
    if((minor<8||this.wireBytes<SCRIPT_EXT_BYTES)&&usesFlowProfile(bytes))throw new DeviceError('FLOW_UPDATE');
    if((minor<9||this.wireVersion<3)&&usesMathProfile(bytes))throw new DeviceError('SCRIPT_MATH_UPDATE');
    if((minor<10||this.wireVersion<4)&&usesRegisterProfile(bytes))throw new DeviceError('SCRIPT_REGISTER_UPDATE');
    if((minor<11||this.wireVersion<5)&&usesScriptHidProfile(bytes))throw new DeviceError('SCRIPT_HID_UPDATE');
    if((minor<12||this.wireVersion<6)&&usesRtMatch(bytes))throw new DeviceError('RT_MATCH_UPDATE');
    if((minor<13||this.wireVersion<7)&&usesDksProfile(bytes))throw new DeviceError('DKS_UPDATE');
    if((minor<14||this.wireVersion<8)&&usesDksOutputs(bytes))throw new DeviceError('DKS_OUTPUT_UPDATE');
    if(minor<7&&((bytes[USB_OPTIONS]&RADIAL_DIAL)||usesActionMode(bytes,RADIAL_BUTTON)))throw new DeviceError('DIAL_UPDATE');
    if(minor<6&&(bytes[USB_OPTIONS]&(STANDARD_HID|USB_DELAY)))throw new DeviceError('USB_FEATURE_UPDATE');
    if(minor<5&&usesActionMode(bytes,NUM_LOCK_LAYER,LOCK_SHORTCUT))throw new DeviceError('LOCK_UPDATE');
    if(minor<4&&newHidSettings(bytes))throw new DeviceError('HID_UPDATE');
    if(minor<3){
      for(let offset=SEQ_OFFSET;offset<CAPTION_OFFSET;offset+=3){
        if(bytes[offset]>=sequenceOps.down)throw new DeviceError('SCRIPT_UPDATE');
      }
    }
    await peer.ask('XBEGIN');
    for(let offset=0;offset<this.wireBytes;offset+=56){
      await peer.ask('XPUT '+offset+' '+bytesHex(bytes.subarray(offset,Math.min(offset+56,this.wireBytes))));
    }
    await peer.ask(test?`XTEST ${test.slot} ${test.key} ${test.layer}`:'XEND');
    if(!test)this.staged=bytes.slice();
  },
  write(offset,value) {
    this.data[offset]=value;
    this.draw();
    state();
  },
  draw() {
    const b=this.data;
    $('releaseDelay').value=b[RELEASE_DELAY_OFFSET];
    const screenArea=readScreenArea(b);
    for(const input of all('[data-screen-area]'))input.value=screenArea[Number(input.dataset.screenArea)];
    $('legacyTravelAxes').value=String(b[USB_OPTIONS]&LEGACY_TRAVEL_AXES);
    $('usbStartupDelay').checked=Boolean(b[USB_OPTIONS]&USB_DELAY);
    for(const select of all('[data-text-layout]'))select.value=String(Number(azertyText(b)));
    const requestedHid=configuredHid(b);
    for(const input of all('[data-hid-feature]'))input.checked=Boolean(requestedHid&Number(input.dataset.hidFeature));
    const key=Number($('advancedKey').value),analog=8+6*key;
    const layer=Number($('actionLayer').value);
    const action=PICK_OFFSET+8*(2*layer+key);
    const pair=readSocdPair(b,layer);
    $('socdLayerMode').value=pair.mode;
    $('socdBottomChord').checked=Boolean(pair.bottom);
    $('socdPairControls').hidden=pair.mode===INHERIT_SOCD;
    $('socdBottomBands').hidden=!pair.bottom;
    $('socdBottomLeft').value=pair.bands[0]/10;
    $('socdBottomRight').value=pair.bands[1]/10;
    for(const input of all('[data-ext]'))input.value=b[Number(input.dataset.ext)];
    $('screenMode').options[OLED_ANIMATED].disabled=b[1]!==OLED_ANIMATED;
    const travel=switchTravelUm(b,key),metric=metricKey(key);
    const global=globalRapidTrigger(b,key);
    for(const label of all('[data-hall-unit]'))label.textContent=metric?'mm':'%';
    for(const input of all('[data-hall]')){
      const index=Number(input.dataset.hall);
      const display=point=>metric?millimeterValue(travel,point):point/10;
      const [low,high]=hallControlBounds(key,analogHallFields[index]);
      input.min=display(low);input.max=display(high);input.step=metric?'0.001':'1';
      const field=analogHallFields[index];
      input.value=field===hallField.fixed&&fullHallKey(key)&&autoHallRelease(b,key)?'':display(hallPoint(null,b,key,field));
      input.disabled=global&&(index===2||index===3);
    }
    $('responseCurve').value=String(hallCurveForKey(b,key));
    $('responseCurve').disabled=metric;
    $('hallSmoothing').value=hallSmoothing(b,key);
    const samples=hallSamples(b,key);
    $('hallSampleCount').value=samples;
    $('hallSampleHint').textContent=samples?`Nominal window ${samples/16} ms per reading. 0 uses standard scans.`:
      '0 uses standard 250 µs scans. Use 1–40 samples to adjust speed and precision.';
    $('fullStroke').checked=fullStroke(b,analog);
    $('fullStroke').disabled=global;
    $('rtMatchTime').value=String(rtMatchUs(b,key)/1000);
    $('rtMatchTime').disabled=rangedRapidTrigger(b,key);
    $('switchTravel').value=travel?String(travel/1000):'';
    const release=DEPTH_UP_OFFSET+4*(2*Number($('actionLayer').value)+Number($('advancedKey').value));
    for(const input of all('[data-depth-up]'))input.value=b[release+Number(input.dataset.depthUp)];
    const pointer=POINTER_OFFSET+2*(2*Number($('actionLayer').value)+Number($('advancedKey').value));
    for(const input of all('[data-pointer]'))input.value=b[pointer+Number(input.dataset.pointer)];
    const mode=b[action];
    const target=b[action+1];
    const code=$('actionCode');
    code.replaceChildren();
    options(code, mode===LAYER_HOLD?[[1,'Layer 1'],[0,'Layer 2']]:mode===LAYER_SELECT?[[0,'Layer 1'],[1,'Layer 2']]:
      mode===DEVICE_CONTROL?deviceCommands:mediaMode(mode)?mediaNames.slice(1).map((name,i)=>[i+1,name]):
      mode===6?mouseNames.map((name,i)=>[i+1,name]):mode===9?gamepadButtons:
      mode===TRAVEL_AXIS?enumerate(axisNames):mode===SAYO_MOUSE_TRAVEL?enumerate(axisNames).filter(([axis])=>mouseTarget(axis)):
      mode===GAMEPAD_HAT?hats.map((name,i)=>[i+1,name]):
      mode===11?[[0,'Move only'],[1,'Move and left-click']]:keyChoices([NUM_LOCK_LAYER,LOCK_SHORTCUT].includes(mode)?'No key':'Use basic binding'));
    $('actionCodeLabel').textContent=mode===LAYER_HOLD||mode===LAYER_SELECT?'Target layer':
      mode===DEVICE_CONTROL||mediaMode(mode)?'Command':travelAxisMode(mode)?'Axis':mode===GAMEPAD_HAT?'Direction':mode===9?'Button':
      mode===NUM_LOCK_LAYER?'Num Lock off key':mode===LOCK_SHORTCUT?'Shortcut key':'Primary';
    $('extraKeyLabel').textContent=mode===NUM_LOCK_LAYER?'Num Lock on key':'Secondary key';
    $('actionModsLabel').textContent=mode===NUM_LOCK_LAYER?'Off modifiers':'Modifier mask';
    $('extraModsLabel').textContent=mode===NUM_LOCK_LAYER?'On modifiers':'Secondary modifiers';
    const extraKey=$('extraCode');
    extraKey.options[0].textContent=mode===NUM_LOCK_LAYER?'No key':'Choose a key';
    $('axisAlign').replaceChildren();
    options($('axisAlign'),enumerate(travelAxisMode(mode)&&mouseTarget(target)?mouseAxisLabels[target-6]:alignments));
    for(const input of all('[data-action]'))input.value=b[action+Number(input.dataset.action)];
    for(const input of all('[data-mouse-button]'))input.checked=Boolean(target&Number(input.dataset.mouseButton));
    for(const input of all('[data-mouse-delta]')){
      const raw=b[action+Number(input.dataset.mouseDelta)];
      input.value=raw<128?raw:raw-256;
    }
    for(const input of all('[data-lock-field]')){
      const field=Number(input.dataset.lockField),index=Number(input.dataset.lockIndex);
      input.value=(b[action+field]>>(2*index))&3;
    }
    $('actionCodeRow').hidden=timedMode(mode)||keyPattern(mode)||[SEQUENCE,8,RELATIVE_MOUSE,RADIAL_BUTTON,PARAMETER_SEQUENCE,DKS].includes(mode);
    $('modsRow').hidden=timedMode(mode)||keyPattern(mode)||mediaMode(mode)||travelAxisMode(mode)||[SEQUENCE,6,LAYER_HOLD,8,9,11,RELATIVE_MOUSE,GAMEPAD_HAT,RADIAL_BUTTON,PARAMETER_SEQUENCE,DKS,DEVICE_CONTROL,LAYER_SELECT].includes(mode);
    $('mediaRepeatRow').hidden=mode!==MEDIA_REPEAT;
    $('extraRow').hidden=![2,3,10,NUM_LOCK_LAYER].includes(mode);
    $('deepRow').hidden=mode!==3;
    $('holdRow').hidden=mode!==2;
    $('seqRow').hidden=mode!==SEQUENCE&&mode!==PARAMETER_SEQUENCE;
    $('scriptParameterRows').hidden=mode!==PARAMETER_SEQUENCE;
    $('deviceControlHint').hidden=mode!==DEVICE_CONTROL;
    drawDks(mode,key);
    drawTimed(mode,layer,key,b[action+6]);
    drawKeyPattern(mode,b.subarray(action+1,action+5));
    $('pointerRows').hidden=mode!==11;
    $('relativeMouseRows').hidden=mode!==RELATIVE_MOUSE;
    $('travelAxisRows').hidden=!travelAxisMode(mode);
    $('travelMouseRows').hidden=mode!==TRAVEL_AXIS||!mouseTarget(target);
    $('travelAxisHint').textContent=mode===SAYO_MOUSE_TRAVEL?
      'Movement speeds up as you press deeper. Returning to the top deadzone stops movement.':
      'The axis follows calibrated switch travel across the full stroke.';
    $('keyboardLockRows').hidden=mode!==LOCK_SHORTCUT;
    $('actionModifiersHelp').hidden=$('modsRow').hidden;
    const neededFeature=mode===RADIAL_BUTTON?RADIAL_DIAL:mediaMode(mode)?2:mode===6||mode===RELATIVE_MOUSE?4:mode===11?16:
      mode===9||mode===GAMEPAD_HAT?8:travelAxisMode(mode)?(mouseTarget(target)?4:8):0;
    const featureNote=$('featureModeNote');
    const control=neededFeature?document.querySelector(`[data-hid-feature="${neededFeature}"]`):null;
    featureNote.hidden=!control||((requestedHid&neededFeature)&&(!connected()||this.activeHid===null||(this.activeHid&neededFeature)));
    if(!featureNote.hidden){
      const name=control.parentElement.textContent.trim();
      featureNote.textContent=!(requestedHid&neededFeature)?`Enable ${name} in Lighting & USB to use this action.`:
        `Save the USB settings and reconnect to activate ${name}.`;
    }
    $('caption').value=String.fromCharCode(...b.subarray(CAPTION_OFFSET,IMAGE_OFFSET)).replace(/\x00.*$/,'');
    $('ledColor').value='#'+bytesHex(b.subarray(1389,1392));
    paintBitmap();
    document.dispatchEvent(new Event('oled-settings'));
    $('extensionNote').hidden=!connected()||this.supported;
  }
};
function updateHidStatus(){
  const live=connected(), active=extended.activeHid;
  const desired=configuredHid(extended.data);
  const saved=configuredHid(extended.base);
  const desiredDelay=Boolean(extended.data[USB_OPTIONS]&USB_DELAY);
  const savedDelay=Boolean(extended.base[USB_OPTIONS]&USB_DELAY);
  const summary=$('usbActive');
  summary.hidden=!live||active===null;
  if(!summary.hidden){
    const names=all('[data-hid-feature]').filter(input=>active&Number(input.dataset.hidFeature))
      .map(input=>input.parentElement.textContent.trim());
    if(extended.activeDelay)names.push('500 ms startup delay');
    summary.textContent=names.length?'Active on this connection · '+names.join(', '):'Keyboard HID is active.';
  }
  $('usbFeatureStatus').textContent=!live?'Save to the pad, then reconnect the USB cable.':active===null?
    'Flash firmware 1.6 or later to change these USB settings.':desired!==saved||desiredDelay!==savedDelay?
    'USB changes are unsaved. Save to pad, then unplug and reconnect USB.':saved!==active||savedDelay!==extended.activeDelay?
    'USB changes are saved. Unplug and reconnect USB to apply them.':'The selected USB functions are active.';
  const running=live&&active!==null?active:desired;
  const dialMode=Boolean(running&RADIAL_DIAL);
  $('dialMediaActions').hidden=dialMode;
  $('dialHelp').textContent=dialMode?'The dial sends relative rotation to Windows. Assign a switch to Windows Dial button to use the radial menu.':
    (running&2)?'The dial sends relative media steps. Its angle can differ from the PC volume.':
    'Enable Media controls or Windows Dial in Lighting & USB to use the dial.';
}
function options(select,entries){
  for(const [value,label] of entries)select.add(new Option(label,String(value)));
}
function enumerate(names){return names.map((label,i)=>[i,label]);}
function keyChoices(first) {
  return [[0,first],...bindings.entries()];
}
function numberChange(input,write) {
  input.addEventListener('change',()=>{
    if(input.value===''){extended.draw();return;}
    write(Math.round(Math.min(+input.max,Math.max(+input.min,+input.value))));
  });
}
function mapOffset() {
  return PICK_OFFSET+8*(2*Number($('actionLayer').value)+Number($('advancedKey').value));
}
options($('socd'),enumerate(socdNames));
options($('socdLayerMode'),[[INHERIT_SOCD,'Use default'],...enumerate(socdNames)]);
const changeSocdPair=change=>{
  const layer=Number($('actionLayer').value),pair=readSocdPair(extended.data,layer);
  change(pair);writeSocdPair(extended.data,layer,pair);extended.draw();state();
};
$('socdLayerMode').onchange=()=>changeSocdPair(pair=>pair.mode=Number($('socdLayerMode').value));
$('socdBottomChord').onchange=()=>changeSocdPair(pair=>pair.bottom=Number($('socdBottomChord').checked));
for(const [index,id] of ['socdBottomLeft','socdBottomRight'].entries()){
  $(id).onchange=()=>changeSocdPair(pair=>{
    if($(id).value!=='')pair.bands[index]=Math.min(100,Math.max(0,Math.round(Number($(id).value)*10)));
  });
}
options($('actionMode'),enumerate(actionModes));
options($('extraCode'),keyChoices('Choose a key'));
options($('shallowUp'),keyChoices('None'));
options($('deepUp'),keyChoices('None'));
options($('responseCurve'),enumerate(['Linear','Earlier response','Later response']));
options($('screenMode'),enumerate(screenNames));
options($('lightMode'),enumerate(lightModes));
for(let i=0;i<4;i++){
  const row=document.createElement('div');
  row.className='layer-row';
  const index=1396+4*i;
  row.innerHTML='<label>Layer '+(i+1)+' <select data-ext="'+index+'"></select></label>'+
    '<label>X <input data-ext="'+(index+1)+'" type="number" min="0" max="127"></label>'+
    '<label>Row <input data-ext="'+(index+2)+'" type="number" min="0" max="7"></label>'+
    '<label>Show <select data-ext="'+(index+3)+'"></select></label>';
  const [widget,event]=row.querySelectorAll('select');
  options(widget,enumerate(widgets));options(event,enumerate(events));
  $('screenLayers').append(row);
}
for(const [index,name] of keyboardLocks.entries()){
  const row=$('lockPolicies').insertRow();
  const heading=document.createElement('th');
  heading.scope='row';heading.textContent=name;row.append(heading);
  for(const side of [0,1]){
    const select=document.createElement('select');
    const field=3+side;
    select.dataset.lockIndex=index;
    select.dataset.lockField=field;
    select.setAttribute('aria-label',name+(side?' after shortcut':' before shortcut'));
    options(select,enumerate(lockPolicies[side]));
    select.onchange=()=>{
      const offset=mapOffset()+field,shift=index*2;
      extended.write(offset,(extended.data[offset]&~(3<<shift))|(Number(select.value)<<shift));
    };
    row.insertCell().append(select);
  }
}
$('ledColor').onchange=()=>{
  extended.data.set(decodeBytes($('ledColor').value.slice(1),3),1389);
  extended.draw();state();
};
for(const id of ['cwMedia','ccwMedia'])options($(id),enumerate(mediaNames));
$('legacyTravelAxes').onchange=()=>extended.write(USB_OPTIONS,(extended.data[USB_OPTIONS]&~LEGACY_TRAVEL_AXES)|Number($('legacyTravelAxes').value));
$('usbStartupDelay').onchange=()=>{
  const previous=extended.data[USB_OPTIONS];
  extended.write(USB_OPTIONS,$('usbStartupDelay').checked?previous|USB_DELAY:previous&~USB_DELAY);
};
numberChange($('releaseDelay'),value=>{
  extended.write(RELEASE_DELAY_OFFSET,value);
  releaseSim();
});
for(const input of all('[data-screen-area]'))numberChange(input,extent=>{
  const area=readScreenArea(extended.data);
  area[Number(input.dataset.screenArea)]=extent;
  writeScreenArea(extended.data,area);
  extended.draw();
  state();
});
for(const select of all('[data-text-layout]')){
  options(select,enumerate(textLayouts));
  select.onchange=()=>{
    const previous=extended.data[USB_OPTIONS];
    extended.write(USB_OPTIONS,select.value==='1'?previous|AZERTY_TEXT:previous&~AZERTY_TEXT);
  };
}
for(const input of all('[data-hid-feature]'))input.onchange=()=>{
  const bit=Number(input.dataset.hidFeature),previous=extended.data[USB_OPTIONS];
  const set=bit===RADIAL_DIAL?input.checked:!input.checked;
  extended.write(USB_OPTIONS,set?previous|bit:previous&~bit);
};
for(const el of all('[data-ext]')){
  const write=v=>{
    const offset=Number(el.dataset.ext),data=extended.data;
    if(el.id==='screenMode'&&data[1]===OLED_ANIMATED&&v!==OLED_ANIMATED){
      const clip=readOledAnimation(data.subarray(IMAGE_OFFSET,OPTIONS_OFFSET));
      data.set(oledAnimationFrame(clip,0),IMAGE_OFFSET);
    }
    extended.write(offset,v);
  };
  if(el.type==='number')numberChange(el,write);
  else el.onchange=()=>write(+el.value);
}
for(const el of all('[data-hall]')){
  const index=Number(el.dataset.hall);
  el.onchange=()=>{
    const data=extended.data,k=Number($('advancedKey').value),field=analogHallFields[index];
    if(el.value===''&&field===hallField.fixed&&fullHallKey(k))setMetricHallValue(data,k,field,automaticReleaseUm);
    else if(el.value!==''){
      const [low,high]=hallControlBounds(k,field);
      const wanted=hallInputPoint(k,+el.value);
      let point=boundedHallPoint(wanted,low,high);
      if(field===hallField.rest&&connected()&&extended.wireVersion<32&&point>currentHallPoint(k,hallField.start))
        putHallPoint(k,hallField.start,point);
      if(field===hallField.fixed&&!fullHallKey(k)&&(metricKey(k)||hallMode(data,k)!=='range')&&point)
        point=boundedHallPoint(point,10,fixedHallMaximum(k));
      putHallPoint(k,field,point);
    }
    extended.draw();releaseSim();render();
  };
}
$('responseCurve').onchange=()=>{
  setHallCurve(extended.data,Number($('advancedKey').value),+$('responseCurve').value);
  extended.draw();releaseSim();render();
};
numberChange($('hallSmoothing'),value=>{
  const offset=hallSmoothingOffset(Number($('advancedKey').value));
  extended.write(offset,(extended.data[offset]&hallSampleHighBit)|value);
});
numberChange($('hallSampleCount'),value=>{
  setHallSamples(extended.data,Number($('advancedKey').value),value);
  extended.draw();state();
});
$('fullStroke').onchange=()=>{
  const key=Number($('advancedKey').value);
  const checked=$('fullStroke').checked;
  if(checked)putHallPoint(key,hallField.start,rangedRapidTrigger(extended.data,key)?0:currentHallPoint(key,hallField.rest));
  putHallPoint(key,hallField.end,checked?1000:Math.max(950,currentHallPoint(key,hallField.start)));
  extended.draw();releaseSim();render();
};
$('rtMatchTime').onchange=()=>{
  const input=$('rtMatchTime');
  if(input.value!==''){
    const duration=Math.round(Number(input.value)*1000);
    setRtMatchUs(extended.data,Number($('advancedKey').value),Math.min(MAX_RT_MATCH_US,Math.max(0,duration)));
    releaseSim();
  }
  extended.draw();state();
};
$('switchTravel').onchange=()=>updateHallTravel($('switchTravel'),Number($('advancedKey').value));
for(const el of all('[data-action]')){
  const write=value=>{
    const base=mapOffset(), field=Number(el.dataset.action);
    if(field===0) {
      if(value===PARAMETER_SEQUENCE&&extended.data[base]===PARAMETER_SEQUENCE)return;
      if(value===PARAMETER_SEQUENCE||(value===SEQUENCE&&extended.data[base]===PARAMETER_SEQUENCE)){
        const slot=extended.data[base+7];
        extended.data.set([value,0,0,0,0,70,18,slot],base);
        extended.draw();state();return;
      }
      if(value===RELATIVE_MOUSE){extended.data.set([value,0,3,0,0,0,50,0],base);extended.draw();state();return;}
      if(travelAxisMode(value)){
        const previous=extended.data[base],target=extended.data[base+1],alignment=extended.data[base+2];
        const keepMouse=travelAxisMode(previous)&&mouseTarget(target);
        extended.data.set([value,keepMouse?target:value===SAYO_MOUSE_TRAVEL?6:0,keepMouse?alignment:1,12,0,70,50,0],base);
        extended.draw();state();return;
      }
      if(value===NUM_LOCK_LAYER){
        const key=cfg[4*Number($('advancedKey').value)];
        extended.data.set([value,key,0,key,0,70,18,0],base);extended.draw();state();return;
      }
      if(value===LOCK_SHORTCUT){extended.data.set([value,0,0,0,0,70,18,0],base);extended.draw();state();return;}
      if(value===DKS){extended.data.set([value,0,0,0,0,70,18,0],base);extended.draw();state();return;}
      if(value===DEVICE_CONTROL){extended.data.set([value,1,0,0,0,70,18,0],base);extended.draw();state();return;}
      if(value===MEDIA_REPEAT){
        const current=extended.data[base];
        if(current!==MEDIA_REPEAT)extended.data.set([value,current===5?extended.data[base+1]:4,1,0,0,70,18,0],base);
        extended.draw();state();return;
      }
      if(keyPattern(value)||value===LAYER_SELECT){
        const basic=cfg[4*Number($('advancedKey').value)];
        const defaults=value===TWO_STEP?[0,basic,0,40]:value===ORDERED_KEYS?[basic,0,0,0]:
          value===CYCLING_KEYS?[basic,0,0,10]:value===SHORTCUT_SERIES?[1,basic,0,0]:
          value===TIMED_SHORTCUT?[keyboardUsage(basic)?basic:0,basic>=224&&basic<=231?1<<(basic-224):0,0,0]:[0,0,0,0];
        extended.data.set([value,...defaults,70,18,0],base);
        extended.draw();state();return;
      }
      if(timedMode(value)){
        if(timedMode(extended.data[base]))extended.data[base]=value;
        else extended.data.set([value,0,0,0,0,70,23,0],base);
        extended.draw();state();return;
      }
      if(extended.data[base]>=RELATIVE_MOUSE)extended.data.set(ACTION_DEFAULT,base);
      extended.data[base+1]=value===5?4:(value===6||value===9||value===GAMEPAD_HAT)?1:0;
      if([2,3,10].includes(value)&&!extended.data[base+3])extended.data[base+3]=44;
    }
    if(field===1&&extended.data[base]===TRAVEL_AXIS&&mouseTarget(value)&&extended.data[base+2]>1)extended.data[base+2]=1;
    if(field===3&&!value&&[2,3,10].includes(extended.data[base]))value=44;
    extended.write(base+field,value);
  };
  if(el.type==='number')numberChange(el,write);
  else el.onchange=()=>write(+el.value);
}
for(const el of all('[data-mouse-button]'))el.onchange=()=>{
  const offset=mapOffset()+1,bit=Number(el.dataset.mouseButton),old=extended.data[offset];
  extended.write(offset,el.checked?old|bit:old&~bit);
};
for(const el of all('[data-mouse-delta]'))numberChange(el,value=>{
  extended.write(mapOffset()+Number(el.dataset.mouseDelta),value&255);
});
for(const el of all('[data-depth-up]')){
  const write=value=>{
    const release=DEPTH_UP_OFFSET+4*(2*Number($('actionLayer').value)+Number($('advancedKey').value));
    extended.write(release+Number(el.dataset.depthUp),value);
  };
  if(el.type==='number')numberChange(el,write);
  else el.onchange=()=>write(+el.value);
}
for(const el of all('[data-pointer]')){
  numberChange(el,value=>{
    const pointer=POINTER_OFFSET+2*(2*Number($('actionLayer').value)+Number($('advancedKey').value));
    extended.write(pointer+Number(el.dataset.pointer),value);
  });
}
for(const id of ['advancedKey','actionLayer'])$(id).onchange=()=>extended.draw();
