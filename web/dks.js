const dksStageNames=['Shallow down','Deep down','Deep up','Shallow up'];
const dksOffset=(layer,key)=>MATCH_EXT_BYTES+(layer*2+key)*DKS_BYTES;
const dksTypeOffset=(layer,key)=>DKS_OUTPUT_OFFSET+(layer*2+key)*4;
const dksDepth=(bytes,offset)=>bytes[offset]+256*bytes[offset+1];
function setDksDepth(bytes,offset,value){
  bytes.set([value&255,value>>8],offset);
}
function dksKeyboardChord(mods,values){
  const keys=[];
  for(const code of values){
    if(code>=224&&code<=231)mods|=1<<(code-224);
    else if(code){
      if(!keyboardUsage(code))throw Error('Choose a valid keyboard usage.');
      if(!keys.includes(code))keys.push(code);
    }
  }
  if(keys.length>3)throw Error('Use up to three keys in a chord.');
  return [mods,keys[0]||0,keys[1]||0,keys[2]||0];
}
function sayoOutputRecipe(row,backup){
  const [a,b,c,d]=row.values;
  if(row.mode===0||row.mode===1)return {kind:DKS_KEYBOARD,values:dksKeyboardChord(a,row.mode===0?[b]:[b,c,d])};
  if(row.mode===2){
    if(a>31||[b,c,d].includes(128))throw Error('This mouse input exceeds the FriendsPad report range.');
    return {kind:DKS_MOUSE,values:[a,b,c,d]};
  }
  if(row.mode===3&&b<=1){
    if(!sayoMedia[a])throw Error('This media control is unavailable on FriendsPad.');
    return {kind:DKS_MEDIA,values:[sayoMedia[a],0,0,0]};
  }
  if(row.mode===15){
    if(a>=128)throw Error('The gamepad button index must be 0–127.');
    return {kind:DKS_GAMEPAD,values:[a+1,0,0,0]};
  }
  if(row.mode===63){
    if(!deviceCommands.has(a))throw Error(`Sayo device command ${a} is unavailable on FriendsPad.`);
    return {kind:DKS_DEVICE,values:[a,0,0,0]};
  }
  if(row.mode===3||row.mode===48||(row.mode>=64&&row.mode<128)||row.mode===240){
    const recipe=sayoBindingRecipe(row,backup,false);
    if(recipe.sequence)return {kind:DKS_SEQUENCE,source:recipe.sequence,group:recipe.group,titles:recipe.titles,
      values:recipe.action[0]===PARAMETER_SEQUENCE?[a,b,c,d]:[0,0,0,0]};
  }
  throw Error(`Sayo output mode ${row.mode} is unavailable on FriendsPad.`);
}
function sayoDksRecipe(binding,backup){
  const profile=backup.dynamic.get(binding.values[0]),tuning=backup.hallSettings.find(row=>row.key===binding.key);
  if(!profile)throw Error('This advanced key needs a DKS record in the backup.');
  if(!tuning)throw Error('This DKS key needs its Hall travel in the backup.');
  if(profile.shallow>=profile.deep||profile.deep>tuning.travel)throw Error('This DKS key has invalid travel positions.');
  const shallow=Math.max(1,Math.round(profile.shallow*1000/tuning.travel));
  const deep=Math.round(profile.deep*1000/tuning.travel),dks=new Uint8Array(DKS_BYTES);
  const outputs=new Uint8Array(4),scripts=[];
  setDksDepth(dks,0,shallow);setDksDepth(dks,2,deep);
  for(const [index,row] of profile.rows.entries()){
    if(!row.events)continue;
    if((row.events>>6)>1)throw Error('This DKS row cannot hold past shallow release.');
    const {kind,values,source,group,titles}=sayoOutputRecipe(row,backup);
    outputs[index]=source?DKS_KEYBOARD:kind;
    if(source)scripts.push({row:index,source,group,titles});
    dks.set([...values,row.events],4+5*index);
  }
  return {name:`Dynamic keystrokes · ${shallow/10}% / ${deep/10}%`,action:sayoAction(DKS),dks,outputs,scripts};
}
function parseDksChord(input){
  const keys=[];
  let mods=0;
  for(const text of input.trim()?input.split('+'):[]){
    const token=text.trim().toLowerCase();
    const modifier=sayoModifierNames.findIndex(label=>label.toLowerCase()===token||label.toLowerCase()==='left '+token);
    if(modifier>=0){mods|=1<<modifier;continue;}
    const named=[...bindings].find(([,name])=>name.toLowerCase()===token);
    const numeric=/^(?:hid )?0x([a-f0-9]{2})$/.exec(token);
    if(!named&&!numeric)throw Error('Use a key name such as A or Left Ctrl, or a HID code such as 0x04.');
    keys.push(named?named[0]:Number.parseInt(numeric[1],16));
  }
  return dksKeyboardChord(mods,keys);
}
const dksCurrentOffset=()=>dksOffset(Number($('actionLayer').value),Number($('advancedKey').value));
const dksCurrentTypes=()=>dksTypeOffset(Number($('actionLayer').value),Number($('advancedKey').value));
function setDksOutput(index,kind,bytes){
  extended.data.set(bytes,dksCurrentOffset()+4+index*5);
  extended.data[dksCurrentTypes()+index]=kind;
  extended.draw();state();
}
function dksNumber(name,min,max){
  const input=document.createElement('input');
  input.type='number';input.min=min;input.max=max;input.setAttribute('aria-label',name);
  return input;
}
function dksGroup(...controls){
  const group=document.createElement('div');
  group.className='dks-output-fields';
  group.append(...controls);
  return group;
}
function dksLabeled(text,input){
  const label=document.createElement('label');
  label.append(text,input);
  return label;
}
function dksNumberValue(input,current){
  return input.value===''?current:Math.min(+input.max,Math.max(+input.min,Math.round(+input.value)));
}
function boundOutputEditor(cell,name,chordName,currentData,write){
  const chord=document.createElement('input');
  const kind=document.createElement('select'),media=document.createElement('select'),sequence=document.createElement('select');
  const command=document.createElement('select');
  kind.setAttribute('aria-label',name+' output');
  media.setAttribute('aria-label',name+' media control');
  sequence.setAttribute('aria-label',name+' sequence');
  command.setAttribute('aria-label',name+' device command');
  options(kind,enumerate(['Keyboard','Media control','Gamepad button','Relative mouse','Sequence']));
  kind.add(new Option('Device control',String(DKS_DEVICE)));
  options(media,mediaNames.slice(1).map((label,id)=>[id+1,label]));
  options(sequence,Array.from({length:4},(_,id)=>[id,'Sequence '+(id+1)]));
  sequence.dataset.sequenceLabels='Sequence ';
  options(command,deviceCommands);
  const gamepad=dksNumber(name+' gamepad button',1,128);
  const mouse=['Buttons','X','Y','Wheel'].map((label,i)=>dksNumber(name+' mouse '+label,i?-127:0,i?127:31));
  const parameters=Array.from({length:4},(_,id)=>dksNumber(name+' parameter V'+id,0,255));
  chord.setAttribute('aria-label',chordName);
  chord.autocomplete='off';chord.spellcheck=false;
  const groups=[dksGroup(chord),dksGroup(media),dksGroup(dksLabeled('Button',gamepad)),
    dksGroup(...mouse.map((field,i)=>dksLabeled(['Buttons','X','Y','Wheel'][i],field))),
    dksGroup(sequence,...parameters.map((field,i)=>dksLabeled('V'+i,field))),dksGroup(command)];
  cell.className='dks-output';
  cell.append(kind,...groups);
  chord.onchange=()=>{
    try{
      write(DKS_KEYBOARD,parseDksChord(chord.value));
    }catch(e){toast(e.message);extended.draw();}
  };
  kind.onchange=()=>{
    const selected=Number(kind.value);
    const value=[DKS_MEDIA,DKS_GAMEPAD,DKS_DEVICE].includes(selected)?1:0;
    write(selected,[value,0,0,0]);
  };
  media.onchange=()=>write(DKS_MEDIA,[+media.value,0,0,0]);
  command.onchange=()=>write(DKS_DEVICE,[+command.value,0,0,0]);
  gamepad.onchange=()=>write(DKS_GAMEPAD,[dksNumberValue(gamepad,currentData()[0]),0,0,0]);
  for(const field of mouse)field.onchange=()=>write(DKS_MOUSE,mouse.map((el,i)=>{
    const byte=currentData()[i];
    return dksNumberValue(el,byte>=128?byte-256:byte)&255;
  }));
  const updateSequence=()=>write(DKS_SEQUENCE+Number(sequence.value),
    parameters.map((el,i)=>dksNumberValue(el,currentData()[i])));
  sequence.onchange=updateSequence;
  for(const field of parameters)field.onchange=updateSequence;
  return {chord,kind,groups,media,gamepad,mouse,sequence,parameters,command};
}
function drawBoundOutput(controls,output,values){
  const {chord,kind,groups,media,gamepad,mouse,sequence,parameters,command}=controls;
  const group=Math.min(DKS_SEQUENCE,output);
  kind.value=String(output===DKS_DEVICE?DKS_DEVICE:group);
  groups.forEach((element,i)=>element.hidden=i!==(output===DKS_DEVICE?5:group));
  if(output===DKS_KEYBOARD){
    const keys=Array.from(values.subarray(1)).filter(Boolean);
    chord.value=keys.length||values[0]?sayoChordName(keys,values[0]):'';
  }else if(output===DKS_MEDIA)media.value=values[0];
  else if(output===DKS_GAMEPAD)gamepad.value=values[0];
  else if(output===DKS_MOUSE)mouse.forEach((field,i)=>field.value=values[i]>=128?values[i]-256:values[i]);
  else if(output===DKS_DEVICE)command.value=values[0];
  else{
    sequence.value=output-DKS_SEQUENCE;
    parameters.forEach((field,i)=>field.value=values[i]);
  }
}
const dksInputs=[];
for(let index=0;index<4;++index){
  const row=$('dksRows').insertRow(),cell=row.insertCell();
  const currentData=()=>extended.data.subarray(dksCurrentOffset()+4+index*5,dksCurrentOffset()+8+index*5);
  const controls=boundOutputEditor(cell,`Row ${index+1}`,`Chord ${index+1}`,currentData,
    (kind,values)=>setDksOutput(index,kind,values));
  const selects=dksStageNames.map((stage,event)=>{
    const select=document.createElement('select');
    select.setAttribute('aria-label',`Chord ${index+1} ${stage.toLowerCase()}`);
    options(select,enumerate(event===3?['Release','Tap']:['Release','Tap','Keep held','Hold']));
    select.onchange=()=>{
      const offset=dksCurrentOffset()+8+index*5,shift=event*2;
      extended.write(offset,(extended.data[offset]&~(3<<shift))|(Number(select.value)<<shift));
    };
    row.insertCell().append(select);
    return select;
  });
  dksInputs.push({...controls,selects});
}
for(const [index,id] of ['dksShallow','dksDeep'].entries()){
  $(id).onchange=()=>{
    const input=$(id),offset=dksCurrentOffset(),data=extended.data;
    const low=index?dksDepth(data,offset)+1:1,high=index?1000:dksDepth(data,offset+2)-1;
    if(input.value!=='')setDksDepth(data,offset+index*2,Math.min(high,Math.max(low,Math.round(Number(input.value)*10))));
    extended.draw();state();
  };
}
function drawDks(mode,key){
  $('dksPanel').hidden=mode!==DKS;
  if(mode!==DKS)return;
  const layer=Number($('actionLayer').value),offset=dksOffset(layer,key),data=extended.data;
  $('dksShallow').value=dksDepth(data,offset)/10;
  $('dksDeep').value=dksDepth(data,offset+2)/10;
  for(const [index,controls] of dksInputs.entries()){
    const from=offset+4+index*5,output=data[dksTypeOffset(layer,key)+index],values=data.subarray(from,from+4);
    drawBoundOutput(controls,output,values);
    controls.selects.forEach((select,event)=>select.value=(data[from+4]>>(2*event))&3);
  }
}
