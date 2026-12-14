const validSequenceKey=key=>bindings.has(key);
const commandOptions=items=>items.map((label,index)=>[index,label]);
const tokenOptions=items=>items.map(token=>[token,token]);
const allRegisters=Array.from({length:registerOperandLimit},(_,id)=>id);
const namedRegisters=ids=>tokenOptions(ids.map(registerName));
const readableRegisters=namedRegisters(allRegisters);
const writableRegisters=namedRegisters(allRegisters.filter(writableRegister));
const sequenceFieldOptions={
  tapKey:['Key',[[0,'Modifiers only'],...bindings]],
  key:['Key',Array.from({length:0xdd-3},(_,index)=>{
    const code=index+4;
    return [code,bindings.get(code)||'USB usage '+code];
  })],
  mouseButton:['Mouse button',[[1,'Left'],[2,'Right'],[3,'Middle'],[4,'Back'],[5,'Forward']]],
  mouseAxis:['Mouse axis',commandOptions(['X','Y','Wheel'])],
  media:['Media control',commandOptions(mediaNames).slice(1)],
  mediaOrRelease:['Media control',commandOptions(mediaNames)],
  gamepadAxis:['Gamepad axis',commandOptions(['X','Y','Z','Rx','Ry','Rz'])],
  dial:['Dial action',commandOptions(['Release','Press','Clockwise','Counterclockwise'])],
  control:['Output',tokenOptions(scriptControls)],
  mode:['Trigger mode',tokenOptions(scriptModes.slice(1))],
  keyState:['Key state',tokenOptions(flowConditions.slice(0,2))],
  scriptKey:['Target keys',commandOptions(['Both keys','Left key','Right key'])],
  exitWhen:['Exit when',tokenOptions(flowConditions)],
  jumpWhen:['Jump when',tokenOptions(registerJumpConditions)],
  randomScale:['Delay multiplier',[[1,'×1'],[8,'×8']]],
  slot:['Sequence slot',Array.from({length:sequenceSlotCount},(_,index)=>[index+1,'Sequence '+(index+1)])],
  register:['Register',readableRegisters], register2:['Source register',readableRegisters],
  addressRegister:['Address register',readableRegisters], parameterRegister:['Packed argument register',readableRegisters],
  writeRegister:['Destination register',writableRegisters], writeRegister2:['Second register',writableRegisters],
  local:['Register',namedRegisters(allRegisters.slice(0,16))],
  parameter:['Parameter',namedRegisters(allRegisters.slice(parameterFirst,globalSize))]
};
const sequenceFieldNumbers={
  tapMs:['Duration (ms)',10,2550,40,10], sleepMs:['Duration (ms)',1,65535,100],
  ms:['Delay after (ms)',0,255,0], holdMs:['Hold (ms)',1,255,40],
  modMask:['Modifier mask',0,255,0], mouseMask:['Mouse button mask',0,31,1],
  signedByte:['Distance',-128,127,1], byte:['Value',0,255,0], byte2:['Second byte',0,255,0],
  word:['Value',0,65535,0], evenAddress:['Even byte address',0,65534,0,2],
  thread:['Child ID',0,threadIds-1,0],
  gamepadButton:['Button',1,128,1], count:['Repeat count',1,255,2],
  row:['Target row',1,sequenceLength+1,1]
};
const sequenceRowsControl=$('sequenceRows'), commandTypeControl=$('sequenceCommandType');
for(const [title,commands] of commandGroups){
  const group=document.createElement('optgroup');
  group.label=title;
  for(const [value,label] of commands)group.append(new Option(label,value));
  commandTypeControl.append(group);
}
let guidedRows=[],guidedSource=null,guidedSlot=null,guidedError='',copiedCommands=[];
const pickedRows=()=>Array.from(sequenceRowsControl.selectedOptions,option=>Number(option.value));
const pickedIds=()=>new Set(pickedRows().map(index=>guidedRows[index].id));
const sequenceCommandInputLocked=()=>Boolean(recording||scriptTestPreparing||sequenceTestActive());

function commandOperandFields(values=[]){
  const controls=sequenceCommandFields(commandTypeControl.value).map((name,index)=>{
    let field,title;
    if(sequenceFieldOptions[name]){
      const [label,options]=sequenceFieldOptions[name];
      title=label;
      field=document.createElement('select');
      for(const [value,text] of options)field.add(new Option(name==='slot'?sequenceLabel(value-1,'Sequence '):text,String(value)));
      if(name==='tapKey')field.value='4';
    }else{
      field=document.createElement('input');
      if(name==='unicode'||name==='gbkCode'){
        title=name==='unicode'?'Unicode hex':'GBK code hex';
        field.value=name==='unicode'?'00E9':'D6D0';
        field.pattern='[0-9a-fA-F]{4}';
        field.maxLength=4;
      }else{
        const [label,min,max,initial,step=1]=sequenceFieldNumbers[name];
        title=label;
        field.type='number';
        field.min=min;field.max=max;field.step=step;field.value=initial;
      }
      field.required=true;
    }
    if(values[index]!==undefined)field.value=String(
      field.type==='number'&&values[index].startsWith('0x')?Number(values[index]):values[index]);
    const label=document.createElement('label');
    label.append(title,field);
    return label;
  });
  $('sequenceOperands').replaceChildren(...controls);
}
function drawSequenceCommandActions(){
  const selected=pickedRows(), last=selected.at(-1), first=selected[0];
  const locked=Boolean(guidedError||sequenceCommandInputLocked());
  const full=guidedRows.length>=sequenceLength;
  sequenceRowsControl.disabled=locked||guidedRows.length===0;
  commandTypeControl.disabled=locked;
  for(const field of $('sequenceOperands').querySelectorAll('input,select'))field.disabled=locked;
  $('sequenceMoveUp').disabled=locked||first===undefined||first===0;
  $('sequenceMoveDown').disabled=locked||last===undefined||last===guidedRows.length-1;
  $('sequenceCopy').disabled=locked||selected.length===0;
  $('sequencePaste').disabled=locked||full;
  $('sequenceDelete').disabled=locked||selected.length===0;
  $('sequenceInsertBefore').disabled=locked||full||selected.length===0;
  $('sequenceInsert').disabled=locked||full;
  $('sequenceInsert').textContent=selected.length?'Insert after':'Append command';
  $('sequenceUpdate').disabled=locked||selected.length!==1;
}
function showSelectedCommand(){
  const selected=pickedRows();
  if(selected.length===1){
    const [name,values]=readSequenceCommand(sequenceCommandLines(guidedRows)[selected[0]]);
    commandTypeControl.value=name;
    commandOperandFields(values);
  }
  drawSequenceCommandActions();
}
function renderCommandRows(selected=new Set()){
  const formerScroll=sequenceRowsControl.scrollTop;
  const lines=sequenceCommandLines(guidedRows);
  sequenceRowsControl.replaceChildren(...lines.map((line,index)=>
    new Option(`${index+1}. ${line}`,String(index),false,selected.has(guidedRows[index].id))));
  sequenceRowsControl.scrollTop=formerScroll;
  showSelectedCommand();
}
function setSequenceSource(source){
  $('sequenceText').value=source;
  refreshSequenceCommandEditor();
}
function refreshSequenceCommandEditor(){
  if(!$('sequenceCommands').open)return;
  const source=$('sequenceText').value;
  const slot=$('sequenceSlot').value;
  if(guidedSource!==source||guidedSlot!==slot){
    guidedSource=source;
    guidedSlot=slot;
    try{
      guidedRows=sequenceCommandRows(source,validSequenceKey,mediaNames.length);
      guidedError='';
    }catch(error){
      guidedRows=[];
      guidedError=error.message;
    }
    $('sequenceCommandStatus').textContent=guidedError;
    renderCommandRows();
  }else drawSequenceCommandActions();
}
function commitCommandRows(draft,selected,message){
  const source=applySequenceCommandChanges(draft,validSequenceKey,mediaNames.length);
  guidedRows=draft;
  guidedSource=source;
  $('sequenceText').value=source;
  renderCommandRows(new Set(selected));
  $('sequenceCommandStatus').textContent=message;
  if(!sequenceRowsControl.disabled){
    sequenceRowsControl.focus({preventScroll:true});
    sequenceRowsControl.selectedOptions[0]?.scrollIntoView({block:'nearest'});
  }else commandTypeControl.focus({preventScroll:true});
}
function withCommandDraft(action){
  refreshSequenceCommandEditor();
  if(guidedError||sequenceCommandInputLocked())return;
  try{action();}
  catch(error){$('sequenceCommandStatus').textContent=error.message;}
}
function editSequenceCommand(place){
  withCommandDraft(()=>{
    const selected=pickedRows();
    const replacing=place==='update';
    if(replacing&&selected.length!==1)return;
    const index=place==='after'?(selected.at(-1)??guidedRows.length-1)+1:selected[0];
    if(index===undefined)return;
    const fields=Array.from($('sequenceOperands').querySelectorAll('input,select'));
    const invalid=fields.find(field=>!field.checkValidity());
    if(invalid){invalid.reportValidity();return;}
    const lines=writeSequenceCommand(commandTypeControl.value,fields.map(field=>field.value));
    const edit=createSequenceCommands(guidedRows,index,replacing?1:0,lines,validSequenceKey,mediaNames.length);
    commitCommandRows(edit.draft,edit.selected,replacing?'Command updated.':lines.length===1?'Command inserted.':'Commands inserted.');
  });
}
function insertCopiedCommands(rows){
  const index=(pickedRows().at(-1)??guidedRows.length-1)+1;
  const added=copySequenceCommands(rows);
  commitCommandRows([...guidedRows.slice(0,index),...added,...guidedRows.slice(index)],added.map(row=>row.id),'Commands pasted.');
}
function pasteCommandText(source){
  const rows=sequenceCommandRows(source,validSequenceKey,mediaNames.length);
  if(!rows.length)throw Error('Paste at least one command.');
  if(rows.some(row=>branchOperand(row.step[0])&&row.step[branchOperand(row.step[0])]>rows.length))
    throw Error('A pasted jump refers to a row outside the pasted block.');
  insertCopiedCommands(rows);
}
$('sequenceCommands').addEventListener('toggle',refreshSequenceCommandEditor);
$('sequenceText').addEventListener('input',refreshSequenceCommandEditor);
sequenceRowsControl.addEventListener('change',showSelectedCommand);
commandTypeControl.addEventListener('change',()=>commandOperandFields());
$('sequenceInsertBefore').onclick=()=>editSequenceCommand('before');
$('sequenceInsert').onclick=()=>editSequenceCommand('after');
$('sequenceUpdate').onclick=()=>editSequenceCommand('update');
for(const [id,direction] of [['sequenceMoveUp',-1],['sequenceMoveDown',1]]){
  $(id).onclick=()=>withCommandDraft(()=>{
    const selected=pickedIds();
    commitCommandRows(moveSequenceCommands(guidedRows,selected,direction),selected,'Commands moved.');
  });
}
$('sequenceDelete').onclick=()=>withCommandDraft(()=>{
  const ids=pickedIds();
  const nearest=pickedRows()[0];
  const source=guidedSource;
  const slot=guidedSlot;
  const label=ids.size===1?'command':'commands';
  confirmAction(`Delete ${ids.size} ${label}?`,'This edits the sequence draft.','Delete',()=>withCommandDraft(()=>{
    if(guidedSource!==source||guidedSlot!==slot)throw Error('The draft changed. Select the commands again.');
    const draft=guidedRows.filter(row=>!ids.has(row.id));
    const next=draft[Math.min(nearest,draft.length-1)];
    commitCommandRows(draft,next?[next.id]:[],`${ids.size} ${label} deleted.`);
  }));
});
$('sequenceCopy').onclick=()=>withCommandDraft(()=>{
  copiedCommands=pickedRows().map(index=>guidedRows[index]);
  let text;
  try{text=applySequenceCommandChanges(copiedCommands,validSequenceKey,mediaNames.length);}
  catch{
    $('sequenceCommandStatus').textContent='Copied for this draft. The selection relies on commands outside it.';
    return;
  }
  $('sequenceCommandStatus').textContent='Copied commands.';
  navigator.clipboard?.writeText?.(text)?.catch(()=>{});
});
$('sequencePaste').onclick=()=>withCommandDraft(()=>{
  $('sequencePasteError').textContent='';
  $('sequencePasteText').value='';
  $('sequencePasteCopy').hidden=!copiedCommands.length;
  $('sequencePasteDialog').showModal();
  $('sequencePasteText').focus();
});
function pasteFromDialog(action){
  refreshSequenceCommandEditor();
  if(guidedError||sequenceCommandInputLocked())return;
  try{
    action();
    $('sequencePasteDialog').close();
    sequenceRowsControl.focus({preventScroll:true});
  }catch(error){$('sequencePasteError').textContent=error.message;}
}
$('sequencePasteCopy').onclick=()=>pasteFromDialog(()=>insertCopiedCommands(copiedCommands));
$('sequencePasteApply').onclick=()=>pasteFromDialog(()=>pasteCommandText($('sequencePasteText').value));
sequenceRowsControl.addEventListener('paste',event=>{
  const text=event.clipboardData?.getData('text/plain');
  if(text){event.preventDefault();withCommandDraft(()=>pasteCommandText(text));}
});
sequenceRowsControl.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='c'&&!$('sequenceCopy').disabled){
    event.preventDefault();
    $('sequenceCopy').click();
  }
});
commandOperandFields();
