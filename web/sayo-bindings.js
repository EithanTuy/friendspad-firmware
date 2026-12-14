const sayoModifierNames=['Left Ctrl','Left Shift','Left Alt','Left Win','Right Ctrl','Right Shift','Right Alt','Right Win'];
const sayoBindingName=key=>bindings.get(key)||'HID '+sayoHex(key);
function sayoChordName(keys,modifiers){
  const parts=sayoModifierNames.filter((_,index)=>modifiers&(1<<index));
  parts.push(...keys.map(sayoBindingName));
  return parts.join(' + ')||'No output';
}
function sayoAction(mode,code=0,mods=0,extra=0,extraMods=0,depth=70,ticks=18){
  return [mode,code,mods,extra,extraMods,depth,ticks,0];
}
function sayoKeyboardBinding(values,toggle=false){
  let modifiers=values[0];
  const keys=[];
  for(const key of values.slice(1)){
    if(key>=224&&key<=231)modifiers|=1<<(key-224);
    else if(key&&!keys.includes(key))keys.push(key);
  }
  const name=sayoChordName(keys,modifiers)+(toggle?' · Toggle':'');
  if(keys.length===1&&bindings.has(keys[0]))return {name,action:sayoAction(toggle?1:0,keys[0],modifiers)};
  if(keys.length===0&&modifiers){
    const first=sayoModifierNames.findIndex((_,index)=>modifiers&(1<<index));
    return {name,action:sayoAction(toggle?1:0,224+first,modifiers)};
  }
  if(keys.some(key=>!keyboardUsage(key)))throw Error('This keyboard usage is unavailable on FriendsPad.');
  const sequence=[toggle?'mode toggle':'mode momentary'];
  if(modifiers)sequence.push(`modifiers ${modifiers} 0`);
  for(const key of keys)sequence.push(`down ${key} 0`);
  if(toggle)sequence.push('sleep 65535','goto '+(sequence.length+1));
  else sequence.push('wait-key up','exit');
  return {name,action:sayoAction(SEQUENCE),sequence:sequence.join('\n')};
}
function sayoPattern(mode,values){
  const action=sayoAction(mode,...values);
  const name=actionModes[mode];
  const usage=code=>!code||keyboardUsage(code);
  const [a,b,c,d]=values;
  const keys=mode===TWO_STEP?[b,d]:mode===SHORTCUT_SERIES?[b,c,d]:mode===CYCLING_KEYS?[a,b,c]:[a,b,c,d];
  if(!keys.every(usage))throw Error('This binding contains an unavailable keyboard usage.');
  return {name,action};
}
function sayoMediaTapHold(tap,hold){
  const output=[tap,hold].map(code=>{
    if(!code)return [DKS_KEYBOARD,0,0,0,0];
    if(!sayoMedia[code])throw Error('This media control is unavailable on FriendsPad.');
    return [DKS_MEDIA,sayoMedia[code],0,0,0];
  });
  const name=`Tap ${mediaNames[output[0][1]]} · Hold ${mediaNames[output[1][1]]}`;
  return {name,action:sayoAction(MULTI_TAP,0,0,0,0,70,30),timed:Uint8Array.from(output.flat()),scripts:[]};
}
function sayoLockBinding(mods,key,on,off){
  if(key&&!bindings.has(key))throw Error('This lock shortcut contains an unavailable key.');
  if((on|off)&~7)throw Error('This shortcut uses a lock outside Num Lock, Caps Lock and Scroll Lock.');
  const policies=(bits,policy)=>keyboardLocks.reduce((packed,_,index)=>
    packed|(bits&(1<<index)?policy<<(2*index):0),0);
  return {name:'Keyboard and locks · '+sayoChordName(key?[key]:[],mods),
    action:sayoAction(LOCK_SHORTCUT,key,mods,policies(on,1),policies(off,2))};
}
function sayoBindingRecipe(binding,backup,nativeMedia=!connected()||extended.wireVersion>=36){
  const {entries}=backup;
  const {mode,values}=binding;
  const [a,b,c,d]=values;
  switch(mode){
    case 0:{
      const modifier=b>=224&&b<=231;
      const key=modifier?0:b;
      if(key&&!keyboardUsage(key))throw Error('This binding contains an unavailable keyboard usage.');
      const mods=modifier?(a|(1<<(b-224))):a;
      return {name:sayoChordName(key?[key]:[],mods)+' · Timed shortcut',action:sayoAction(TIMED_SHORTCUT,key,mods)};
    }
    case 1:return sayoKeyboardBinding(values);
    case 2:
      if(a>31||[b,c,d].includes(128))throw Error('This mouse mask or movement exceeds the FriendsPad report range.');
      return {name:'Relative mouse',action:sayoAction(RELATIVE_MOUSE,a,b,c,d,0,50)};
    case 3:{
      const usage=sayoMedia[a];
      if(!usage)throw Error('This media control is unavailable on FriendsPad.');
      const count=Math.max(1,b);
      const name=mediaNames[usage]+(count>1?` × ${count}`:'');
      if(nativeMedia)return {name,action:sayoAction(MEDIA_REPEAT,usage,count)};
      const sequence=['mode once',`media ${usage} 30`];
      if(count>1)sequence.push('wait 20',`repeat ${count-1} from 2`);
      return {name,action:sayoAction(SEQUENCE),sequence:sequence.join('\n')};
    }
    case 4:
      if(bindings.has(b)&&bindings.has(d))
        return {name:`Tap ${sayoChordName([b],a)} · Hold ${sayoChordName([d],c)}`,action:sayoAction(2,b,a,d,c,70,30)};
      return sayoTimedRecipe({toggle:false,ticks:30,rows:[
        {mode:0,values:[a,b,0,0]},{mode:0,values:[c,d,0,0]}
      ]},backup);
    case 5:return sayoMediaTapHold(a,b);
    case 6:return sayoPattern(TWO_STEP,values);
    case 7:return sayoLockBinding(a,b,c,d);
    case 9:return sayoPattern(ORDERED_KEYS,values);
    case 10:return sayoPattern(CYCLING_KEYS,values);
    case 11:
      if((b&&!bindings.has(b))||(d&&!bindings.has(d)))throw Error('This Num Lock binding contains an unavailable key.');
      return {name:`Num Lock on ${sayoChordName(b?[b]:[],a)} · Off ${sayoChordName(d?[d]:[],c)}`,
        action:sayoAction(NUM_LOCK_LAYER,d,c,b,a)};
    case 12:return sayoKeyboardBinding([a,b],true);
    case 13:return sayoPattern(SHORTCUT_SERIES,values);
    case 15:
      if(a>=128)throw Error('The gamepad button index must be 0–127.');
      return {name:`Gamepad button ${a+1}`,action:sayoAction(9,a+1)};
    case 31:
      if(backup.socd.has(a))throw Error('Restore these keys together from the SOCD pair panel.');
      if(backup.timed.has(a))return sayoTimedRecipe(backup.timed.get(a),backup);
      return sayoDksRecipe(binding,backup);
    case 48:{
      const text=entries.find(entry=>entry.kind==='text'&&entry.slot===a);
      if(!text)throw Error(`The backup is missing compatible text ${a+1}.`);
      const azerty=backup.deviceOptions?.azerty??azertyText(extended.data);
      const sequence='mode once\n'+convertText(text.data+(b===0?'\n':''),{azerty,encoding:sayoTextPlayback(text)});
      return {name:text.label,action:sayoAction(SEQUENCE),sequence};
    }
    case 59:{
      const target=[0,1,3,4,2,5,6,7,8][a];
      if(target===undefined||b>3)throw Error('This key-to-axis binding uses an unknown axis or alignment.');
      if(mouseTarget(target)){
        // Stock Sayo uses the low alignment bit as the raw HID direction. Mouse Y is positive down.
        const direction=(b&1)^Number(target===7);
        return {name:axisNames[target]+' · '+mouseAxisLabels[target-6][direction],action:sayoAction(SAYO_MOUSE_TRAVEL,target,direction)};
      }
      return {name:axisNames[target],action:sayoAction(TRAVEL_AXIS,target,[2,3,0,1][b],12,0,70,50)};
    }
    case 63:
      if(!deviceCommands.has(a))throw Error(`Sayo device command ${a} is unavailable on FriendsPad.`);
      return {name:deviceCommands.get(a),action:sayoAction(DEVICE_CONTROL,a)};
    case 128:case 129:
      if(a>1)throw Error('FriendsPad holds and selects its two onboard layers.');
      return {name:`${mode===128?'Hold':'Select'} Layer ${a+1}`,
        action:mode===128?sayoAction(LAYER_HOLD,1-a):sayoAction(LAYER_SELECT,a)};
  }
  const scriptSlot=mode>=64&&mode<128?mode-64:mode===240&&d?d-1:-1;
  if(scriptSlot<0)throw Error(`Sayo key mode ${mode} is unavailable on FriendsPad.`);
  const script=entries.find(entry=>entry.kind==='script'&&entry.slot===scriptSlot);
  if(!script?.data)throw Error(`The backup is missing an importable copy of script ${scriptSlot+1}.`);
  const group=compileSayoScriptGroup(entries,scriptSlot,null,codes,mediaNames.length);
  return {name:script.label,action:sayoAction(values.some(Boolean)?PARAMETER_SEQUENCE:SEQUENCE,a,b,c,d),
    sequence:group.sequences[0],group:group.linked?group.sequences:null,titles:group.titles};
}
function occupiedSequenceSlots(draft,slots){
  const occupied=new Set();
  for(let offset=PICK_OFFSET;offset<SEQ_OFFSET;offset+=8)
    if([SEQUENCE,PARAMETER_SEQUENCE].includes(draft[offset]))occupied.add(draft[offset+7]);
  for(const output of draft.subarray(DKS_OUTPUT_OFFSET,LAYER_SOCD_OFFSET))
    if(output>=DKS_SEQUENCE&&output<DKS_DEVICE)occupied.add(output-DKS_SEQUENCE);
  for(let offset=TIMED_OFFSET;offset<TIMED_EXT_BYTES;offset+=TIMED_ROW_BYTES){
    const output=draft[offset];
    if(output>=DKS_SEQUENCE&&output<DKS_DEVICE)occupied.add(output-DKS_SEQUENCE);
  }
  for(const rows of slots)for(let offset=0;offset<rows.length;offset+=3)
    if(sequenceTransferStep(rows[offset],rows[offset+2]))occupied.add(rows[offset+1]);
  return occupied;
}
function stageSayoPrograms(draft,sources,rootSlot=-1){
  const programs=sources.map(source=>parseSequence(source,usage=>bindings.has(usage),mediaNames.length));
  return stageSequencePrograms(draft,programs,rootSlot);
}
function stageSequencePrograms(draft,programs,rootSlot=-1,fixedSlots=null){
  const slots=Array.from({length:sequenceSlotCount},(_,slot)=>readSequenceBytes(draft,slot));
  const used=occupiedSequenceSlots(draft,slots);
  const writable=slots.map((bytes,slot)=>slot===rootSlot||(!used.has(slot)&&!bytes.some(Boolean)));
  let best=null;
  const place=targets=>{
    if(targets.length<programs.length){
      for(let slot=0;slot<slots.length;++slot){
        if(!targets.length&&rootSlot>=0&&slot!==rootSlot)continue;
        if(!targets.includes(slot))place([...targets,slot]);
      }
      return;
    }
    const writes=[];
    for(const [index,slot] of targets.entries()){
      const bytes=programs[index].slice();
      for(let offset=0;offset<bytes.length;offset+=3){
        if(!sequenceTransferStep(bytes[offset],bytes[offset+2]))continue;
        const destination=targets[bytes[offset+1]];
        if(destination===undefined)throw Error('A sequence jump points outside the imported script group.');
        bytes[offset+1]=destination;
      }
      if(equal(bytes,slots[slot]))continue;
      if(!writable[slot])return;
      writes.push({slot,bytes});
    }
    if(!best||writes.length<best.writes.length)best={targets,writes};
  };
  place(fixedSlots||[]);
  if(!best&&fixedSlots)
    throw Error(`This backup needs its original slots for lookup-table addresses. Check slots ${fixedSlots.map(slot=>slot+1).sort().join(', ')}.`);
  if(!best)throw Error(programs.length===1?'This binding needs a free sequence slot. Clear an unused slot in Sequences & text.':
    'This script chain needs more free sequence slots. Clear slots you no longer use in Sequences & text.');
  for(const {slot,bytes} of best.writes)writeSequenceBytes(draft,slot,bytes);
  return best.targets;
}
function planSayoBindings(data,layer,choices,names){
  if(![0,1].includes(layer)||choices.length!==2)throw Error('Choose a FriendsPad layer and up to two switches.');
  const draft=data.slice();
  const importProgram=(sources,titles)=>{
    const slots=stageSayoPrograms(draft,sources);
    if(names&&titles)slots.forEach((slot,index)=>{if(!names[slot])names[slot]=importSequenceLabel(titles[index]);});
    return slots;
  };
  for(const [key,recipe] of choices.entries()){
    if(!recipe)continue;
    const action=recipe.action.slice();
    if(recipe.sequence){
      [action[7]]=importProgram(recipe.group||[recipe.sequence],recipe.titles);
    }
    draft.set(action,PICK_OFFSET+(layer*2+key)*8);
    if(recipe.dks){
      draft.set(recipe.dks,dksOffset(layer,key));
      const from=dksTypeOffset(layer,key);
      draft.set(recipe.outputs,from);
      for(const {row,source,group,titles} of recipe.scripts){
        const [slot]=importProgram(group||[source],titles);
        draft[from+row]=DKS_SEQUENCE+slot;
      }
    }
    if(recipe.timed){
      const from=timedOffset(layer,key);
      draft.set(recipe.timed,from);
      for(const {row,source,group,titles} of recipe.scripts){
        const [slot]=importProgram(group||[source],titles);
        draft[from+row*TIMED_ROW_BYTES]=DKS_SEQUENCE+slot;
      }
    }
  }
  if(!validateExtension(draft))throw Error('Check your selected bindings and their sequences.');
  return draft;
}

const sayoBindingInputs=['sayoLeftBinding','sayoRightBinding'].map($);
let sayoBindingChoices=[],sayoBindingRead=0,sayoDeviceOptions=null;
const sayoUsbOptions=[
  ['media','Media controls',2],['mouse','Relative mouse',4],['gamepad','Gamepad',8],
  ['pointer','Absolute pointer',16],['dial','Windows Dial',RADIAL_DIAL],
  ['startupDelay','500 ms startup delay',USB_DELAY]
];
function planSayoOptions(data,settings,releaseDelaySupported=true,screenAreaSupported=true){
  const draft=data.slice(),preview=[];
  for(const [key,label,bit] of sayoUsbOptions){
    const enabled=settings[key];
    if(enabled===null)continue;
    const set=(bit&STANDARD_HID)?!enabled:enabled;
    draft[USB_OPTIONS]=set?draft[USB_OPTIONS]|bit:draft[USB_OPTIONS]&~bit;
    preview.push(label+' · '+(enabled?'On':'Off'));
  }
  if(settings.lightingDisabled!==null){
    draft[OPTIONS_OFFSET]=settings.lightingDisabled?0:(draft[OPTIONS_OFFSET]||1);
    preview.push('Onboard RGB LED · '+(settings.lightingDisabled?'Off':
      'On (keep the current effect or use Steady)'));
  }
  if(typeof settings.azerty==='boolean'){
    draft[USB_OPTIONS]=settings.azerty?draft[USB_OPTIONS]|AZERTY_TEXT:draft[USB_OPTIONS]&~AZERTY_TEXT;
    preview.push('Keyboard layout · '+textLayouts[Number(settings.azerty)]);
  }
  if(releaseDelaySupported&&Number.isInteger(settings.releaseDelayMs)){
    draft[RELEASE_DELAY_OFFSET]=settings.releaseDelayMs;
    preview.push('Release delay · '+settings.releaseDelayMs+' ms');
  }
  if(screenAreaSupported&&settings.screenArea){
    const [left,top,right,bottom]=settings.screenArea;
    writeScreenArea(draft,settings.screenArea);
    preview.push(`Screen area · ${left} px left, ${top} px up, ${right} px right, ${bottom} px down`);
  }
  return {draft,preview};
}
const canImportSayoReleaseDelay=()=>!connected()||extended.wireVersion>=34;
const canImportSayoScreenArea=()=>!connected()||extended.wireVersion>=35;
function showSayoDeviceOptions(settings){
  sayoDeviceOptions=settings;
  $('sayoOptionRows').hidden=!settings;
  const supportsDelay=canImportSayoReleaseDelay();
  const supportsScreen=canImportSayoScreenArea();
  const {preview}=settings?planSayoOptions(extended.data,settings,supportsDelay,supportsScreen):{preview:[]};
  $('sayoOptionPreview').replaceChildren(...preview.map(value=>{
    const item=document.createElement('li');item.textContent=value;return item;
  }));
  $('sayoOptionPreview').hidden=!preview.length;
  $('applySayoOptions').hidden=!preview.length;
  $('sayoReleaseDelayNote').hidden=supportsDelay||!Number.isInteger(settings?.releaseDelayMs);
  $('sayoScreenAreaNote').hidden=supportsScreen||!settings?.screenArea;
  $('sayoPollingNote').hidden=!settings?.pollingHz;
  if(settings?.pollingHz)$('sayoPollingNote').textContent=
    'Source USB polling · '+settings.pollingHz+' Hz. FriendsPad uses 1000 Hz USB polling and keeps its minimum report interval.';
}
function updateSayoBindingPreview(){
  const selected=sayoBindingInputs.map(select=>select.value===''?null:sayoBindingChoices[Number(select.value)]);
  $('applySayoBindings').disabled=!selected.some(Boolean);
  $('sayoBindingPreview').textContent=selected.some(Boolean)?
    ['Left switch','Right switch'].map((name,index)=>name+' · '+(selected[index]?.name||'Keep current')).join(' / '):
    'Choose an action for either switch.';
  return selected;
}
function showSayoKeyBindings(backup){
  sayoBindingChoices=backup.keyBindings.map(binding=>{
    const location=`Sayo key ${binding.key+1} · Layer ${binding.layer}`;
    try{
      const recipe=sayoBindingRecipe(binding,backup);
      for(const sequence of recipe.group||(recipe.sequence?[recipe.sequence]:[]))
        parseSequence(sequence,key=>bindings.has(key),mediaNames.length);
      for(const {source,group} of recipe.scripts||[])for(const sequence of group||[source])
        parseSequence(sequence,key=>bindings.has(key),mediaNames.length);
      return {...recipe,label:location+' · '+recipe.name};
    }catch(e){return {label:location+' · '+e.message,unsupported:true};}
  });
  for(const select of sayoBindingInputs){
    select.replaceChildren(new Option('Keep current binding',''));
    for(const [index,recipe] of sayoBindingChoices.entries()){
      const option=new Option(recipe.label,String(index));
      option.disabled=Boolean(recipe.unsupported);
      select.append(option);
    }
  }
  $('sayoBindingRows').hidden=!backup.keyBindings.length;
  updateSayoBindingPreview();
}
for(const select of sayoBindingInputs)select.onchange=updateSayoBindingPreview;
$('sayoBindingFile').onchange=async()=>{
  const file=$('sayoBindingFile').files[0];$('sayoBindingFile').value='';
  if(!file)return;
  const reading=++sayoBindingRead;
  try{
    if(file.size>sayoBackupLimit)throw Error('Choose a Sayo backup up to 16 MB.');
    const buffer=await file.arrayBuffer();
    if(reading!==sayoBindingRead)return;
    const backup=readSayoBackup(new Uint8Array(buffer));
    if(!backup.keyBindings.length&&!backup.deviceOptions&&!backup.hallSettings.length&&!backup.pictures.length)
      throw Error('This backup has saved assets. Open it in Sequences & text to recover them.');
    showSayoKeyBindings(backup);
    showSayoSocdPairs(backup);
    showSayoDeviceOptions(backup.deviceOptions);
    showSayoHallSettings(backup.hallSettings);
    showSayoPictures(backup.pictures);
    toast(backup.hallSettings.length?'Backup opened. Choose Hall tuning to preview.':
      backup.keyBindings.length?'Backup opened. Choose the bindings to import.':
        backup.pictures.length?'Backup opened. Choose a picture to preview.':
        'Backup opened. Review the device options to import.');
  }catch(e){if(reading===sayoBindingRead)toast(e.message);}
};
$('applySayoBindings').onclick=()=>{
  try{
    const layer=Number($('sayoBindingLayer').value);
    const selected=updateSayoBindingPreview();
    if(!selected.some(Boolean))return;
    const names=sequenceLabels.slice();
    const draft=planSayoBindings(extended.data,layer,selected,names);
    $('advancedKey').value=String(selected[0]?0:1);
    $('actionLayer').value=String(layer);
    extended.replace(draft);
    replaceSequenceLabels(names);
    state();
    tab('advanced');
    toast('Bindings applied to the profile. Review them before saving to the pad.');
  }catch(e){toast(e.message);}
};
$('applySayoOptions').onclick=()=>{
  if(!sayoDeviceOptions)return;
  const {draft,preview}=planSayoOptions(extended.data,sayoDeviceOptions,canImportSayoReleaseDelay(),canImportSayoScreenArea());
  if(!preview.length)return;
  extended.replace(draft);
  releaseSim();
  state();
  tab('lighting');
  toast('Device options applied to the profile. Save to pad to keep them. USB changes take effect after reconnecting.');
};
