const sayoFileLimit=65536;
const sayoBackupLimit=16*1024*1024;
const sayoBackupHeader='Sayo Device Backup File 1.0';
const sayoBackupStart=65, sayoRecordHeader=6;
const sayoOptionsRecord=0x03, sayoKeysRecord=0x10, sayoTextRecord=0x17, sayoNameRecord=0x19, sayoScriptRecord=0x1a;
const sayoHallRecord=0x1c, sayoAdvancedRecord=0x1d;
const sayoKeyHeader=16, sayoLayerBytes=8;
const sayoOpcodeGroups=[
  [0,['END','NOP','JMP label','SJMP offset','AJMP page','SLEEP_X256 byte','SLEEP byte',
    'SLEEP_RAND_X256 byte','SLEEP_RAND byte','SLEEP_X256_VAL reg','SLEEP_VAL reg',
    'SLEEP_RAND_X8_VAL reg','SLEEP_RAND_VAL reg','SLEEP_U16 word','SLEEP_RAND_U16 word']],
  [16,['PRESS_SK byte','PRESS_GK byte','PRESS_MK byte','PRESS_MU byte']],
  [20,['PRESS_SK_VAL reg','PRESS_GK_VAL reg','PRESS_MK_VAL reg','PRESS_MU_VAL reg']],
  [24,['RELEASE_SK byte','RELEASE_GK byte','RELEASE_MK byte','RELEASE_MU byte']],
  [28,['RELEASE_SK_VAL reg','RELEASE_GK_VAL reg','RELEASE_MK_VAL reg','RELEASE_MU_VAL reg']],
  [32,['UPDATE','MO_XYZ byte byte','MO_XYZ_VAL byte reg','GA_XYZ byte word','GA_XYZ_VAL byte reg',
    'TB_XY word word','TB_XY_VAL reg reg','DIAL_DATA byte','DIAL_DATA_VAL reg']],
  [44,['PRESS_GAK byte','PRESS_GAK_VAL reg','RELEASE_GAK byte','RELEASE_GAK_VAL reg']],
  [52,['PRINT_REG reg']],
  [64,['JFA reg reg reg','JFB reg reg reg','JFG reg reg reg','JFL reg reg reg']],
  [68,['JA reg reg label','JB reg reg label','JG reg reg label','JL reg reg label']],
  [72,['JFC reg','JFNC reg','JFZ reg reg','JFNZ reg reg','DJFNZ reg reg','CJFNE reg reg reg']],
  [78,[
    'JC label','JNC label','JZ reg label','JNZ reg label','DJNZ reg label','CJNE reg reg label',
    'CALL label','RET','AND reg reg','AND8 reg byte','ADD_A reg','ADD8_A byte','SUB_A reg','SUB8_A byte',
    'OR_A reg','OR8_A byte','DEC reg','INC reg','MUL_A','DIV_A','XOR reg reg','XOR8 reg byte',
    'SHL reg reg','SHL8 reg byte','SHR reg reg','SHR8 reg byte','CLR reg','NOT reg','XCH reg reg',
    'CMP reg reg','PUSH reg','POP reg','MOV reg reg','MOV8 reg byte','MOV16 reg word','MOV32 reg dword',
    'ADD reg reg','ADD8 reg byte','ADD16 reg word','SUB reg reg','SUB8 reg byte','SUB16 reg word',
    'OR reg reg','OR8 reg byte','AND16 reg word','OR16 reg word','XOR16 reg word',
    'ADD32 reg dword','SUB32 reg dword','AND32 reg dword','OR32 reg dword','XOR32 reg dword',
    'ADD_R reg reg reg','SUB_R reg reg reg','AND_R reg reg reg','OR_R reg reg reg','XOR_R reg reg reg',
    'MUL_R reg reg reg','DIV_R reg reg reg','MOD_R reg reg reg','MOVSX8B reg reg','MOVSX16B reg reg',
    'MOV8SX reg byte','MOV16SX reg word','IMUL_A','IMUL_R reg reg reg'
  ]],
  [224,['LED_CTRL byte','LED_COL byte byte byte','START byte','STOP byte']],
  [240,['MALLOC reg','FREE reg','NEW_THREAD byte reg reg']],
  [244,['WHILE_UPDATE','JMP_TO_SCRIPT byte','MOV_PC2REG reg','VALUE_RELOAD reg','MODE_JOG','WAIT_IF_RELEASE','WAIT_IF_PRESS','EXIT_IF_RELEAS','EXIT_IF_PRESS','EXIT_IF_ANYKEY','RES','EXIT']]
];
const sayoOperandBytes={reg:1,byte:1,word:2,dword:4,label:2,offset:1,page:1};
const sayoBytecodes=new Map(), sayoInstructions=new Map();
for(const [first,group] of sayoOpcodeGroups){
  for(const [index,spec] of group.entries()){
    const [name,...types]=spec.split(' ');
    const width=types.reduce((sum,type)=>sum+sayoOperandBytes[type],0);
    const instruction={code:first+index,name,types,width};
    sayoBytecodes.set(instruction.code,instruction);
    sayoInstructions.set(name,instruction);
  }
}
const sayoRegisterCodes=new Map([
  [0,'V0'],[1,'V1'],[2,'V2'],[3,'V3'],
  [4,'R0'],[5,'R1'],[6,'R2'],[7,'R3'],[8,'*DPTR'],[9,'DPTR'],[10,'KEY_IO'],[15,'ZERO'],[16,'A'],[17,'B'],
  [18,'SYS_TIME_MS'],[19,'SYS_TIME_S'],[20,'SYS_KBLED'],[21,'SYS_KEY_COUNT'],[22,'SYS_KEY_LAY'],[23,'SCRIPT_ADDR'],[24,'RANDOM'],
  [27,'SELECTED_LED'],[28,'SELECTED_LED_COL'],[29,'ALL_LED_COL'],[31,'HE_KEY_LV'],
  ...Array.from({length:12},(_,index)=>[32+index,'R'+(4+index)]),
  ...Array.from({length:4},(_,index)=>[11+index,'*R'+index]),
  ...Array.from({length:4},(_,index)=>[44+index,'*R'+(4+index)]),
  ...Array.from({length:8},(_,index)=>[48+index,'*R'+index+'_16B']),
  ...Array.from({length:8},(_,index)=>[56+index,'*R'+index+'_32B']),
  [127,'GL_SIZE'],...Array.from({length:64},(_,index)=>[128+index,'GL_'+index])
]);
const sayoRegisterIds=new Map(Array.from(sayoRegisterCodes,([id,name])=>[name,id]));
const sayoHex=value=>'0x'+value.toString(16).toUpperCase().padStart(2,'0');
const sayoByte=value=>Number.isInteger(value)&&value>=0&&value<=255;
const sayoOffsetLabel=value=>'.byte_'+value.toString(16).padStart(4,'0');
function sayoOpcode(code,where){
  if(!sayoByte(code))throw Error(`${where} must have a numeric Sayo opcode from 0 to 255.`);
  const spec=sayoBytecodes.get(code);
  if(!spec)throw Error(`${where} uses unsupported Sayo opcode ${sayoHex(code)}.`);
  return spec;
}
function decodeSayoInstruction(spec,values,offset,where){
  let cursor=0,target=null;
  const parts=[spec.name];
  for(const type of spec.types){
    const start=cursor;
    cursor+=sayoOperandBytes[type];
    let value=0;
    if(type==='label')value=values[start]*256+values[start+1];
    else for(let i=start;i<cursor;++i)value+=values[i]*256**(i-start);
    if(type==='reg'){
      const register=sayoRegisterCodes.get(value);
      if(!register)throw Error(`${where} uses unsupported Sayo register ${sayoHex(value)}.`);
      parts.push(register);
      continue;
    }
    if(type==='label'||type==='offset'||type==='page'){
      target=type==='label'?value:type==='offset'?offset+(value<128?value:value-256):(offset&0xff00)+value;
      if(type!=='label')parts[0]='JMP';
      parts.push(sayoOffsetLabel(target));
    }else parts.push(sayoHex(value));
  }
  return {name:spec.name,text:parts.join(' '),offset,target,where};
}
const usesSayoRom=line=>/(?:^|\s)(?:SCRIPT_ADDR|\*DPTR)(?=\s|$)/i.test(line);
const sayoRomDirective=line=>/^\.ROM(?:\s|$)/i.test(line);
function sayoRomWords(bytes){
  const words=new Map();
  for(let offset=0;offset<bytes.length;offset+=2){
    const value=wordValue(bytes[offset],bytes[offset+1]??0);
    if(value)words.set(offset,value);
  }
  return words;
}
function appendSayoRom(source,bytes){
  const lines=[];
  let start=-1, data='';
  for(const [offset,value] of sayoRomWords(bytes)){
    if(offset!==start+data.length/2||data.length>=64){
      if(data)lines.push(`.ROM ${sayoHex(start)} ${data}`);
      start=offset;
      data='';
    }
    data+=sayoHex(value&255).slice(2)+sayoHex(value>>8).slice(2);
  }
  if(data)lines.push(`.ROM ${sayoHex(start)} ${data}`);
  return lines.length?[source,...lines].join('\n'):source;
}
function readSayoRomDirectives(lines){
  const words=new Map();
  let end=0,present=false;
  for(const [index,line] of lines.entries()){
    if(!sayoRomDirective(line))continue;
    const [,address,data,extra]=line.split(/\s+/);
    const start=integerToken(address);
    if(extra||!data||!/^(?:[\da-f]{4})+$/i.test(data)||!(start>=end&&start%2===0&&start+data.length/2<=65536))
      throw Error(`Sayo line ${index+1}: Use an even ROM address and non-overlapping hexadecimal byte pairs.`);
    end=start+data.length/2;
    for(let i=0;i<data.length;i+=4){
      const value=wordValue(parseInt(data.slice(i,i+2),16),parseInt(data.slice(i+2,i+4),16));
      if(value)words.set(start+i/2,value);
    }
    lines[index]='';
    present=true;
  }
  return present?words:null;
}
function assembleSayoRom(instructions,labels,codes){
  const bytes=[];
  const eventValue=(op,token)=>{
    const event=sayoEvents[op];
    if(event==='down'||event==='up')return scriptUsage(token,codes);
    if(event==='modifiers'||event==='buttons')return maskFor(token,event==='modifiers'?modifierNames:mouseMasks);
    if(event==='consumer'){
      const numeric=integerToken(token);
      if(Number.isInteger(numeric))return numeric;
      const target=sayoMedia[normalizeSymbol(token)];
      return Number(Object.keys(sayoMedia).find(name=>/^\d+$/.test(name)&&sayoMedia[name]===target));
    }
    return signedIntegerToken(token);
  };
  for(const {name,args,error} of instructions){
    const spec=sayoInstructions.get(name);
    bytes.push(spec.code);
    for(const [index,type] of spec.types.entries()){
      const token=args[index], width=sayoOperandBytes[type];
      if(type==='label'){
        const address=labels.get(token.replace(/^\./,'').toLowerCase())?.byte;
        if(!(address>=0&&address<=65535))throw error('Choose a label inside the original bytecode.');
        bytes.push(address>>8,address&255);
        continue;
      }
      const value=type==='reg'?sayoRegisterIds.get(token.toUpperCase().replace('SYS_KB_LED','SYS_KBLED')):
        eventValue(name,token);
      if(!Number.isInteger(value)||value<-(2**(width*8-1))||value>=2**(width*8))
        throw error(`Cannot encode ${token} in the original bytecode.`);
      for(let i=0;i<width;++i)bytes.push((value>>>(8*i))&255);
    }
  }
  return sayoRomWords(bytes);
}
function sayoInstructionsToSource(instructions,end,bytes){
  if(!instructions.some(row=>!['NOP','MODE_JOG','END'].includes(row.name)))throw Error('The Sayo script is empty.');
  const starts=new Set(instructions.map(row=>row.offset));
  starts.add(end);
  const targets=new Set();
  for(const {target,where} of instructions){
    if(target===null)continue;
    if(!starts.has(target))throw Error(`${where} jumps to invalid byte address ${target}.`);
    targets.add(target);
  }
  const source=[];
  const addressed=instructions.some(row=>sayoAddressOps.has(row.name));
  const marker=offset=>'.pc_'+offset.toString(16).padStart(4,'0')+':';
  for(const {name,text,offset} of instructions){
    if(targets.has(offset))source.push(sayoOffsetLabel(offset)+':');
    if(addressed){
      source.push(marker(offset),text);
    }else source.push(name==='END'?'EXIT':text);
  }
  if(instructions.at(-1).name!=='END'&&(addressed||instructions.at(-1).name!=='EXIT'||targets.has(end))){
    if(targets.has(end))source.push(sayoOffsetLabel(end)+':');
    if(addressed)source.push(marker(end),'END');else source.push('EXIT');
  }
  const text=source.join('\n');
  return instructions.some(row=>usesSayoRom(row.text))?appendSayoRom(text,bytes):text;
}
function compileSayoScriptGroup(entries,root,rootSource,codes,mediaCount){
  const byId=new Map(entries.filter(entry=>entry.kind==='script').map(entry=>[entry.slot,entry]));
  const indexes=new Map(), scripts=[];
  const enqueue=id=>{
    if(indexes.has(id))return indexes.get(id);
    const entry=byId.get(id);
    if(!entry?.data)throw Error(`The backup is missing an importable copy of script ${id+1}.`);
    if(scripts.length===sequenceSlotCount)throw Error(`This script chain needs more than ${sequenceSlotCount} FriendsPad sequence slots.`);
    const index=scripts.length;
    indexes.set(id,index);
    scripts.push(entry);
    return index;
  };
  enqueue(root);
  let linked=false;
  const sequences=[],sources=[];
  const resolve=id=>{linked=true;return enqueue(id);};
  for(let i=0;i<scripts.length;++i){
    const entry=scripts[i];
    try{
      const source=i===0&&rootSource!==null?rootSource:decodeSayoBinary(entry.data);
      sources.push(source);
      sequences.push(translateSayo(source,codes,mediaCount,resolve,i>0));
    }catch(error){throw Error(entry.label+' · '+error.message);}
  }
  if(linked&&sequences.some(sequence=>/^rom-range /m.test(sequence))){
    for(const [i,entry] of scripts.entries()){
      if(/^rom-range /m.test(sequences[i])||sources[i].split(/\r?\n/).some(sayoRomDirective))continue;
      try{sequences[i]=translateSayo(appendSayoRom(sources[i],entry.data),codes,mediaCount,resolve,i>0);}
      catch(error){throw Error(entry.label+' · '+error.message);}
    }
  }
  return {sequences,linked,titles:scripts.map(script=>script.title||'')};
}
function decodeSayoJson(source,details){
  let file;
  try{file=JSON.parse(source);}catch{throw Error('The Sayo script JSON is invalid.');}
  if(!Array.isArray(file?.steps))throw Error('Choose a SayoDevice script JSON file with a steps array.');
  if(details)details.title=typeof file.name==='string'?file.name:'';
  const instructions=[],bytes=[];
  let offset=0;
  for(const [index,row] of file.steps.entries()){
    const where='Sayo step '+(index+1);
    const spec=sayoOpcode(row?.mode,where);
    const values=row.values??[];
    if(!Array.isArray(values)||values.length!==spec.width||!values.every(sayoByte))
      throw Error(`${where} needs ${spec.width} operand bytes for ${spec.name}.`);
    if(offset+spec.width>=sayoFileLimit)throw Error(`${where} exceeds the 64 KB script byte limit.`);
    bytes.push(spec.code,...values);
    instructions.push(decodeSayoInstruction(spec,values,offset,where));
    if(spec.name==='END'){
      if(index!==file.steps.length-1)throw Error(`${where} ends the script before the final JSON step.`);
      return sayoInstructionsToSource(instructions,offset,bytes);
    }
    offset+=spec.width+1;
  }
  return sayoInstructionsToSource(instructions,offset,bytes);
}
function decodeSayoBinary(bytes){
  const instructions=[];
  let offset=0;
  while(offset<bytes.length){
    const where='Sayo byte '+sayoHex(offset);
    const spec=sayoOpcode(bytes[offset],where);
    const next=offset+spec.width+1;
    if(next>bytes.length)throw Error(`${where} is missing operand bytes for ${spec.name}.`);
    instructions.push(decodeSayoInstruction(spec,bytes.subarray(offset+1,next),offset,where));
    if(spec.name==='END')break;
    offset=next;
  }
  return sayoInstructionsToSource(instructions,offset,bytes);
}
function sayoBackupName(payload){
  const end=payload.indexOf(0,1);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(payload.subarray(1,end<0?payload.length:end));}
  catch{return '';}
}
function readSayoText(payload){
  const format=payload[0];
  const encoding=['ascii','ascii','gb18030','utf-16le'][format];
  if(!encoding)return null;
  const bytes=payload.subarray(1);
  let end=bytes.length;
  if(encoding==='utf-16le'){
    // UTF-16 stops at an aligned zero code unit, including when ASCII bytes alternate with zeros.
    for(let offset=0;offset+1<bytes.length;offset+=2)if(!bytes[offset]&&!bytes[offset+1]){end=offset;break;}
    if(end%2)return null;
  }else{
    const terminator=bytes.indexOf(0);
    if(terminator>=0)end=terminator;
  }
  let data;
  try{data=new TextDecoder(encoding==='ascii'?'utf-8':encoding,{fatal:true}).decode(bytes.subarray(0,end));}
  catch{return null;}
  if(!data||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(data))return null;
  if(encoding==='ascii'&&!/^[\x20-\x7e\r\n\t]+$/.test(data))return null;
  return {data,encoding};
}
function readSayoDeviceOptions(payload){
  // V1.0 device option bytes. Each enable mask is followed by its capability mask.
  const flag=(offset,mask)=>payload[offset+1]&mask?Boolean(payload[offset]&payload[offset+1]&mask):null;
  const rates=[1000,8000,4000,2000];
  const rate=payload[22];
  const delay=payload[8], maxDelay=payload[9];
  const pointer=flag(12,8);
  let screenArea=null;
  if(pointer!==null){
    const view=new DataView(payload.buffer,payload.byteOffset,payload.byteLength);
    const right=view.getUint16(0,true),bottom=view.getUint16(2,true);
    if(right&&bottom)screenArea=[view.byteLength>=30?view.getUint16(28,true):0,
      view.byteLength>=32?view.getUint16(30,true):0,right,bottom];
  }
  const settings={
    media:flag(12,2),
    mouse:flag(12,1),
    gamepad:flag(12,4|64)??flag(4,2),
    pointer,
    dial:flag(12,32)??flag(4,16),
    startupDelay:flag(4,1),
    lightingDisabled:flag(4,8),
    azerty:flag(4,32),
    pollingHz:rate<=payload[23]?rates[rate]??null:null,
    releaseDelayMs:maxDelay&&delay<=maxDelay?delay:null,
    screenArea
  };
  return Object.values(settings).some(value=>value!==null)?settings:null;
}
function readSayoHall(payload,key){
  // The first eight bytes include sensor readings and calibration data.
  if(payload.length<16)return null;
  const view=new DataView(payload.buffer,payload.byteOffset,payload.byteLength);
  const travel=payload[8]*50,mode=payload[9],actuation=view.getUint16(12,true),reset=view.getUint16(14,true);
  if(travel<500||travel>8000||mode>127||actuation>travel||reset>=actuation)return null;
  if(!mode)return {key,travel,mode,actuation,reset};
  if(payload.length<24)return null;
  const start=view.getUint16(16,true),end=view.getUint16(18,true);
  const repress=view.getUint16(20,true),release=view.getUint16(22,true);
  if(!repress||release<repress||release>travel||(mode===1&&(start>end||end>travel)))return null;
  return {key,travel,mode,actuation,reset,start,end,repress,release};
}
function readSayoBackup(bytes){
  if(bytes.length>sayoBackupLimit)throw Error('Choose a Sayo backup up to 16 MB.');
  if(bytes.length<sayoBackupStart||bytes[sayoBackupHeader.length]!==0||
     !Array.from(sayoBackupHeader,(ch,index)=>ch.charCodeAt(0)===bytes[index]).every(Boolean))
    throw Error('Choose a Sayo Device Backup File 1.0 (.sayobak).');
  const records=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const scripts=new Map(),names=new Map(),strings=new Map(),keys=new Map(),hall=new Map(),dynamic=new Map(),socd=new Map();
  const timed=new Map();
  const pictureBanks=new Map();
  let optionsRecord=null;
  for(let offset=sayoBackupStart;offset<bytes.length;){
    if(bytes.length-offset<sayoRecordHeader)throw Error(`Incomplete Sayo backup record at byte ${offset}.`);
    const tag=bytes[offset],slot=bytes[offset+1],size=records.getUint32(offset+2,true);
    const start=offset+sayoRecordHeader,end=start+size;
    if(end>bytes.length)throw Error(`Truncated Sayo backup record at byte ${offset}.`);
    if(tag===sayoOptionsRecord&&slot===0){
      if(optionsRecord)throw Error('The Sayo backup contains multiple device options records.');
      optionsRecord=bytes.subarray(start,end);
    }
    if(tag===sayoHallRecord){
      if(hall.has(slot))throw Error(`The Sayo backup contains multiple Hall settings records for key ${slot+1}.`);
      hall.set(slot,readSayoHall(bytes.subarray(start,end),slot));
    }
    if(tag===sayoPictureRecord&&(slot===1||slot===2)){
      if(pictureBanks.has(slot))throw Error(`The Sayo backup contains multiple picture banks for slot ${slot}.`);
      pictureBanks.set(slot,readSayoPictureBank(bytes.subarray(start,end),slot));
    }
    const advancedKind=tag===sayoAdvancedRecord&&size?bytes[start]:0;
    if(advancedKind===2||advancedKind===4){
      if(size<37)throw Error(`Incomplete Sayo timed-action record for slot ${slot+1}.`);
      if(timed.has(slot))throw Error(`The Sayo backup contains multiple timed-action records for slot ${slot+1}.`);
      const rows=Array.from({length:advancedKind===2?2:1},(_,index)=>{
        const from=start+4+index*8;
        return {mode:bytes[from],values:bytes.slice(from+4,from+8)};
      });
      timed.set(slot,{toggle:advancedKind===4,ticks:bytes[start+36],rows});
    }
    if((advancedKind===1&&size>=42)||(advancedKind===3&&size>=38)){
      const rows=Array.from({length:advancedKind===1?4:2},(_,index)=>{
        const from=start+4+index*8;
        return {mode:bytes[from],values:bytes.slice(from+4,from+8)};
      });
      if(advancedKind===1){
        if(dynamic.has(slot))throw Error(`The Sayo backup contains multiple DKS records for slot ${slot+1}.`);
        rows.forEach((row,index)=>row.events=bytes[start+38+index]);
        dynamic.set(slot,{shallow:bytes[start+36]*50,deep:bytes[start+37]*50,rows});
      }else{
        if(socd.has(slot))throw Error(`The Sayo backup contains multiple SOCD records for slot ${slot+1}.`);
        socd.set(slot,{keyXor:bytes[start+1],mode:bytes[start+36],bottom:bytes[start+37],rows});
      }
    }
    if(tag===sayoKeysRecord&&size>=sayoKeyHeader+sayoLayerBytes&&(size-sayoKeyHeader)%sayoLayerBytes===0){
      if(keys.has(slot))throw Error(`The Sayo backup contains multiple records for key ${slot+1}.`);
      const layers=[];
      for(let pos=start+sayoKeyHeader,layer=0;pos<end;pos+=sayoLayerBytes,++layer)
        layers.push({key:slot,layer,mode:bytes[pos],values:bytes.slice(pos+4,pos+8)});
      keys.set(slot,layers);
    }
    if(tag===sayoScriptRecord&&size&&bytes[start]!==0){
      if(scripts.has(slot))throw Error(`The Sayo backup contains multiple scripts for slot ${slot+1}.`);
      scripts.set(slot,size<=sayoFileLimit?bytes.slice(start,end):null);
    }
    if(tag===sayoNameRecord&&size>1&&size<=sayoFileLimit){
      const name=sayoBackupName(bytes.subarray(start,end)).replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,80);
      if(name)names.set(slot,name);
    }
    if(tag===sayoTextRecord&&size>1&&size<=sayoFileLimit){
      const text=readSayoText(bytes.subarray(start,end));
      if(text)strings.set(slot,text);
    }
    offset=end;
  }
  const entries=[];
  for(const [slot,data] of [...scripts].sort(([left],[right])=>left-right)){
    const name=names.get(slot);
    entries.push({kind:'script',slot,label:`Script ${slot+1}${name?' · '+name:''}`,title:name||'',data});
  }
  for(const [slot,text] of [...strings].sort(([left],[right])=>left-right)){
    const suffix=text.encoding==='ascii'?'':` · ${text.encoding.toUpperCase()}`;
    entries.push({kind:'text',slot,label:`Text ${slot+1}${suffix}`,...text});
  }
  const keyBindings=[...keys].sort(([left],[right])=>left-right).flatMap(([,layers])=>layers);
  const hallSettings=[...hall.values()].filter(Boolean).sort((a,b)=>a.key-b.key);
  const deviceOptions=optionsRecord?readSayoDeviceOptions(optionsRecord):null;
  const pictures=[...pictureBanks].sort(([left],[right])=>left-right).flatMap(([,images])=>images);
  if(!entries.length&&!keyBindings.length&&!deviceOptions&&!hallSettings.length&&!pictures.length)
    throw Error(hall.size?'This Sayo backup has no complete Hall settings with valid travel and thresholds.':
      'This Sayo backup has no supported key records, saved scripts, text, or device options.');
  for(const slot of timed.keys())if(dynamic.has(slot)||socd.has(slot))
    throw Error(`The Sayo backup contains conflicting advanced actions for slot ${slot+1}.`);
  return {entries,keyBindings,deviceOptions,hallSettings,dynamic,socd,timed,pictures};
}
function readSayoScriptFile(buffer,name,details){
  if(buffer.byteLength>sayoFileLimit)throw Error('Choose a Sayo script file up to 64 KB.');
  if(/\.bin$/i.test(name))return decodeSayoBinary(new Uint8Array(buffer));
  let source;
  try{source=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}
  catch{throw Error('Choose UTF-8 Sayo source, a script JSON export, a raw script BIN, or a SAYOBAK backup.');}
  return /\.json$/i.test(name)?decodeSayoJson(source,details):source;
}
