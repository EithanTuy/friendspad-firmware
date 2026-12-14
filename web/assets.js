function usTextStroke(ch) {
  if(ch===' ')return [44,0];
  if(ch==='\n')return [40,0];
  if(ch==='\t')return [43,0];
  const code=/^[a-z0-9]$/i.test(ch)?codes.get('Key'+ch.toUpperCase())||codes.get('Digit'+ch):0;
  if(code)return [code,/[A-Z]/.test(ch)?2:0];
  const simple={'-':45,'=':46,'[':47,']':48,'\\':49,';':51,"'":52,[String.fromCharCode(96)]:53,',':54,'.':55,'/':56};
  if(simple[ch])return [simple[ch],0];
  const shifted='!@#$%^&*()_+{}|:"~<>?';
  const idx=shifted.indexOf(ch);
  if(idx>=0)return [idx<10?30+idx:[45,46,47,48,49,51,52,53,54,55,56][idx-10],2];
  throw Error('The sequence has a character outside the supported US keyboard layout.');
}
// USB usages for the Windows French (Legacy, AZERTY) layout.
const frenchLetters={a:20,m:51,q:4,w:29,z:26};
const frenchKeys=[
  [30,'&','1'],[31,'é','2'],[32,'"','3','#'],[33,"'",'4','{'],[34,'(','5','['],[35,'-','6','|'],
  [36,'è','7'],[37,'_','8','\\'],[38,'ç','9','^'],[39,'à','0','@'],[45,')','°',']'],[46,'=','+','}'],
  [48,'$','£','¤'],[49,'*','µ'],[16,',','?'],[52,'ù','%'],[53,'²'],[54,';','.'],[55,':','/'],[56,'!','§'],
  [100,'<','>'],[8,null,null,'€']
];
const frenchStrokes=new Map();
for(const [usage,...characters] of frenchKeys){
  for(const [index,ch] of characters.entries())if(ch)frenchStrokes.set(ch,[usage,[0,2,64][index]]);
}
const frenchDeadKeys=[
  ['`',[36,64],'\u0300','aeiouAEIOU'],['~',[31,64],'\u0303','anoANO'],
  [null,[47,0],'\u0302','aeiouAEIOU'],['¨',[47,2],'\u0308','aeiouyAEIOU']
];
function textStrokes(ch,azerty){
  if(!azerty||ch===' '||ch==='\n'||ch==='\t')return [usTextStroke(ch)];
  const direct=frenchStrokes.get(ch);
  if(direct)return [direct];
  if(/^[a-z]$/i.test(ch)){
    const letter=ch.toLowerCase();
    return [[frenchLetters[letter]??codes.get('Key'+ch.toUpperCase()),ch===letter?0:2]];
  }
  const [base,mark,...rest]=Array.from(ch.normalize('NFD'));
  for(const [literal,stroke,accent,letters] of frenchDeadKeys){
    if(ch===literal)return [stroke,[44,0]];
    if(!rest.length&&mark===accent&&letters.includes(base))return [stroke,...textStrokes(base,true)];
  }
  throw Error('The text contains a character outside the French (Legacy, AZERTY) layout.');
}
let sequenceImportPreview=null, selectedSayoScript=null, sayoFileTitle='';
function sequenceText(bytes){
  const seq=[];
  for(let offset=0;offset<bytes.length;offset+=3){
    const line=sequenceTextLine(...bytes.subarray(offset,offset+3));
    if(!line)break;
    seq.push(line);
  }
  return seq.join('\n');
}
function readSequence(){
  sequenceImportPreview=null;
  $('sequenceBackupPreview').hidden=true;
  drawSequenceLabelInput();
  const slot=Number($('sequenceSlot').value);
  setSequenceSource(sequenceText(readSequenceBytes(extended.data,slot)));
}
document.querySelector('[data-tab="sequences"]').addEventListener('click',readSequence);
$('sequenceSlot').onchange=readSequence;
function readSequenceDraft(){
  const slot=Number($('sequenceSlot').value);
  const preview=sequenceImportPreview;
  if(preview&&(slot!==preview.slot||!equal(extended.data,preview.base)||
     (!preview.backup&&$('sayoSource').value!==preview.source)))
    throw Error(preview.backup?'Open the sequence backup again to use the current slot and profile.':
      'Translate the script again to use the current source, slot, and profile.');
  const source=$('sequenceText').value;
  const original=readSequenceBytes(preview?.draft||extended.data,slot);
  const bytes=source===sequenceText(original)?original:parseSequence(source,key=>bindings.has(key),mediaNames.length);
  return {bytes,slot,preview};
}
function sequenceDraftData({bytes,slot,preview}){
  const draft=(preview?.draft||extended.data).slice();
  writeSequenceBytes(draft,slot,bytes);
  return draft;
}
function sequenceDraftNames(preview){
  const names=sequenceLabels.slice();
  if(preview)preview.slots.forEach((slot,index)=>{
    const title=importSequenceLabel(preview.titles[index]);
    if((title||preview.backup)&&names[slot]===preview.initialNames[slot])names[slot]=title;
  });
  return names;
}
$('applySequence').onclick=()=>{
  try {
    const draft=readSequenceDraft(),{preview}=draft;
    extended.data.set(sequenceDraftData(draft));
    if(preview)replaceSequenceLabels(sequenceDraftNames(preview));
    const message=preview?.backup?'Sequence backup applied. Assign the main sequence to a key, then save the profile.':
      preview?.slots.length>1?`Imported scripts into sequence slots ${preview.slots.map(slot=>slot+1).join(', ')}. Assign the first sequence to a key, then save.`:
      'Sequence is ready. Assign it to a key, then save.';
    readSequence();state();toast(message);
  } catch(e){toast(e.message);}
};
let scriptTestStatus=0,scriptTestPreparing=false;
const canTestSequence=()=>link?.synced&&Number(link.version.split('.')[1])>=31;
const sequenceTestActive=()=>scriptTestStatus===1||scriptTestStatus===2;
function drawSequenceTest(){
  const active=sequenceTestActive(), available=canTestSequence();
  $('testSequence').disabled=!available||active||scriptTestPreparing||saving||flashing;
  $('stopSequenceTest').hidden=!active;
  for(const id of ['sequenceSlot','sequenceLabel','sequenceTestKey','sequenceTestLayer','sequenceBackupFile'])
    $(id).disabled=active||scriptTestPreparing;
  const details=['Test sends USB input after a 2-second delay.','Focus the target window. Hold the test key for a momentary sequence.',
    'Running on the pad.','Test complete.','Test stopped.'];
  $('sequenceTestStatus').textContent=scriptTestPreparing?'Sending the draft…':available?details[scriptTestStatus]:
    connected()?'Update to firmware 1.31 to test a sequence.':'Connect a pad to test a sequence.';
}
function setSequenceTestStatus(status){
  if(scriptTestStatus===status)return;
  scriptTestStatus=status;
  state();
}
$('testSequence').onclick=async()=>{
  if(!canTestSequence()||sequenceTestActive()||scriptTestPreparing||saving||flashing)return;
  const current=link;
  try{
    const sequence=readSequenceDraft(),{bytes,slot}=sequence;
    if(!bytes.some(Boolean))throw Error(messages.SCRIPT_TEST_EMPTY);
    const draft=sequenceDraftData(sequence);
    const key=Number($('sequenceTestKey').value),layer=Number($('sequenceTestLayer').value);
    scriptTestPreparing=true;state();notice();
    await current.chain;
    if(current!==link)return;
    await apply(current,cfg.slice());
    await extended.prepare(current,draft,{slot,key,layer});
    if(current===link)setSequenceTestStatus(1);
  }catch(error){
    if(error instanceof DeviceError||current.broken)await handle(current,error);
    else toast(error.message);
  }finally{
    if(current===link){scriptTestPreparing=false;state();}
  }
};
$('stopSequenceTest').onclick=async()=>{
  const current=link;
  if(!current||!sequenceTestActive())return;
  try{
    await current.ask('TESTSTOP');
    if(current===link)setSequenceTestStatus(4);
  }catch(error){await handle(current,error);}
};
$('translateSayo').onclick=()=>{
  try{
    if(sequenceImportPreview)readSequence();
    const source=$('sayoSource').value;
    const group=selectedSayoScript===null?null:
      compileSayoScriptGroup(sayoBackupEntries,selectedSayoScript,source,codes,mediaNames.length);
    if(group?.linked){
      const slot=Number($('sequenceSlot').value),base=extended.data.slice(),draft=base.slice();
      const slots=stageSayoPrograms(draft,group.sequences,slot);
      sequenceImportPreview={slot,base,draft,slots,source,titles:group.titles,initialNames:sequenceLabels.slice()};
      setSequenceSource(sequenceText(readSequenceBytes(draft,slot)));
      toast(`Review the sequence and select Apply sequence to import slots ${slots.map(slot=>slot+1).join(', ')}.`);
      return;
    }
    const converted=group?.sequences[0]??translateSayo(source,codes,mediaNames.length);
    parseSequence(converted,key=>bindings.has(key),mediaNames.length);
    const title=group?.titles[0]||sayoFileTitle;
    if(title){
      const slot=Number($('sequenceSlot').value),base=extended.data.slice();
      sequenceImportPreview={slot,base,draft:base.slice(),slots:[slot],source,titles:[title],initialNames:sequenceLabels.slice()};
    }
    setSequenceSource(converted);
    toast(`Translated ${converted.split('\n').length} of ${sequenceLength} steps. Review the sequence, then select Apply sequence.`);
  }catch(e){toast(e.message);}
};
let sayoRead=0;
let sayoBackupEntries=[];
let sayoTextLayout=null;
function showSayoBackup(entries,azerty=null){
  if(sequenceImportPreview)readSequence();
  selectedSayoScript=null;
  sayoFileTitle='';
  sayoBackupEntries=entries;
  sayoTextLayout=azerty;
  const select=$('sayoBackupItem');
  select.replaceChildren(new Option('Choose an item',''));
  for(const kind of ['script','text']){
    const group=document.createElement('optgroup');
    group.label=kind==='script'?'Scripts':'Saved text';
    for(const [index,entry] of entries.entries())
      if(entry.kind===kind)group.append(new Option(entry.label,String(index)));
    if(group.childElementCount)select.append(group);
  }
  $('sayoBackupRows').hidden=!entries.length;
}
$('sayoBackupItem').onchange=()=>{
  if(sequenceImportPreview)readSequence();
  selectedSayoScript=null;
  const selected=$('sayoBackupItem').value;
  if(!selected)return;
  const entry=sayoBackupEntries[Number(selected)];
  try{
    if(entry.kind==='script'){
      if(!entry.data)throw Error('This script exceeds the 64 KB file limit.');
      $('sayoSource').value=decodeSayoBinary(entry.data);
      selectedSayoScript=entry.slot;
      toast('Script opened. Select Translate script to preview it.');
    }else{
      $('shortText').value=entry.data;
      const encoding=sayoTextPlayback(entry);
      $('textEncoding').value=encoding;
      $('textEncoding').onchange();
      const azerty=sayoTextLayout??azertyText(extended.data);
      setSequenceSource(convertText(entry.data,{azerty,encoding}));
      const output=encoding==='ascii'?textLayouts[Number(azerty)]:$('textEncoding').selectedOptions[0].text;
      toast(`Text converted for ${output}. Review the sequence, then select Apply sequence.`);
    }
  }catch(e){toast(entry.label+' · '+e.message);}
};
$('sayoFile').onchange=async()=>{
  const file=$('sayoFile').files[0];$('sayoFile').value='';
  if(!file)return;
  const reading=++sayoRead;
  const backup=/\.sayobak$/i.test(file.name);
  try{
    if(file.size>(backup?sayoBackupLimit:sayoFileLimit))
      throw Error(backup?'Choose a Sayo backup up to 16 MB.':'Choose a Sayo script file up to 64 KB.');
    const buffer=await file.arrayBuffer();
    if(reading!==sayoRead)return;
    if(backup){
      const {entries,deviceOptions}=readSayoBackup(new Uint8Array(buffer));
      showSayoBackup(entries,deviceOptions?.azerty);
      toast(entries.length?'Backup opened. Choose a script or saved text to preview.':
        'Open this backup in Profiles & backup to restore key bindings, Hall tuning, or device options.');
    }else{
      const details={};
      $('sayoSource').value=readSayoScriptFile(buffer,file.name,details);
      showSayoBackup([]);
      sayoFileTitle=details.title||'';
      toast('Script opened. Select Translate script to preview it.');
    }
  }catch(e){if(reading===sayoRead)toast(e.message);}
};
function textRows(code,mods){
  if(code!==100)return [sequenceTextLine(code,mods,2)];
  // The ISO key shares its numeric usage with a sequence opcode. Use held-key commands.
  return mods?['modifiers 2 0','down 100 20','up 100 12','modifiers 0 0']:['down 100 20','up 100 12'];
}
function sayoTextPlayback(entry){
  if(entry.encoding==='ascii')return 'ascii';
  if(entry.encoding==='gb18030'&&Array.from(entry.data).every(ch=>/[\r\n\t]/.test(ch)||windowsGbkCode(ch)!==undefined))return 'gbk';
  return 'windows';
}
function convertText(input,{azerty=azertyText(extended.data),encoding='ascii'}={}){
  const characters=Array.from(input.replace(/\r\n?/g,'\n'));
  if(characters.length>sequenceLength)throw Error(`Use up to ${sequenceLength} characters in a sequence.`);
  const rows=characters.flatMap(ch=>{
    const value=ch.codePointAt(0);
    if(encoding==='gbk'&&ch!=='\t'&&ch!=='\n'){
      const code=windowsGbkCode(ch);
      if(code===undefined)throw Error('This text contains a character outside Windows code page 936. Choose Windows Unicode for that text.');
      return [sequenceTextLine(flowCodes.gbk,code&255,code>>8)];
    }
    if(value>=127&&encoding==='windows'){
      if(!unicodeValue(value))throw Error('Windows hex entry supports BMP characters. Remove characters above U+FFFF.');
      return [sequenceTextLine(...wordStep('unicode',value))];
    }
    return textStrokes(ch,azerty&&encoding==='ascii').flatMap(([code,mods])=>textRows(code,mods));
  });
  if(rows.length>sequenceLength)throw Error(`This text needs ${rows.length} steps. Each sequence can hold ${sequenceLength}.`);
  return rows.join('\n');
}
$('typeText').onclick=()=>{
  try{
    setSequenceSource(convertText($('shortText').value,{encoding:$('textEncoding').value}));
    $('applySequence').click();
  }catch(e){toast(e.message);}
};
$('textEncoding').onchange=()=>{
  const encoding=$('textEncoding').value;
  $('hexNote').hidden=encoding!=='windows';
  $('gbkNote').hidden=encoding!=='gbk';
  $('sequenceTextLayoutRow').hidden=encoding!=='ascii';
};
$('legacyText').onchange=async()=>{
  const file=$('legacyText').files[0];$('legacyText').value='';
  if(!file)return;
  try{
    if(file.size>4*sequenceLength)throw Error(`Choose a GB18030 text file with up to ${sequenceLength} characters.`);
    const input=new TextDecoder('gb18030',{fatal:true}).decode(await file.arrayBuffer());
    const encoding=$('textEncoding').value==='gbk'?'gbk':'windows';
    setSequenceSource(convertText(input,{encoding}));
    $('textEncoding').value=encoding;$('textEncoding').onchange();
    $('shortText').value=input;
    toast('Text converted. Review the sequence, then select Apply sequence.');
  }catch(e){toast(e instanceof TypeError?'Choose a valid GB18030 plain-text file.':e.message);}
};
let recording=null;
const recordPad=$('sequenceRecordPad'), recordStatus=$('sequenceRecordStatus'), recordButton=$('recordSequence');
function finishRecording(limit=false) {
  if(!recording)return;
  const {rows,timer}=recording;
  clearTimeout(timer);
  recording=null;
  if(rows.length>1)setSequenceSource([...rows,'sleep 8','exit'].join('\n'));
  const returnFocus=document.activeElement===recordPad;
  recordPad.hidden=true;
  recordButton.setAttribute('aria-pressed','false');
  recordButton.textContent='Record input';
  recordStatus.textContent=limit?'Step limit reached. Review the captured input and select Apply sequence.':
    rows.length>1?'Input captured. Review it and select Apply sequence.':'No input captured.';
  if(returnFocus)recordButton.focus();
}
function endRecording(){
  flushRecordingMotion();
  finishRecording();
}
function appendCapture(commands,time){
  const {rows,last}=recording;
  const elapsed=last===null?0:Math.max(8,Math.round(time-last));
  const waits=Math.ceil(elapsed/65535);
  // Deliver the final input before EXIT releases any held keys and buttons.
  if(rows.length+waits+commands.length+2>sequenceLength){finishRecording(true);return;}
  for(let remaining=elapsed;remaining>0;remaining-=65535)rows.push('sleep '+Math.min(remaining,65535));
  rows.push(...commands);
  recording.last=Math.max(time,last===null?time:last+elapsed);
  recordStatus.textContent=`${rows.length+2} / ${sequenceLength} sequence steps`;
}
function flushRecordingMotion(){
  if(!recording)return;
  clearTimeout(recording.timer);
  recording.timer=null;
  let [x,y]=recording.motion;
  recording.motion=[0,0];
  const rows=[];
  const bound=value=>Math.min(127,Math.max(-127,value));
  while(x||y){
    if(rows.length)rows.push('sleep 8');
    if(x){const step=bound(x);rows.push('mouse-move 0 '+step);x-=step;}
    if(y){const step=bound(y);rows.push('mouse-move 1 '+step);y-=step;}
    if(rows.length>=sequenceLength)break;
  }
  if(rows.length)appendCapture(rows,performance.now());
}
recordButton.onclick=()=>{
  if(recording){endRecording();return;}
  recording={rows:['mode once'],keys:new Set(),modifiers:0,buttons:0,last:null,
    point:null,motion:[0,0],timer:null};
  recordButton.setAttribute('aria-pressed','true');
  recordButton.textContent='Stop recording';
  recordStatus.hidden=false;
  recordStatus.textContent='Recording input…';
  recordPad.hidden=false;
  recordPad.focus();
};
function captureKey(event){
  if(!recording)return;
  if(event.type==='keydown'&&event.key==='Escape'){event.preventDefault();endRecording();return;}
  if(event.key==='Tab'){endRecording();return;}
  event.preventDefault();event.stopImmediatePropagation();
  const usage=codes.get(event.code);
  if(!usage||event.repeat)return;
  flushRecordingMotion();
  if(!recording)return;
  const down=event.type==='keydown';
  if(usage>=224){
    const bit=1<<(usage-224);
    const modifiers=down?recording.modifiers|bit:recording.modifiers&~bit;
    if(recording.modifiers!==modifiers){
      recording.modifiers=modifiers;
      appendCapture([`modifiers ${modifiers} 0`],performance.now());
    }
  }else if(down&&recording.keys.size<6&&!recording.keys.has(usage)){
    recording.keys.add(usage);
    appendCapture([`down ${usage} 0`],performance.now());
  }else if(!down&&recording.keys.delete(usage)){
    appendCapture([`up ${usage} 0`],performance.now());
  }
}
document.addEventListener('keydown',captureKey,true);
document.addEventListener('keyup',captureKey,true);
recordPad.onpointerenter=event=>{if(recording)recording.point=[event.clientX,event.clientY];};
recordPad.onpointerleave=()=>{if(recording&&!recording.buttons)recording.point=null;};
recordPad.onpointermove=event=>{
  if(!recording)return;
  const point=[event.clientX,event.clientY];
  if(recording.point){
    for(let axis=0;axis<2;axis++)recording.motion[axis]+=Math.round(point[axis]-recording.point[axis]);
    if(recording.timer===null)recording.timer=setTimeout(flushRecordingMotion,35);
  }
  recording.point=point;
};
function capturePointerButtons(event){
  if(!recording)return;
  event.preventDefault();
  if(event.type==='pointerdown'&&event.isTrusted)recordPad.setPointerCapture(event.pointerId);
  flushRecordingMotion();
  if(!recording)return;
  const mask=event.type==='pointercancel'?0:event.buttons&31;
  if(mask!==recording.buttons){
    recording.buttons=mask;
    appendCapture([`buttons ${mask} 0`],performance.now());
  }
}
recordPad.onpointerdown=recordPad.onpointerup=recordPad.onpointercancel=capturePointerButtons;
recordPad.oncontextmenu=event=>event.preventDefault();
recordPad.addEventListener('wheel',event=>{
  if(!recording||!event.deltaY)return;
  event.preventDefault();
  flushRecordingMotion();
  if(!recording)return;
  const divisor=event.deltaMode===1?3:event.deltaMode===2?1:40;
  const steps=-Math.sign(event.deltaY)*Math.min(127,Math.max(1,Math.round(Math.abs(event.deltaY)/divisor)));
  appendCapture([`mouse-move 2 ${steps}`],performance.now());
},{passive:false});
recordPad.onblur=event=>{if(event.relatedTarget!==recordButton)endRecording();};
window.addEventListener('blur',endRecording);
for(const b of all('[data-tab]'))b.addEventListener('click',endRecording);

$('caption').onchange=()=>{
  const text=$('caption').value.toUpperCase().slice(0,23);
  if(/[^\x20-\x7e]/.test(text)){toast('Use ASCII characters for OLED captions.');extended.draw();return;}
  extended.data.fill(0,CAPTION_OFFSET,IMAGE_OFFSET);
  extended.data.set(new TextEncoder().encode(text),CAPTION_OFFSET);
  extended.draw();state();
};
function drawOledBitmap(canvas,bitmap){
  const ctx=canvas.getContext('2d');
  const frame=ctx.createImageData(128,64);
  for(let y=0;y<64;y++)for(let x=0;x<128;x++){
    const on=bitmap[x+(y>>3)*128]&(1<<(y&7));
    const idx=4*(x+y*128);
    frame.data[idx]=on?199:13;
    frame.data[idx+1]=on?248:32;
    frame.data[idx+2]=on?233:41;
    frame.data[idx+3]=255;
  }
  ctx.putImageData(frame,0,0);
}
let oledAsset=null,oledAssetFrame=0,oledAssetTimer=null;
function queueOledFrame(){
  if(!oledAsset||oledAssetTimer!==null||$('device').hidden)return;
  oledAssetTimer=setTimeout(()=>{
    oledAssetTimer=null;
    if($('device').hidden)return;
    oledAssetFrame=(oledAssetFrame+1)%oledAsset.frames.length;
    drawOledBitmap($('oledBitmap'),oledAnimationFrame(oledAsset,oledAssetFrame));
    document.dispatchEvent(new Event('oled-settings'));
  },oledAsset.frames[oledAssetFrame].duration);
}
function paintBitmap(){
  const bitmap=extended.data.subarray(IMAGE_OFFSET,OPTIONS_OFFSET);
  const animated=extended.data[1]===OLED_ANIMATED;
  if(!animated||!oledAsset||!equal(oledAsset.bytes,bitmap)){
    clearTimeout(oledAssetTimer);
    oledAssetTimer=null;
    oledAsset=animated?readOledAnimation(bitmap.slice()):null;
    oledAssetFrame=0;
  }
  drawOledBitmap($('oledBitmap'),oledAsset?oledAnimationFrame(oledAsset,oledAssetFrame):bitmap);
}
document.addEventListener('oled-settings',queueOledFrame);
$('loadBitmap').onclick=()=>$('imageFile').click();
$('imageFile').onchange=async()=>{
  const input=$('imageFile'),file=input.files[0];
  input.value='';
  if(!file)return;
  try{
    if(file.size>4_000_000)throw Error('Choose a JPEG, PNG, or WebP file below 4 MB.');
    const bitmap=await createImageBitmap(file);
    if(bitmap.width>8192||bitmap.height>8192){bitmap.close();throw Error('Choose a smaller image.');}
    const canvas=document.createElement('canvas');canvas.width=128;canvas.height=64;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const scale=Math.min(128/bitmap.width,64/bitmap.height);
    const w=Math.round(bitmap.width*scale),h=Math.round(bitmap.height*scale);
    ctx.drawImage(bitmap,(128-w)/2,(64-h)/2,w,h);bitmap.close();
    const rgba=ctx.getImageData(0,0,128,64).data;
    extended.data.fill(0,IMAGE_OFFSET,OPTIONS_OFFSET);
    for(let y=0;y<64;y++)for(let x=0;x<128;x++){
      const i=(y*128+x)*4,v=(.22*rgba[i]+.71*rgba[i+1]+.07*rgba[i+2])*rgba[i+3]/255;
      if(v>=128)extended.data[IMAGE_OFFSET+128*(y>>3)+x]|=1<<(y&7);
    }
    extended.write(1,OLED_GRAPHIC);toast('Bitmap added. Save to show it on the OLED.');
  }catch(e){toast(e.message||'Unable to open this image.');}
};
$('clearBitmap').onclick=()=>{
  extended.data.fill(0,IMAGE_OFFSET,OPTIONS_OFFSET);
  if(extended.data[1]===OLED_ANIMATED)extended.data[1]=OLED_GRAPHIC;
  extended.draw();state();
};
extended.draw();
