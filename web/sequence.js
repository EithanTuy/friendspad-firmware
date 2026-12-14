const legacySequenceLength=24, sequenceLength=96;
const sequenceOps={repeat:240,'while-held':241,'if-released':242,media:243,click:244,
  down:245,up:246,modifiers:247,buttons:248,consumer:249,mode:250,sleep:251,unicode:252,goto:253,
  'gamepad-down':254,'gamepad-up':255};
const scriptModes=['','toggle','momentary','once'];
const enterJogMode=4;
const heldCommands=['down','up','modifiers','buttons','consumer','gamepad-down','gamepad-up'];
const sequenceNames=Object.fromEntries(Object.entries(sequenceOps).map(([name,code])=>[code,name]));
const wordValue=(low,high)=>low+(high<<8);
const wordStep=(command,value)=>[sequenceOps[command],value&255,value>>8];
const unicodeValue=value=>value>=32&&value<0xfffe&&(value<0xd800||value>0xdfff);
const keyboardUsage=code=>code>=4&&code<=0xdd;
const flowCodes={gbk:99,'print-reg':100,'rom-range':101,'rom-bytes':102,'sync-reports':103,move:136,add8:137,sub8:138,inc:139,dec:140,jz:141,jnz:142,djnz:143,
  'wait-key':144,'exit-if':145,exit:146,'jump-to':147,'sleep-reg':148,'down-reg':149,'up-reg':150,
  'mod-down':151,'mod-up':152,'mouse-down':153,'mouse-up':154,'media-down':155,'media-up':156,
  'div-a':157,'sub-reg':158,'add-reg':159,'store-operand':210,'reload-parameter':211,
  'mouse-move':212,'mouse-move-register':213,'gamepad-axis-literal':214,'gamepad-axis-register':215,
  'pointer-literal':216,'pointer-register':217,dial:218,'dial-register':219,'control-register':220,
  'allocate-memory':221,'free-memory':222,'source-address':223,'compare-greater':232,'compare-less':233,
  'jump-compared':234,'sleep-random':235,'sleep-scaled-register':236,'sleep-random-register':237,
  'read-program-counter':238,'jump-register':239};
const registerJumpConditions=['carry','no-carry','different','compared','not-compared'];
const reportSyncModes=['update','wait-update'];
const sequenceSlotCount=4, transferSequence=registerJumpConditions.length;
const firstThread=transferSequence+1, threadIds=4;
const firstKeyScriptControl=firstThread+threadIds;
const keyScriptNames=['start-key-script','stop-key-script'];
const sequenceTransferStep=(code,ticks)=>code===flowCodes['jump-register']&&ticks===transferSequence;
const threadStep=(code,ticks)=>code===flowCodes['jump-register']&&ticks>=firstThread&&ticks<firstThread+threadIds;
const keyScriptStep=(code,ticks)=>code===flowCodes['jump-register']&&
  ticks>=firstKeyScriptControl&&ticks<firstKeyScriptControl+keyScriptNames.length;
const needsProgramAddress=(code,ticks)=>code===flowCodes['read-program-counter']||
  (code===flowCodes['jump-register']&&!sequenceTransferStep(code,ticks)&&!keyScriptStep(code,ticks));
const unsignedCompare=128;
const scriptControls=['modifier-down','modifier-up','mouse-down','mouse-up','media-down','media-up','gamepad-down','gamepad-up'];
const mathOperations=['add','sub','and','or','xor','mul','div','mod','shl','shr'];
const mathGroups=[
  {start:160,count:10,suffix:'register'}, {start:170,count:10,suffix:'immediate'},
  {start:180,count:5,suffix:'literal'}, {start:185,count:8,suffix:'from'}
];
const mathCodes={'literal-low':193,'literal-high':194,'load-operand':195,invert:196,swap:197,
  compare:198,'compare-unequal':199,jc:200,jnc:201,jne:202,call:203,ret:204,push:205,pop:206,
  'sign-extend8':207,'sign-extend16':208,'mul-a':209};
for(const {start,count,suffix} of mathGroups)
  for(let op=0;op<count;++op)mathCodes[mathOperations[op]+'-'+suffix]=start+op;
const mathNames=Object.fromEntries(Object.entries(mathCodes).map(([name,code])=>[code,name]));
const mathBranches=['jc','jnc','jne','call'];
const flowNames=Object.fromEntries(Object.entries(flowCodes).map(([name,code])=>[code,name]));
const systemRegisters=['KEY_IO','SYS_KEY_COUNT','SYS_TIME_MS','SYS_TIME_S','SYS_KBLED','ZERO'];
const keyboardLedRegister=16+systemRegisters.indexOf('SYS_KBLED');
const parameterFirst=16+systemRegisters.length,globalSize=parameterFirst+4,globalFirst=globalSize+1;
const registerLimit=globalFirst+64;
const indirectLimit=registerLimit+24;
const randomRegister=indirectLimit,scriptAddressRegister=randomRegister+1,romByteRegister=scriptAddressRegister+1;
const keyboardLayerRegister=romByteRegister+1,hallTravelRegister=keyboardLayerRegister+1;
const lightRegisterFirst=hallTravelRegister+1;
const lightRegisterNames=['SELECTED_LED','SELECTED_LED_COL','ALL_LED_COL'];
const registerOperandLimit=lightRegisterFirst+lightRegisterNames.length;
const lightRegister=id=>id>=lightRegisterFirst&&id<registerOperandLimit;
const romRegister=id=>id===scriptAddressRegister||id===romByteRegister;
const indirectRegister=id=>id>=registerLimit&&id<indirectLimit;
const parameterRegister=id=>id>=parameterFirst&&id<globalSize;
const writableRegister=id=>id<16||(id>=parameterFirst&&id<=randomRegister)||
  id===keyboardLedRegister||id===keyboardLayerRegister||id===hallTravelRegister||lightRegister(id);
const flowConditions=['up','down','any'];
const flowOutput=['mod-down','mod-up','mouse-down','mouse-up','media-down','media-up'];
const mathOpcode=code=>code>=160&&code<=209;
const scriptHidOpcode=code=>code>=212&&code<=220;
const flowOpcode=code=>(code>=flowCodes.gbk&&code<=223)||(code>=232&&code<=239);
const comparisonOpcode=code=>code===flowCodes['compare-greater']||code===flowCodes['compare-less'];
const pixelPointerStep=(code,arg)=>code===flowCodes['pointer-literal']&&arg!==0;
const firstRegisterOperand=(code,arg)=>comparisonOpcode(code)?arg&127:pixelPointerStep(code,arg)&&arg>=2?arg-2:arg;
const signedByte=value=>value<128?value:value-256;
const signedIntegerToken=token=>token?.startsWith('-')?-integerToken(token.slice(1)):integerToken(token);
function registerName(id){
  if(id<16)return 'R'+id;
  if(id<parameterFirst)return systemRegisters[id-16];
  if(id<globalSize)return 'V'+(id-parameterFirst);
  if(id===randomRegister)return 'RANDOM';
  if(id===scriptAddressRegister)return 'SCRIPT_ADDR';
  if(id===romByteRegister)return '*DPTR';
  if(id===keyboardLayerRegister)return 'SYS_KEY_LAY';
  if(id===hallTravelRegister)return 'HE_KEY_LV';
  if(lightRegister(id))return lightRegisterNames[id-lightRegisterFirst];
  if(indirectRegister(id)){
    const index=id-registerLimit;
    return '*R'+index%8+['','_16B','_32B'][Math.floor(index/8)];
  }
  return id===globalSize?'GL_SIZE':'GL_'+(id-globalFirst);
}
function registerIndex(token){
  const name=(token||'').toUpperCase();
  if(name==='A'||name==='B')return name==='A'?6:7;
  if(name==='DPTR')return 4;
  if(name==='RANDOM')return randomRegister;
  if(name==='SCRIPT_ADDR')return scriptAddressRegister;
  if(name==='*DPTR')return romByteRegister;
  if(name==='SYS_KEY_LAY')return keyboardLayerRegister;
  if(name==='HE_KEY_LV')return hallTravelRegister;
  const led=lightRegisterNames.indexOf(name);
  if(led>=0)return lightRegisterFirst+led;
  const pointer=/^\*R([0-7])(?:_(16|32)B)?$/.exec(name);
  if(pointer)return registerLimit+Number(pointer[1])+(pointer[2]==='32'?16:pointer[2]==='16'?8:0);
  if(/^R(?:[0-9]|1[0-5])$/.test(name))return Number(name.slice(1));
  if(/^V[0-3]$/.test(name))return parameterFirst+Number(name.slice(1));
  if(name==='GL_SIZE')return globalSize;
  if(/^GL_(?:[0-9]|[1-5][0-9]|6[0-3])$/.test(name))return globalFirst+Number(name.slice(3));
  const index=systemRegisters.indexOf(name==='SYS_KB_LED'?'SYS_KBLED':name);
  return index<0?NaN:index+16;
}
function flowStepOK(code,arg,ticks,index,mediaCount){
  if(code===flowCodes.gbk){
    if(!ticks)return (arg>=32&&arg<=126)||arg===0x80;
    return ticks>=0x81&&ticks<=0xfe&&arg>=0x40&&arg<=0xfe&&arg!==0x7f;
  }
  if(code===flowCodes['print-reg'])return arg<registerOperandLimit&&ticks<=1;
  if(code===flowCodes['rom-range'])return !(arg&1);
  if(code===flowCodes['rom-bytes'])return true;
  if(code===flowCodes['sync-reports'])return arg<reportSyncModes.length&&!ticks;
  if(code<136)return true;
  if(mathOpcode(code))return mathStepOK(code,arg,ticks,index);
  switch(flowNames[code]){
    case 'move':case 'sub-reg':case 'add-reg':return writableRegister(arg)&&ticks<registerOperandLimit;
    case 'add8':case 'sub8':return writableRegister(arg);
    case 'inc':case 'dec':case 'store-operand':return writableRegister(arg)&&!ticks;
    case 'jz':case 'jnz':return arg<registerOperandLimit&&ticks<=sequenceLength&&ticks!==index;
    case 'djnz':return writableRegister(arg)&&ticks<=sequenceLength;
    case 'wait-key':return arg<=1&&!ticks;
    case 'exit-if':return arg<=2&&!ticks;
    case 'exit':case 'div-a':return !arg&&!ticks;
    case 'jump-to':return arg<=sequenceLength&&arg!==index&&!ticks;
    case 'sleep-reg':case 'down-reg':case 'up-reg':return arg<registerOperandLimit&&!ticks;
    case 'allocate-memory':case 'free-memory':return writableRegister(arg)&&!ticks;
    case 'mod-down':case 'mod-up':return arg>0;
    case 'mouse-down':case 'mouse-up':return arg>0&&arg<=31;
    case 'media-down':case 'media-up':return arg>0&&arg<mediaCount;
    case 'reload-parameter':return parameterRegister(arg)&&!ticks;
    case 'mouse-move':return arg<3;
    case 'mouse-move-register':return arg<3&&ticks<registerOperandLimit;
    case 'gamepad-axis-literal':return arg<6&&!ticks;
    case 'gamepad-axis-register':return arg<6&&ticks<registerOperandLimit;
    case 'pointer-literal':return arg<2?!ticks:arg-2<registerOperandLimit&&ticks<registerOperandLimit;
    case 'pointer-register':return arg<registerOperandLimit&&ticks<registerOperandLimit;
    case 'compare-greater':case 'compare-less':return firstRegisterOperand(code,arg)<registerOperandLimit&&ticks<registerOperandLimit;
    case 'dial':return arg<=3&&!ticks;
    case 'dial-register':case 'sleep-scaled-register':return arg<registerOperandLimit&&!ticks;
    case 'control-register':return arg<scriptControls.length&&ticks<registerOperandLimit;
    case 'jump-compared':return arg<=sequenceLength&&arg!==index&&!ticks;
    case 'sleep-random':return true;
    case 'sleep-random-register':return arg<registerOperandLimit&&(ticks===0||ticks===3);
    case 'source-address':return true;
    case 'read-program-counter':return writableRegister(arg)&&!ticks;
    case 'jump-register':
      if(keyScriptStep(code,ticks))return arg<=2;
      return sequenceTransferStep(code,ticks)?arg<sequenceSlotCount:
        arg<registerOperandLimit&&(ticks<registerJumpConditions.length||threadStep(code,ticks));
    default:return false;
  }
}
function mathStepOK(code,arg,ticks,index){
  if(code<170)return writableRegister(arg)&&ticks<registerOperandLimit;
  if(code<180)return writableRegister(arg);
  if(code<185)return writableRegister(arg)&&!ticks;
  if(code<193)return writableRegister(arg)&&ticks<registerOperandLimit;
  switch(mathNames[code]){
    case 'literal-low':case 'literal-high':return true;
    case 'load-operand':case 'push':return arg<registerOperandLimit&&!ticks;
    case 'invert':case 'pop':return writableRegister(arg)&&!ticks;
    case 'swap':return writableRegister(arg)&&writableRegister(ticks);
    case 'sign-extend8':case 'sign-extend16':return writableRegister(arg)&&ticks<registerOperandLimit;
    case 'compare':case 'compare-unequal':return arg<registerOperandLimit&&ticks<registerOperandLimit;
    case 'jc':case 'jnc':case 'jne':return arg<=sequenceLength&&arg!==index&&!ticks;
    case 'call':return arg<sequenceLength&&!ticks;
    case 'ret':case 'mul-a':return !arg&&!ticks;
    default:return false;
  }
}
function mathText(code,arg,ticks){
  const name=mathNames[code];
  if((code>=160&&code<170)||(code>=185&&code<193)||
     ['swap','compare','compare-unequal','sign-extend8','sign-extend16'].includes(name))
    return `${name} ${registerName(arg)} ${registerName(ticks)}`;
  if(code<180)return `${name} ${registerName(arg)} ${ticks}`;
  if(name==='literal-low'||name==='literal-high')return `${name} ${wordValue(arg,ticks)}`;
  if(mathBranches.includes(name))return `${name} ${arg+1}`;
  if(name==='ret'||name==='mul-a')return name;
  return `${name} ${registerName(arg)}`;
}
function parseMath(name,a,b,c){
  if(c!==undefined||!Object.hasOwn(mathCodes,name))return undefined;
  const code=mathCodes[name],value=integerToken(a),reg=registerIndex(a);
  if((code<170||(code>=185&&code<193))||
     ['swap','compare','compare-unequal','sign-extend8','sign-extend16'].includes(name))
    return [code,reg,registerIndex(b)];
  if(code<180)return [code,reg,integerToken(b)];
  if(b!==undefined)return undefined;
  if(name==='literal-low'||name==='literal-high')
    return [code,value>=0&&value<=65535?value&255:NaN,value>>8];
  if(mathBranches.includes(name))return [code,value-1,0];
  if(name==='ret'||name==='mul-a')return a===undefined?[code,0,0]:undefined;
  return [code,reg,0];
}
function flowText(code,arg,ticks){
  if(code===flowCodes.gbk)return 'gbk '+wordValue(arg,ticks).toString(16).toUpperCase().padStart(4,'0');
  if(threadStep(code,ticks))return `start-thread ${ticks-firstThread} ${registerName(arg)}`;
  if(code===flowCodes['print-reg'])return `${ticks?'print-signed':'print-reg'} ${registerName(arg)}`;
  if(code===flowCodes['rom-range'])return `rom-range ${wordValue(arg,ticks)}`;
  if(code===flowCodes['rom-bytes'])return `rom-bytes ${sayoHex(arg)} ${sayoHex(ticks)}`;
  if(code===flowCodes['sync-reports'])return reportSyncModes[arg];
  if(mathOpcode(code))return mathText(code,arg,ticks);
  if(code<136)return `${code<120?'mov-low':'mov-high'} R${code-(code<120?104:120)} ${wordValue(arg,ticks)}`;
  const name=flowNames[code];
  if(name==='wait-key'||name==='exit-if')return `${name} ${flowConditions[arg]}`;
  if(name==='jump-to'||name==='jump-compared')return `${name} ${arg+1}`;
  if(name==='sleep-random'||name==='source-address')return `${name} ${wordValue(arg,ticks)}`;
  if(sequenceTransferStep(code,ticks))return `jump-sequence ${arg+1}`;
  if(keyScriptStep(code,ticks))return `${keyScriptNames[ticks-firstKeyScriptControl]} ${arg}`;
  if(name==='jump-register')return `${name} ${registerName(arg)} ${registerJumpConditions[ticks]}`;
  if(name==='sleep-random-register')return `${name} ${registerName(arg)} ${1<<ticks}`;
  if(name==='exit'||name==='div-a')return name;
  if(name==='pointer-literal'){
    if(!arg)return name;
    if(arg===1)return 'pointer-pixels';
    return `pointer-pixel-register ${registerName(arg-2)} ${registerName(ticks)}`;
  }
  if(name==='mouse-move')return `${name} ${arg} ${signedByte(ticks)}`;
  if(name==='mouse-move-register'||name==='gamepad-axis-register')return `${name} ${arg} ${registerName(ticks)}`;
  if(comparisonOpcode(code))return `${name}${arg&unsignedCompare?'-unsigned':''} ${registerName(firstRegisterOperand(code,arg))} ${registerName(ticks)}`;
  if(name==='pointer-register')return `${name} ${registerName(arg)} ${registerName(ticks)}`;
  if(name==='dial'||name==='gamepad-axis-literal')return `${name} ${arg}`;
  if(name==='control-register')return `${name} ${scriptControls[arg]} ${registerName(ticks)}`;
  if(flowOutput.includes(name))return `${name} ${arg} ${ticks}`;
  if(['jz','jnz','djnz'].includes(name))return `${name} ${registerName(arg)} ${ticks+1}`;
  if(['move','sub-reg','add-reg'].includes(name))return `${name} ${registerName(arg)} ${registerName(ticks)}`;
  if(['add8','sub8'].includes(name))return `${name} ${registerName(arg)} ${ticks}`;
  return `${name} ${registerName(arg)}`;
}
function parseFlow(cmd,a,b,c){
  if(c!==undefined)return undefined;
  if(a===undefined&&reportSyncModes.includes(cmd))return [flowCodes['sync-reports'],reportSyncModes.indexOf(cmd),0];
  const value=integerToken(a),other=integerToken(b),reg=registerIndex(a);
  const op=flowCodes[cmd];
  if(cmd==='gbk'&&!b&&/^[\da-f]{4}$/i.test(a||'')){
    const word=parseInt(a,16);
    return [op,word&255,word>>8];
  }
  if((cmd==='print-reg'||cmd==='print-signed')&&!b)return [flowCodes['print-reg'],reg,cmd==='print-signed'?1:0];
  if((cmd==='mov-low'||cmd==='mov-high')&&reg<16&&other>=0&&other<=65535)
    return [(cmd==='mov-low'?104:120)+reg,other&255,other>>8];
  if((cmd==='exit'||cmd==='div-a'||cmd==='pointer-literal')&&!a)return [op,0,0];
  if(cmd==='pointer-pixels'&&!a)return [flowCodes['pointer-literal'],1,0];
  if(cmd==='pointer-pixel-register')return [flowCodes['pointer-literal'],reg+2,registerIndex(b)];
  if(cmd==='mouse-move'){
    const delta=signedIntegerToken(b);
    return [op,value,delta>=-128&&delta<=127?delta&255:NaN];
  }
  if(cmd==='mouse-move-register'||cmd==='gamepad-axis-register')return [op,value,registerIndex(b)];
  if(['pointer-register','compare-greater','compare-less'].includes(cmd))return [op,reg,registerIndex(b)];
  if(['compare-greater-unsigned','compare-less-unsigned'].includes(cmd))
    return [flowCodes[cmd.replace('-unsigned','')],reg+unsignedCompare,registerIndex(b)];
  if((cmd==='dial'||cmd==='gamepad-axis-literal')&&!b)return [op,value,0];
  if(cmd==='control-register')return [op,scriptControls.indexOf(a),registerIndex(b)];
  if((cmd==='wait-key'||cmd==='exit-if')&&!b)return [op,flowConditions.indexOf(a),0];
  if((cmd==='jump-to'||cmd==='jump-compared')&&!b)return [op,value-1,0];
  if(['sleep-random','source-address','rom-range'].includes(cmd)&&!b&&value>=0&&value<=65535)return [op,value&255,value>>8];
  if(cmd==='rom-bytes')return [op,value,other];
  if(cmd==='jump-register')return [op,reg,registerJumpConditions.indexOf(b)];
  if(cmd==='jump-sequence'&&!b)return [flowCodes['jump-register'],value-1,transferSequence];
  const keyScript=keyScriptNames.indexOf(cmd);
  if(keyScript>=0&&!b)return [flowCodes['jump-register'],value,firstKeyScriptControl+keyScript];
  if(cmd==='start-thread'&&value>=0&&value<threadIds)return [flowCodes['jump-register'],registerIndex(b),firstThread+value];
  if(cmd==='sleep-random-register')return [op,reg,other===1?0:other===8?3:NaN];
  if(['jz','jnz','djnz'].includes(cmd))return [op,reg,other-1];
  if(['move','sub-reg','add-reg'].includes(cmd))return [op,reg,registerIndex(b)];
  if(['add8','sub8'].includes(cmd))return [op,reg,other];
  if(['sleep-reg','inc','dec','down-reg','up-reg','store-operand','reload-parameter','dial-register',
    'allocate-memory','free-memory','sleep-scaled-register','read-program-counter'].includes(cmd)&&!b)return [op,reg,0];
  if(flowOutput.includes(cmd))return [op,value,other];
  return undefined;
}
function registerOperandFields(code,arg=0){
  if(pixelPointerStep(code,arg)&&arg>=2)return 3;
  const name=mathNames[code]||flowNames[code];
  if((code>=160&&code<170)||(code>=185&&code<193)||
     ['move','add-reg','sub-reg','swap','compare','compare-unequal','sign-extend8','sign-extend16','pointer-register',
       'compare-greater','compare-less'].includes(name))return 3;
  if((code>=170&&code<185)||['add8','sub8','inc','dec','jz','jnz','djnz','sleep-reg','down-reg','up-reg',
    'load-operand','invert','push','pop','store-operand','dial-register','allocate-memory','free-memory',
    'sleep-scaled-register','sleep-random-register','read-program-counter','jump-register','print-reg'].includes(name))return 1;
  return ['mouse-move-register','gamepad-axis-register','control-register'].includes(name)?2:0;
}
function registerWriteFields(code){
  if(code>=160&&code<193)return 1;
  const name=mathNames[code]||flowNames[code];
  if(name==='swap')return 3;
  return ['move','add-reg','sub-reg','add8','sub8','inc','dec','djnz','store-operand','invert','pop',
    'allocate-memory','free-memory','sign-extend8','sign-extend16','read-program-counter'].includes(name)?1:0;
}
function usesScriptKeyboardStep(code,arg,ticks){
  const fields=registerOperandFields(code,arg),writes=registerWriteFields(code);
  return Boolean((fields&1)&&firstRegisterOperand(code,arg)===keyboardLayerRegister||
    (fields&2)&&ticks===keyboardLayerRegister||(writes&1)&&arg===keyboardLedRegister||(writes&2)&&ticks===keyboardLedRegister);
}
function usesHallTravelStep(code,arg,ticks){
  const fields=registerOperandFields(code,arg);
  return Boolean((fields&1)&&firstRegisterOperand(code,arg)===hallTravelRegister||(fields&2)&&ticks===hallTravelRegister);
}
function usesScriptLightStep(code,arg,ticks){
  const fields=registerOperandFields(code,arg);
  return Boolean((fields&1)&&lightRegister(firstRegisterOperand(code,arg))||(fields&2)&&lightRegister(ticks));
}
function usesRegisterStep(code,arg,ticks){
  if(code===flowCodes['store-operand']||code===flowCodes['reload-parameter'])return true;
  const fields=registerOperandFields(code,arg);
  return Boolean((fields&1)&&firstRegisterOperand(code,arg)>=parameterFirst||(fields&2)&&ticks>=parameterFirst);
}
function usesScriptMemoryStep(code,arg,ticks){
  if(code===flowCodes['allocate-memory']||code===flowCodes['free-memory'])return true;
  const fields=registerOperandFields(code,arg);
  return Boolean((fields&1)&&indirectRegister(firstRegisterOperand(code,arg))||(fields&2)&&indirectRegister(ticks));
}
function usesScriptTimingStep(code,arg,ticks){
  if(code>=flowCodes['compare-greater']&&code<=flowCodes['sleep-random-register'])return true;
  const fields=registerOperandFields(code,arg);
  return Boolean((fields&1)&&firstRegisterOperand(code,arg)===randomRegister||(fields&2)&&ticks===randomRegister);
}
function usesScriptAddressStep(code,arg,ticks){
  return code===flowCodes['source-address']||needsProgramAddress(code,ticks)||
    Boolean(comparisonOpcode(code)&&(arg&unsignedCompare));
}
function usesScriptRomStep(code,arg,ticks){
  const fields=registerOperandFields(code,arg);
  return code===flowCodes['rom-range']||code===flowCodes['rom-bytes']||
    Boolean((fields&1)&&romRegister(firstRegisterOperand(code,arg))||(fields&2)&&romRegister(ticks));
}

function sequenceStepOK(code,arg,ticks,index,validKey,mediaCount){
  if(![code,arg,ticks].every(n=>Number.isInteger(n)&&n>=0&&n<=255))return false;
  if(flowOpcode(code))return flowStepOK(code,arg,ticks,index,mediaCount);
  if(code<245&&!ticks)return !code&&!arg;
  switch(sequenceNames[code]){
    case 'repeat':case 'while-held':return arg<index;
    case 'if-released':return arg>index&&arg<=sequenceLength;
    case 'media':return arg>=1&&arg<mediaCount;
    case 'click':return arg>=1&&arg<=5;
    case 'down':case 'up':return keyboardUsage(arg);
    case 'modifiers':return true;
    case 'buttons':return arg<=31;
    case 'consumer':return arg<mediaCount;
    case 'mode':return ticks===0&&(arg===enterJogMode||index===0&&arg>=1&&arg<=3);
    case 'sleep':return wordValue(arg,ticks)>0;
    case 'unicode':return unicodeValue(wordValue(arg,ticks));
    case 'goto':return arg!==index&&arg<=sequenceLength&&ticks===0;
    case 'gamepad-down':case 'gamepad-up':return arg>=1&&arg<=128;
    default:return code===0||validKey(code);
  }
}
function sequenceTextLine(code,arg,ticks){
  if(!code&&!arg&&!ticks)return '';
  if(flowOpcode(code))return flowText(code,arg,ticks);
  const name=sequenceNames[code];
  if(name==='repeat')return `repeat ${ticks} from ${arg+1}`;
  if(name==='while-held')return `while-held from ${arg+1}`;
  if(name==='if-released')return `if-released goto ${arg+1}`;
  if(name==='mode')return arg===enterJogMode?'mode-jog':`mode ${scriptModes[arg]}`;
  if(name==='sleep')return `sleep ${wordValue(arg,ticks)}`;
  if(name==='goto')return `goto ${arg+1}`;
  if(name==='unicode')return 'unicode '+wordValue(arg,ticks).toString(16).toUpperCase().padStart(4,'0');
  if(heldCommands.includes(name))return `${name} ${arg} ${ticks}`;
  if(name)return `${name} ${arg} ${ticks*10}`;
  return code||arg?`${code} ${arg} ${ticks*10}`:`wait ${ticks*10}`;
}
function invalidScriptAddressRow(bytes,offset){
  let last=-1, needsNext=-1;
  for(let row=0;row<sequenceLength;++row){
    const index=offset(row), code=bytes[index];
    if(code===flowCodes['source-address']){
      const address=wordValue(bytes[index+1],bytes[index+2]);
      if(address<=last||(last<0&&address!==0))return row;
      last=address;
      needsNext=-1;
    }else if(needsProgramAddress(code,bytes[index+2])){
      if(last<0)return row;
      if(code===flowCodes['read-program-counter'])needsNext=row;
    }
  }
  return needsNext;
}
function invalidScriptRomRow(bytes,offset){
  let next=0, start=-1, needsData=false, gap=false;
  for(let row=0;row<sequenceLength;++row){
    const index=offset(row), code=bytes[index];
    if(code===flowCodes['rom-range']){
      const address=wordValue(bytes[index+1],bytes[index+2]);
      if(needsData||gap||address<next)return row;
      next=address;
      start=row;
      needsData=true;
    }else if(code===flowCodes['rom-bytes']){
      if(start<0||gap||next>=65536)return row;
      next+=2;
      needsData=false;
    }else if(!code&&!bytes[index+1]&&!bytes[index+2]){
      if(needsData)return row;
      gap=true;
    }else if(start>=0)return row;
  }
  return needsData?start:-1;
}
const integerToken=token=>/^(?:\d+|0x[\da-f]+)$/i.test(token||'')?Number(token):NaN;
function parseSequenceStep(line,index,validKey,mediaCount){
  const [cmd,a,b,c,...extra]=line.trim().split(/\s+/);
  const [first,second,third]=[a,b,c].map(integerToken);
  let step=parseFlow(cmd,a,b,c)??parseMath(cmd,a,b,c);
  if(extra.length===0){
    if(cmd==='repeat'&&third>=1&&b==='from')step=[sequenceOps[cmd],third-1,first];
    else if(cmd==='while-held'&&a==='from'&&!c)step=[sequenceOps[cmd],second-1,1];
    else if(cmd==='if-released'&&a==='goto'&&!c)step=[sequenceOps[cmd],second-1,1];
    else if(cmd==='mode'&&!b)step=[sequenceOps[cmd],scriptModes.indexOf(a),0];
    else if(cmd==='mode-jog'&&!a)step=[sequenceOps.mode,enterJogMode,0];
    else if(cmd==='goto'&&!b)step=[sequenceOps[cmd],first-1,0];
    else if(cmd==='unicode'&&!b&&/^[\da-f]{4}$/i.test(a||''))step=wordStep(cmd,parseInt(a,16));
    else if(cmd==='sleep'&&!b&&first>=1&&first<=65535)step=wordStep(cmd,first);
    else if(heldCommands.includes(cmd)&&!c)step=[sequenceOps[cmd],first,second];
    else if(['media','click'].includes(cmd)&&!c)step=[sequenceOps[cmd],first,second/10];
    else if(cmd==='wait'&&!b)step=[0,0,first/10];
    else if(!c&&integerToken(cmd)<=244&&!flowOpcode(integerToken(cmd)))step=[integerToken(cmd),first,second/10];
  }
  if(extra.length||!step||step.every(n=>!n)||!sequenceStepOK(...step,index,validKey,mediaCount))
    throw Error(`Check sequence row ${index+1}.`);
  return step;
}
function parseSequence(source,validKey,mediaCount){
  const rows=source.trim()?source.trim().split(/\r?\n/):[];
  if(rows.length>sequenceLength)throw Error(`Each sequence holds up to ${sequenceLength} steps.`);
  const result=new Uint8Array(sequenceLength*3);
  for(const [index,line] of rows.entries())
    result.set(parseSequenceStep(line,index,validKey,mediaCount),index*3);
  const badAddress=invalidScriptAddressRow(result,row=>row*3);
  if(badAddress>=0)throw Error(`Check script byte addresses at sequence row ${badAddress+1}.`);
  const badRom=invalidScriptRomRow(result,row=>row*3);
  if(badRom>=0)throw Error(`Check read-only script data at sequence row ${badRom+1}.`);
  return result;
}

const sayoEvents={
  PRESS_GK:'down',S_GK:'down',RELEASE_GK:'up',S_UGK:'up',
  PRESS_SK:'modifiers',S_SK:'modifiers',RELEASE_SK:'modifiers',S_USK:'modifiers',
  PRESS_MK:'buttons',S_MK:'buttons',RELEASE_MK:'buttons',S_UMK:'buttons',
  PRESS_MU:'consumer',S_MU:'consumer',RELEASE_MU:'consumer',S_UMU:'consumer',
  PRESS_GAK:'gamepad-down',RELEASE_GAK:'gamepad-up',GAK:'gamepad-down',DGAK:'gamepad-up'
};
const modifierNames={leftcontrol:1,controlleft:1,lctrl:1,leftshift:2,shiftleft:2,lshift:2,
  leftalt:4,altleft:4,lalt:4,leftgui:8,metaleft:8,lmeta:8,
  rightcontrol:16,controlright:16,rctrl:16,rightshift:32,shiftright:32,rshift:32,
  rightalt:64,altright:64,ralt:64,rightgui:128,metaright:128,rmeta:128};
const mouseMasks={leftbutton:1,rightbutton:2,middlebutton:4,backbutton:8,forwardbutton:16,
  hidmouse0:1,hidmouse1:2,hidmouse2:4,hidmouse3:8,hidmouse4:16};
const sayoMedia={1:14,2:15,3:23,4:24,5:25,6:26,7:27,8:3,9:28,10:1,11:2,12:4,13:7,14:6,15:5,
  16:29,17:30,18:31,19:32,20:8,21:9,22:10,23:33,24:11,25:16,26:12,27:13,28:17,29:18,30:19,
  togglecmera:23,togglecamera:23,beginscreencapture:24,opengamebar:25,screenshot:26,beginstreaming:27,
  bass:28,bassboost:28,bassup:29,bassdown:30,trebleup:31,trebledown:32,explorer:33,
  brightnessup:14,brightnessdown:15,wwwhome:16,wwwstop:17,wwwrefresh:18,wwwfavorites:19,
  mute:3,volumeup:1,volumeincrement:1,volumedown:2,volumedecrement:2,playpause:4,stop:7,
  previoustrack:6,nexttrack:5,mediaselect:8,mail:9,calculator:10,wwwsearch:11,wwwback:12,wwwforward:13};
const normalizeSymbol=name=>name.toLowerCase().replace(/^(?:hidkey|hidmedia)_/,'').replaceAll('_','');
function scriptUsage(token,codes){
  const key=normalizeSymbol(token);
  if(/^[a-z]$/.test(key))return key.charCodeAt(0)-93;
  if(/^[0-9]$/.test(key))return key==='0'?39:29+Number(key);
  if(/^pad\d$/.test(key))return key==='pad0'?98:88+Number(key.at(-1));
  const other={return:40,capslock:57,printscreen:70,scrolllock:71,pause:72,numlock:83,
    paddivide:84,padmultiply:85,padsubtract:86,padadd:87,padenter:88,paddecimal:99,contextmenu:101};
  if(other[key])return other[key];
  for(const [name,code] of codes)if(normalizeSymbol(name)===key)return code;
  return integerToken(key);
}
function maskFor(token,names){
  const bits=token.split('|').map(name=>names[normalizeSymbol(name)]??integerToken(name));
  return bits.every(bit=>Number.isInteger(bit)&&bit>0&&bit<=255)?bits.reduce((mask,bit)=>mask|bit,0):NaN;
}
const sayoRegisterMath=['AND','OR','XOR','SHL','SHR'];
const sayoWideMath=['ADD','SUB','AND','OR','XOR'];
const sayoTripleMath=['ADD','SUB','AND','OR','XOR','MUL','DIV','MOD'];
const sayoMathOps=new Set([
  ...sayoRegisterMath,...sayoRegisterMath.map(op=>op+'8'),
  ...sayoWideMath.flatMap(op=>[op+'16',op+'32']),...sayoTripleMath.map(op=>op+'_R'),
  'ADD_A','OR_A','OR8_A','MUL_A','IMUL_A','IMUL_R','NOT','XCH','CMP','CJNE','JC','JNC',
  'PUSH','POP','CALL','RET','MOVSX8B','MOVSX16B','MOV8SX','MOV16SX'
]);
const sayoControls={
  PRESS_SK_VAL:'modifier-down',RELEASE_SK_VAL:'modifier-up',
  PRESS_MK_VAL:'mouse-down',RELEASE_MK_VAL:'mouse-up',
  PRESS_MU_VAL:'media-down',RELEASE_MU_VAL:'media-up',
  PRESS_GAK_VAL:'gamepad-down',RELEASE_GAK_VAL:'gamepad-up',GAK_VAL:'gamepad-down',DGAK_VAL:'gamepad-up'
};
const sayoHidOps=new Set(['MO_XYZ','MO_XYZ_VAL','GA_XYZ','GA_XYZ_VAL','TB_XY','TB_XY_VAL',
  'DIAL_DATA','DIAL_DATA_VAL',...Object.keys(sayoControls)]);
const sayoAddressOps=new Set(['JFA','JFB','JFG','JFL','JFC','JFNC','JFZ','JFNZ','DJFNZ','CJFNE','MOV_PC2REG','NEW_THREAD']);
const sayoSourceAliases={MOD_MOMENTARY:'MODE_JOG',EXIT_IF_RELEASE:'EXIT_IF_RELEAS',
  S_GK:'PRESS_GK',S_UGK:'RELEASE_GK',S_SK:'PRESS_SK',S_USK:'RELEASE_SK',S_MK:'PRESS_MK',S_UMK:'RELEASE_MK',
  S_MU:'PRESS_MU',S_UMU:'RELEASE_MU',GAK:'PRESS_GAK',DGAK:'RELEASE_GAK',GAK_VAL:'PRESS_GAK_VAL',DGAK_VAL:'RELEASE_GAK_VAL'};
const sayoFlowOps=new Set(['WAIT_IF_RELEASE','WAIT_IF_PRESS','EXIT_IF_RELEAS','EXIT_IF_RELEASE','EXIT_IF_PRESS','EXIT_IF_ANYKEY',
  'RES','EXIT','MOV','MOV8','MOV16','MOV32','CLR','ADD8','SUB8','ADD8_A','SUB8_A','ADD','SUB','SUB_A','INC','DEC','DIV_A',
  'JZ','JNZ','DJNZ','SLEEP_VAL','PRESS_GK_VAL','RELEASE_GK_VAL','VALUE_RELOAD','MALLOC','FREE','JA','JB','JG','JL',
  'SLEEP_RAND','SLEEP_RAND_X256','SLEEP_RAND_U16','SLEEP_X256_VAL','SLEEP_RAND_VAL','SLEEP_RAND_X8_VAL',
  'JMP_TO_SCRIPT','UPDATE','WHILE_UPDATE','PRINT_REG','LED_CTRL','LED_COL','START','STOP',...sayoMathOps,...sayoHidOps,...sayoAddressOps]);
function sayoAddressFlow(op,args,requireCount,register){
  if(op==='MOV_PC2REG'){
    requireCount(1);
    return {row:['read-program-counter',register(args[0],true)]};
  }
  if(op==='JFC'||op==='JFNC'){
    requireCount(1);
    return {row:['jump-register',register(args[0]),op==='JFC'?'carry':'no-carry']};
  }
  if(op==='JFZ'||op==='JFNZ'||op==='DJFNZ'){
    requireCount(2);
    const value=register(args[0],op==='DJFNZ'), target=register(args[1]);
    const comparison=['compare-greater-unsigned',value,'ZERO'];
    const jump=['jump-register',target,op==='JFZ'?'not-compared':'compared'];
    return op==='DJFNZ'?{row:['dec',value],extra:[comparison,jump]}:{row:comparison,extra:[jump]};
  }
  requireCount(3);
  const comparison=op==='CJFNE'?'compare-unequal':
    op==='JFA'||op==='JFG'?'compare-greater-unsigned':'compare-less-unsigned';
  return {row:[comparison,register(args[0]),register(args[1])],
    extra:[['jump-register',register(args[2]),op==='CJFNE'?'different':'compared']]};
}
function sayoHid(op,args,requireCount,register,immediate,error){
  if(Object.hasOwn(sayoControls,op)){
    requireCount(1);
    return {row:['control-register',sayoControls[op],register(args[0])]};
  }
  if(op==='DIAL_DATA'||op==='DIAL_DATA_VAL'){
    requireCount(1);
    return {row:op==='DIAL_DATA'?['dial',immediate(args[0],3)]:['dial-register',register(args[0])]};
  }
  requireCount(2);
  const rawSigned=(token,bits)=>{
    const value=signedIntegerToken(token), range=2**bits;
    if(!(value>=-range/2&&value<range))throw error(`Use a signed ${bits}-bit value or its raw encoding.`);
    return value&(range-1);
  };
  if(op==='MO_XYZ'||op==='MO_XYZ_VAL'){
    const axis=immediate(args[0],2);
    return {row:op==='MO_XYZ'?['mouse-move',axis,signedByte(rawSigned(args[1],8))]:
      ['mouse-move-register',axis,register(args[1])]};
  }
  if(op==='GA_XYZ_VAL')return {row:['gamepad-axis-register',immediate(args[0],5),register(args[1])]};
  if(op==='GA_XYZ')return {row:['literal-low',immediate(args[1],65535)],extra:[['gamepad-axis-literal',immediate(args[0],5)]]};
  if(op==='TB_XY_VAL')return {row:['pointer-pixel-register',register(args[0]),register(args[1])]};
  const x=rawSigned(args[0],16),y=rawSigned(args[1],16);
  return {row:['literal-low',x],extra:y?[['literal-high',y],['pointer-pixels']]:[['pointer-pixels']]};
}
function loadSayoConstant(dest,value){
  const register=registerIndex(dest);
  if(register<16)return {row:['mov-low',dest,value&65535],extra:value>65535?[['mov-high',dest,value>>>16]]:[]};
  if(parameterRegister(register))value&=255;
  const extra=value>65535?[['literal-high',value>>>16]]:[];
  extra.push(['store-operand',dest]);
  return {row:['literal-low',value&65535],extra};
}
function sayoMath(op,args,requireCount,register,immediate,error){
  if(op==='ADD_A'||op==='OR_A'||op==='OR8_A'){
    requireCount(1);
    if(op==='OR8_A')return {row:['or-immediate','R6',immediate(args[0],255)]};
    return {row:[op==='ADD_A'?'add-reg':'or-register','R6',register(args[0])]};
  }
  if(op==='MUL_A'||op==='IMUL_A'||op==='RET'){
    requireCount(0);
    return {row:[op==='RET'?'ret':'mul-a']};
  }
  if(['JC','JNC','CALL'].includes(op)){
    requireCount(1);
    return {row:[op.toLowerCase(),0],label:args[0],target:1};
  }
  if(op==='CJNE'){
    requireCount(3);
    return {row:['compare-unequal',register(args[0]),register(args[1])],
      extra:[['jne',0]],label:args[2],labelRow:1,target:1};
  }
  if(['NOT','PUSH','POP'].includes(op)){
    requireCount(1);
    return {row:[op==='NOT'?'invert':op.toLowerCase(),register(args[0],op!=='PUSH')]};
  }
  requireCount(op.endsWith('_R')?3:2);
  if(op==='CMP')return {row:['compare',register(args[0]),register(args[1])]};
  const dest=register(args[0],true);
  if(op==='XCH')return {row:['swap',dest,register(args[1],true)]};
  if(op==='MOVSX8B'||op==='MOVSX16B')
    return {row:[op==='MOVSX8B'?'sign-extend8':'sign-extend16',dest,register(args[1])]};
  if(op==='MOV8SX'||op==='MOV16SX'){
    const bits=op==='MOV8SX'?8:16, limit=1<<bits, sign=limit/2;
    const token=args[1], value=token.startsWith('-')?-integerToken(token.slice(1)):integerToken(token);
    if(!(value>=-sign&&value<limit))throw error(`Use a signed or raw ${bits}-bit integer.`);
    const signed=((value&(limit-1))^sign)-sign;
    return loadSayoConstant(dest,signed>>>0);
  }
  if(op.endsWith('_R')){
    const name=(op==='IMUL_R'?'MUL':op.slice(0,-2)).toLowerCase();
    return {row:['load-operand',register(args[1])],extra:[[name+'-from',dest,register(args[2])]]};
  }
  if(sayoRegisterMath.includes(op))return {row:[op.toLowerCase()+'-register',dest,register(args[1])]};
  if(op.endsWith('8'))return {row:[op.slice(0,-1).toLowerCase()+'-immediate',dest,immediate(args[1],255)]};
  const value=immediate(args[1],op.endsWith('16')?65535:0xffffffff);
  const extra=value>65535?[['literal-high',value>>>16]]:[];
  extra.push([op.slice(0,-2).toLowerCase()+'-literal',dest]);
  return {row:['literal-low',value&65535],extra};
}
function sayoFlow(op,args,error){
  if(!sayoFlowOps.has(op))return null;
  const requireCount=count=>{if(args.length!==count)throw error(`${op} needs ${count} operand${count===1?'':'s'}.`);};
  const register=(token,writable=false)=>{
    const id=registerIndex(token);
    if(!Number.isInteger(id)||(writable&&!writableRegister(id)))throw error(writable?'Choose a writable register.':'Unknown register.');
    return registerName(id);
  };
  const immediate=(token,max)=>{
    const number=integerToken(token);
    if(!Number.isInteger(number)||number<0||number>max)throw error(`Use an integer from 0 to ${max}.`);
    return number;
  };
  if(sayoMathOps.has(op))return sayoMath(op,args,requireCount,register,immediate,error);
  if(sayoHidOps.has(op))return sayoHid(op,args,requireCount,register,immediate,error);
  if(op==='NEW_THREAD'){
    requireCount(3);
    const number=immediate(args[0],threadIds-1);
    return {row:['load-operand',register(args[2])],extra:[['start-thread',number,register(args[1])]]};
  }
  if(sayoAddressOps.has(op))return sayoAddressFlow(op,args,requireCount,register);
  if(op==='START'||op==='STOP'){
    requireCount(1);
    return {row:[op==='START'?'start-key-script':'stop-key-script',immediate(args[0],2)]};
  }
  if(op==='PRINT_REG'){
    requireCount(1);
    return {row:['print-reg',register(args[0])]};
  }
  if(op==='LED_CTRL'){
    requireCount(1);
    return loadSayoConstant('SELECTED_LED',immediate(args[0],255));
  }
  if(op==='LED_COL'){
    requireCount(3);
    const [red,green,blue]=args.map(token=>immediate(token,255));
    return loadSayoConstant('SELECTED_LED_COL',(red<<16)|(green<<8)|blue);
  }
  if(op==='VALUE_RELOAD'){
    requireCount(1);
    const dest=register(args[0],true);
    if(!parameterRegister(registerIndex(dest)))throw error('VALUE_RELOAD requires a key parameter V0–V3.');
    return {row:['reload-parameter',dest]};
  }
  if(op==='MALLOC'||op==='FREE'){
    requireCount(1);
    return {row:[op==='MALLOC'?'allocate-memory':'free-memory',register(args[0],true)]};
  }
  if(['JA','JB','JG','JL'].includes(op)){
    requireCount(3);
    const comparison=op==='JA'||op==='JG'?'compare-greater':'compare-less';
    return {row:[comparison,register(args[0]),register(args[1])],
      extra:[['jump-compared',0]],label:args[2],labelRow:1,target:1};
  }
  if(['SLEEP_RAND','SLEEP_RAND_X256','SLEEP_RAND_U16'].includes(op)){
    requireCount(1);
    const limit=immediate(args[0],op==='SLEEP_RAND_U16'?65535:255);
    return {row:['sleep-random',op==='SLEEP_RAND_X256'?limit*256:limit]};
  }
  if(op==='SLEEP_X256_VAL'){
    requireCount(1);
    return {row:['sleep-scaled-register',register(args[0])]};
  }
  if(op==='SLEEP_RAND_VAL'||op==='SLEEP_RAND_X8_VAL'){
    requireCount(1);
    return {row:['sleep-random-register',register(args[0]),op==='SLEEP_RAND_X8_VAL'?8:1]};
  }
  if(['JZ','JNZ','DJNZ'].includes(op)){
    requireCount(2);
    return {row:[op.toLowerCase(),register(args[0],op==='DJNZ'),0],label:args[1],target:2};
  }
  if(['MOV8','MOV16','MOV32','CLR'].includes(op)){
    requireCount(op==='CLR'?1:2);
    const dest=register(args[0],true);
    const value=op==='CLR'?0:immediate(args[1],op==='MOV8'?255:op==='MOV16'?65535:0xffffffff);
    return loadSayoConstant(dest,value);
  }
  if(['MOV','ADD','SUB','SUB_A'].includes(op)){
    requireCount(op==='SUB_A'?1:2);
    const dest=op==='SUB_A'?'R6':register(args[0],true);
    return {row:[op==='MOV'?'move':op==='ADD'?'add-reg':'sub-reg',dest,register(args[op==='SUB_A'?0:1])]};
  }
  if(['ADD8','SUB8','ADD8_A','SUB8_A'].includes(op)){
    const accumulator=op.endsWith('_A');
    requireCount(accumulator?1:2);
    return {row:[op.startsWith('ADD')?'add8':'sub8',accumulator?'R6':register(args[0],true),immediate(args[accumulator?0:1],255)]};
  }
  const registerOp={INC:'inc',DEC:'dec',SLEEP_VAL:'sleep-reg',PRESS_GK_VAL:'down-reg',RELEASE_GK_VAL:'up-reg'}[op];
  if(registerOp){
    requireCount(1);
    return {row:[registerOp,register(args[0],op==='INC'||op==='DEC')]};
  }
  requireCount(0);
  const byState={WAIT_IF_PRESS:['wait-key','up'],WAIT_IF_RELEASE:['wait-key','down'],
    EXIT_IF_RELEAS:['exit-if','up'],EXIT_IF_RELEASE:['exit-if','up'],EXIT_IF_PRESS:['exit-if','down'],
    EXIT_IF_ANYKEY:['exit-if','any'],RES:['jump-to',1],EXIT:['exit'],DIV_A:['div-a'],
    UPDATE:['update'],WHILE_UPDATE:['wait-update']};
  return {row:byState[op]};
}
function translateSayo(source,codes,mediaCount,resolveScript,continuation=false){
  if(source.length>65536)throw Error('Choose a Sayo script source file below 64 KB.');
  const lines=source.split(/\r?\n/).map(input=>input.split(/[#;]/,1)[0].trim().replace(/\s*\|\s*/g,'|'));
  const preservedRom=readSayoRomDirectives(lines);
  const assembleRom=preservedRom===null&&lines.some(usesSayoRom);
  const operation=line=>line.split(/\s+/,1)[0].toUpperCase();
  const pcLabel=/^\.pc_([\da-f]{4}):$/i;
  const addressed=lines.some(line=>sayoAddressOps.has(operation(line)));
  const annotated=addressed&&lines.some(line=>pcLabel.test(line));
  if(annotated&&assembleRom)throw Error('Keep the original .ROM data when the source uses byte-address annotations.');
  const scriptedFlow=continuation||lines.some(line=>sayoFlowOps.has(operation(line)));
  const labelKey=label=>label.replace(/^\./,'').toLowerCase();
  const rows=[['mode','toggle']], labels=new Map(), jumps=[], romInstructions=[];
  const pressed=new Set(),controller=new Set();
  let modifiers=0,buttons=0,consumer=0,atLabel=false,ended=false,started=false;
  let offset=0,lastAddress=-1,pendingAddress=null;
  const markAddress=(address,error)=>{
    if(address>65535||address<=lastAddress||(lastAddress<0&&address!==0))
      throw error('Script byte addresses must start at zero and increase.');
    rows.push(['source-address',address]);
    lastAddress=address;
    atLabel=true;
  };
  const heldState=()=>[modifiers,buttons,consumer,...Array.from(pressed).sort((a,b)=>a-b),'pad',...Array.from(controller).sort((a,b)=>a-b)].join(',');
  for(const [index,line] of lines.entries()){
    if(!line)continue;
    const [command,...args]=line.split(/\s+/);
    const op=command.toUpperCase(), value=args[0];
    const error=message=>Error(`Sayo line ${index+1}: ${message}`);
    if(ended)throw error('Move this instruction before END.');
    const address=annotated?pcLabel.exec(line):null;
    if(address){
      if(pendingAddress!==null)throw error('Place a script instruction after the previous byte address.');
      pendingAddress=parseInt(address[1],16);
      continue;
    }
    const label=op==='LABEL'?value:args.length===0?command.replace(/:$/,''):'';
    if((op==='LABEL'&&args.length===1)||(!args.length&&/^[.A-Z0-9_]+:$/i.test(command))||
        (!args.length&&/^\.[A-Z0-9_]+$/i.test(command))){
      if(!/^\.?[A-Z0-9_]+$/i.test(label)||labels.has(labelKey(label)))throw error('Choose a unique label name.');
      labels.set(labelKey(label),{row:rows.length,byte:offset,state:heldState()});atLabel=true;continue;
    }
    const jog=op==='MODE_JOG',momentary=op==='MOD_MOMENTARY';
    const atEntry=!started&&!labels.size;
    const entryMode=momentary||jog&&atEntry&&!continuation;
    if(momentary&&(rows.length!==1||labels.size))throw error('Place the momentary trigger mode before any labels or output.');
    if((jog||momentary)&&args.length)throw error(`${op} takes no operands.`);
    if(addressed||assembleRom){
      if(annotated){
        if(pendingAddress===null&&!entryMode)throw error('The instruction is missing its original byte address.');
        if(pendingAddress!==null)markAddress(pendingAddress,error);
        pendingAddress=null;
      }else{
        const name=sayoSourceAliases[op]||op;
        const spec=sayoInstructions.get(name);
        if(!spec)throw error(`Unsupported instruction ${op}.`);
        if(addressed)markAddress(offset,error);
        if(assembleRom)romInstructions.push({name,args,error});
        offset+=spec.width+1;
      }
    }
    started=true;
    if((jog||momentary||op==='NOP'||op==='END')&&args.length===0){
      if(op==='END'){
        if(scriptedFlow){rows.push(['exit']);atLabel=false;}
        if(addressed||assembleRom||!scriptedFlow)ended=true;
      }
      if(entryMode)rows[0][1]=jog?'once':'momentary';
      else if(jog){rows.push(['mode-jog']);atLabel=false;}
      continue;
    }
    if(op==='JMP_TO_SCRIPT'){
      const destination=integerToken(value);
      if(args.length!==1||!(destination>=0&&destination<=255))throw error('JMP_TO_SCRIPT needs a script ID from 0 to 255.');
      if(!resolveScript&&destination>=sequenceSlotCount)
        throw error('Open a SAYOBAK to resolve this script ID, or use a FriendsPad slot index from 0 to 3.');
      rows.push(['jump-sequence',1+(resolveScript?resolveScript(destination):destination)]);
      atLabel=false;
      continue;
    }
    const flow=sayoFlow(op,args,error);
    if(flow){
      if(flow.label)jumps.push({row:rows.length+(flow.labelRow??0),label:flow.label,target:flow.target,error});
      rows.push(flow.row,...(flow.extra??[]));
      atLabel=false;continue;
    }
    if(op==='JMP'&&args.length===1){
      jumps.push({row:rows.length,label:value,target:1,state:heldState(),error});
      rows.push([scriptedFlow?'jump-to':'goto',value]);atLabel=false;continue;
    }
    if(['SLEEP','SLEEP_U16','SLEEP_X256'].includes(op)&&args.length===1){
      const duration=integerToken(value)*(op==='SLEEP_X256'?256:1);
      if(!Number.isInteger(duration)||duration<0||duration>65535)throw error('Use a delay from 0 to 65,535 ms.');
      if(!duration)continue;
      const last=rows.at(-1);
      if(!atLabel&&(heldCommands.includes(last[0])||flowOutput.includes(last[0]))&&last[2]+duration<=255)last[2]+=duration;
      else if(!atLabel&&last[0]==='sleep'&&last[1]+duration<=65535)last[1]+=duration;
      else rows.push(['sleep',duration]);
      atLabel=false;continue;
    }
    let event=Object.hasOwn(sayoEvents,op)?sayoEvents[op]:null;
    const release=op.startsWith('RELEASE_')||op.startsWith('S_U');
    if(!event||args.length!==1)throw error(`Unsupported instruction ${op}.`);
    let next;
    if(event==='down'||event==='up'){
      next=scriptUsage(value,codes);
      if(!keyboardUsage(next))throw error('Use a supported keyboard usage or a modifier instruction.');
      if(!scriptedFlow){
        if(event==='down')pressed.add(next);else pressed.delete(next);
        if(pressed.size>6)throw error('The keypad can hold up to six regular keys at once.');
      }
    }else if(event==='modifiers'||event==='buttons'){
      const mask=maskFor(value,event==='modifiers'?modifierNames:mouseMasks);
      if(!Number.isInteger(mask)||(event==='buttons'&&mask>31))throw error('Unknown modifier or mouse button.');
      if(scriptedFlow){event=(event==='modifiers'?'mod':'mouse')+(release?'-up':'-down');next=mask;}
      else if(event==='modifiers')next=modifiers=release?(modifiers&~mask):(modifiers|mask);
      else next=buttons=release?(buttons&~mask):(buttons|mask);
    }else if(event==='gamepad-down'||event==='gamepad-up'){
      next=integerToken(value)+1;
      if(!Number.isInteger(next)||next<1||next>128)throw error('Use a Sayo controller button ID from 0 to 127.');
      if(!scriptedFlow){if(event==='gamepad-down')controller.add(next);else controller.delete(next);}
    }else{
      next=sayoMedia[normalizeSymbol(value)]??sayoMedia[integerToken(value)];
      if(!Number.isInteger(next)||next>=mediaCount)throw error('Unknown or unsupported consumer control.');
      if(scriptedFlow)event=release?'media-up':'media-down';
      else {
        if(!release&&consumer&&consumer!==next)throw error('Send one consumer control at a time.');
        next=consumer=release&&consumer===next?0:release?consumer:next;
      }
    }
    atLabel=false;rows.push([event,next,0]);
  }
  if(annotated&&(pendingAddress!==null||!ended))throw Error('The addressed Sayo script needs a final byte address followed by END.');
  if(addressed&&!annotated&&!ended){
    markAddress(offset,message=>Error(message));
    rows.push(['exit']);
  }
  for(const jump of jumps){
    const target=labels.get(labelKey(jump.label));
    const cmd=rows[jump.row][0];
    if(!target||(target.row===jump.row&&!['djnz','call'].includes(cmd)))throw jump.error('Choose a label at another instruction.');
    if(cmd==='call'&&target.row>=rows.length)throw jump.error('Choose a label before a subroutine instruction.');
    if(!scriptedFlow&&target.state!==jump.state)throw jump.error('The same controls must be held at the jump and its label.');
    rows[jump.row][jump.target]=target.row+1;
  }
  if(rows.length===1)throw Error('Enter a Sayo script with at least one output instruction.');
  const rom=assembleRom?assembleSayoRom(romInstructions,labels,codes):preservedRom;
  if(rom){
    let next=-1;
    for(const [address,value] of rom){
      if(address!==next)rows.push(['rom-range',address]);
      rows.push(['rom-bytes',sayoHex(value&255),sayoHex(value>>8)]);
      next=address+2;
    }
  }
  if(rows.length>sequenceLength)throw Error(`This script takes ${rows.length} steps. A sequence can hold ${sequenceLength}.`);
  return rows.map(row=>row.join(' ')).join('\n');
}
