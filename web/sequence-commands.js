const endOfSequence=Symbol('end of sequence');
const branchesWithFirstOperand=new Set([
  sequenceOps.repeat,sequenceOps['while-held'],sequenceOps['if-released'],sequenceOps.goto,
  flowCodes['jump-to'],flowCodes['jump-compared'],...mathBranches.map(name=>mathCodes[name])
]);
const branchesWithSecondOperand=new Set(['jz','jnz','djnz'].map(name=>flowCodes[name]));
function branchOperand(code){
  if(branchesWithFirstOperand.has(code))return 1;
  if(branchesWithSecondOperand.has(code))return 2;
  return 0;
}
function sequenceCommandRows(source,validKey,mediaCount){
  const bytes=parseSequence(source,validKey,mediaCount);
  const rows=[];
  for(let index=0;index<bytes.length;index+=3){
    const step=Array.from(bytes.subarray(index,index+3));
    if(!step.some(Boolean))break;
    rows.push({id:Symbol(),step});
  }
  return rows.map(row=>linkSequenceCommand(row,rows));
}
function linkSequenceCommand(row,rows){
  const operand=branchOperand(row.step[0]);
  return operand?{...row,target:rows[row.step[operand]]?.id??endOfSequence}:row;
}
function sequenceCommandLines(rows){
  const indices=new Map(rows.map((row,index)=>[row.id,index]));
  return rows.map((row,index)=>{
    const step=row.step.slice();
    const operand=branchOperand(step[0]);
    if(operand){
      const resolved=row.target===endOfSequence?rows.length:indices.get(row.target);
      if(resolved===undefined)throw Error(`Row ${index+1} jumps to a command outside this selection or draft.`);
      step[operand]=resolved;
    }
    return sequenceTextLine(...step);
  });
}
function applySequenceCommandChanges(rows,validKey,mediaCount){
  const source=sequenceCommandLines(rows).join('\n');
  parseSequence(source,validKey,mediaCount);
  return source;
}
function createSequenceCommands(rows,index,remove,lines,validKey,mediaCount){
  const added=lines.map((line,offset)=>({
    id:offset===0&&remove?rows[index].id:Symbol(),
    step:parseSequenceStep(line,index+offset,validKey,mediaCount)
  }));
  const draft=[...rows.slice(0,index),...added,...rows.slice(index+remove)];
  return {
    draft:draft.map((row,position)=>position>=index&&position<index+added.length?linkSequenceCommand(row,draft):row),
    selected:added.map(row=>row.id)
  };
}
function copySequenceCommands(copied){
  const ids=new Map(copied.map(row=>[row.id,Symbol()]));
  return copied.map(row=>({...row,id:ids.get(row.id),target:ids.get(row.target)??row.target}));
}
function moveSequenceCommands(rows,selected,direction){
  const draft=rows.slice();
  for(let index=direction<0?1:draft.length-2;index>=0&&index<draft.length;index-=direction){
    const neighbor=index+direction;
    if(selected.has(draft[index].id)&&!selected.has(draft[neighbor].id))
      [draft[index],draft[neighbor]]=[draft[neighbor],draft[index]];
  }
  return draft;
}

// One native command per choice, plus shortcuts that produce common command pairs.
const commandGroups=[
  ['Key and timing',[
    ['tap','Key tap'],['press-release','Press and release'],['down','Key down'],['up','Key up'],
    ['modifiers','Set keyboard modifiers'],['sleep','Delay with inputs held'],['wait','Delay with inputs released'],
    ['sleep-reg','Delay from register'],['sleep-random','Random delay'],['sleep-scaled-register','Scaled delay'],
    ['sleep-random-register','Random delay from register'],['unicode','Windows Unicode character'],['gbk','Windows GBK character']
  ]],
  ['Mouse, media and controller',[
    ['click','Mouse click'],['buttons','Set mouse buttons'],['mouse-move','Move mouse'],['mouse-move-register','Move mouse from register'],
    ['pointer-literal','Set HID pointer from literal'],['pointer-register','Set HID pointer from registers'],
    ['pointer-pixels','Set pixel pointer from literal'],['pointer-pixel-register','Set pixel pointer from registers'],
    ['media','Media tap'],['consumer','Set media control'],['gamepad-tap','Gamepad tap'],
    ['gamepad-down','Gamepad button down'],['gamepad-up','Gamepad button up'],
    ['gamepad-axis-literal','Set gamepad axis from literal'],['gamepad-axis-register','Set gamepad axis from register'],
    ['dial','Windows Dial'],['dial-register','Windows Dial from register'],['control-register','Set USB control from register'],
    ...flowOutput.map(cmd=>[cmd,cmd])
  ]],
  ['Flow and USB reports',[
    ['mode','Trigger mode'],['mode-jog','Enter jog mode'],['repeat','Repeat from row'],['while-held','Repeat while held'],
    ['if-released','Jump if released'],['goto','Go to row'],['jump-to','Jump to row'],
    ['jump-compared','Jump after comparison'],['wait-key','Wait for key'],['exit-if','Exit condition'],
    ['exit','End sequence'],['jump-sequence','Go to sequence slot'],['jump-register','Jump to address in register'],
    ['start-key-script','Start a key’s sequence'],['stop-key-script','Stop a key’s sequences'],
    ['start-thread-with','Start parallel script'],['start-thread','Start thread with loaded parameters'],
    ...['jz','jnz','djnz',...mathBranches,'ret',...reportSyncModes].map(cmd=>[cmd,cmd])
  ]],
  ['Registers and math',[
    ...['mov-low','mov-high','move','add8','sub8','add-reg','sub-reg','inc','dec','down-reg','up-reg',
      'compare-greater','compare-greater-unsigned','compare-less','compare-less-unsigned','div-a','store-operand',
      'reload-parameter','print-reg','print-signed',...Object.keys(mathCodes).filter(cmd=>!mathBranches.includes(cmd)&&cmd!=='ret')]
      .map(cmd=>[cmd,cmd])
  ]],
  ['Script memory and byte addresses',[
    ...['allocate-memory','free-memory','source-address','read-program-counter','rom-range','rom-bytes'].map(cmd=>[cmd,cmd]),
    ['rom-pair','ROM range and two bytes']
  ]]
];
const commandFields={
  tap:['tapKey','modMask','tapMs'], 'press-release':['key','holdMs','ms'], down:['key','ms'], up:['key','ms'],
  modifiers:['modMask','ms'], sleep:['sleepMs'], wait:['tapMs'], unicode:['unicode'], gbk:['gbkCode'],
  'sleep-random':['word'], 'sleep-random-register':['register','randomScale'],
  click:['mouseButton','tapMs'], buttons:['mouseMask','ms'], 'mouse-move':['mouseAxis','signedByte'],
  'mouse-move-register':['mouseAxis','register'], 'pointer-register':['register','register2'],
  'pointer-pixel-register':['register','register2'],
  media:['media','tapMs'], consumer:['mediaOrRelease','ms'],
  'gamepad-tap':['gamepadButton','holdMs','ms'], 'gamepad-down':['gamepadButton','ms'], 'gamepad-up':['gamepadButton','ms'],
  'gamepad-axis-literal':['gamepadAxis'], 'gamepad-axis-register':['gamepadAxis','register'],
  dial:['dial'], 'control-register':['control','register'],
  'mod-down':['modMask','ms'], 'mod-up':['modMask','ms'],
  'mouse-down':['mouseMask','ms'], 'mouse-up':['mouseMask','ms'],
  'media-down':['media','ms'], 'media-up':['media','ms'],
  mode:['mode'], 'mode-jog':[], repeat:['count','row'], 'while-held':['row'], 'if-released':['row'],
  goto:['row'], 'jump-to':['row'], 'jump-compared':['row'], 'jump-sequence':['slot'], 'jump-register':['register','jumpWhen'],
  'start-thread':['thread','addressRegister'], 'start-thread-with':['thread','addressRegister','parameterRegister'],
  'start-key-script':['scriptKey'], 'stop-key-script':['scriptKey'],
  'wait-key':['keyState'], 'exit-if':['exitWhen'], jz:['register','row'], jnz:['register','row'], djnz:['writeRegister','row'],
  'mov-low':['local','word'], 'mov-high':['local','word'], 'literal-low':['word'], 'literal-high':['word'],
  add8:['writeRegister','byte'], sub8:['writeRegister','byte'],
  'compare-greater-unsigned':['register','register2'], 'compare-less-unsigned':['register','register2'],
  'reload-parameter':['parameter'], 'print-signed':['register'],
  'source-address':['word'], 'rom-range':['evenAddress'], 'rom-bytes':['byte','byte2'], 'rom-pair':['evenAddress','byte','byte2']
};
function sequenceCommandFields(command){
  if(commandFields[command])return commandFields[command];
  if(mathBranches.includes(command))return ['row'];
  const code=flowCodes[command]??mathCodes[command];
  if(code>=170&&code<180)return ['writeRegister','byte'];
  const fields=registerOperandFields(code),writes=registerWriteFields(code);
  return [...((fields&1)?[writes&1?'writeRegister':'register']:[]),
    ...((fields&2)?[writes&2?'writeRegister2':'register2']:[])];
}
function readSequenceCommand(line){
  const [command,...values]=line.split(' ');
  if(Number.isInteger(integerToken(command)))return ['tap',[command,...values]];
  if(command==='repeat')return [command,[values[0],values[2]]];
  if(command==='while-held'||command==='if-released')return [command,[values[1]]];
  return [command,values];
}
function writeSequenceCommand(command,values){
  const [a,b,c]=values;
  switch(command){
    case 'tap':return [values.join(' ')];
    case 'press-release':return [`down ${a} ${b}`,`up ${a} ${c}`];
    case 'gamepad-tap':return [`gamepad-down ${a} ${b}`,`gamepad-up ${a} ${c}`];
    case 'rom-pair':return [`rom-range ${a}`,`rom-bytes ${b} ${c}`];
    case 'start-thread-with':return [`load-operand ${c}`,`start-thread ${a} ${b}`];
    case 'repeat':return [`repeat ${a} from ${b}`];
    case 'while-held':return [`while-held from ${a}`];
    case 'if-released':return [`if-released goto ${a}`];
    default:return [[command,...values].join(' ')];
  }
}
