const sequenceLabelBytes=24, sequenceLabelVersion=33;
const unnamedSequences=()=>Array(sequenceSlotCount).fill('');
const labelEncoder=new TextEncoder(),labelDecoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
let sequenceLabels=unnamedSequences(), savedSequenceLabels=unnamedSequences();
const sequenceLabelControls=/[\x00-\x1f\x7f-\x9f]/;
function validSequenceLabels(names){
  return Array.isArray(names)&&names.length===sequenceSlotCount&&names.every(name=>{
    if(typeof name!=='string'||sequenceLabelControls.test(name)||name!==name.trim())return false;
    const bytes=labelEncoder.encode(name);
    return bytes.length<=sequenceLabelBytes&&labelDecoder.decode(bytes)===name;
  });
}
function encodeSequenceLabels(names){
  if(!validSequenceLabels(names))throw Error('Use names up to 24 UTF-8 bytes without control characters.');
  const bytes=new Uint8Array(sequenceSlotCount*sequenceLabelBytes);
  names.forEach((name,slot)=>bytes.set(labelEncoder.encode(name),slot*sequenceLabelBytes));
  return btoa(String.fromCharCode(...bytes));
}
function decodeSequenceLabels(encoded){
  try{
    const bytes=Uint8Array.from(atob(encoded),symbol=>symbol.charCodeAt(0));
    if(bytes.length!==sequenceSlotCount*sequenceLabelBytes)throw Error();
    const names=unnamedSequences().map((_,slot)=>{
      const value=bytes.subarray(slot*sequenceLabelBytes,(slot+1)*sequenceLabelBytes);
      const end=value.indexOf(0);
      if(end>=0&&value.subarray(end).some(Boolean))throw Error();
      return labelDecoder.decode(end<0?value:value.subarray(0,end));
    });
    if(!validSequenceLabels(names))throw Error();
    return names;
  }catch{throw Error('The pad returned invalid sequence names.');}
}
const supportsSequenceLabels=peer=>Number(peer.version.split('.')[1])>=sequenceLabelVersion;
async function getSequenceLabels(peer){
  if(!supportsSequenceLabels(peer))return unnamedSequences();
  const reply=await peer.ask('NAMES','NAMES');
  if(reply.length!==1)throw Error('The pad returned invalid sequence names.');
  return decodeSequenceLabels(reply[0]);
}
function importSequenceLabel(title){
  let name='';
  for(const letter of String(title??'').replace(/[\x00-\x1f\x7f-\x9f]/g,' ').trim()){
    if(labelEncoder.encode(name+letter).length>sequenceLabelBytes)break;
    if(labelDecoder.decode(labelEncoder.encode(letter))===letter)name+=letter;
  }
  return name.trimEnd();
}
function sequenceLabel(slot,prefix=''){
  const name=sequenceLabels[slot];
  return prefix+(slot+1)+(name?' · '+name:'');
}
function drawSequenceLabelInput(){
  const field=$('sequenceLabel');
  const slot=Number($('sequenceSlot').value);
  field.value=sequenceLabels[slot];
  field.placeholder='Sequence '+(slot+1);
}
function drawSequenceLabelOptions(){
  for(const field of all('[data-sequence-labels]')){
    const prefix=field.dataset.sequenceLabels;
    for(const option of field.options)option.textContent=sequenceLabel(Number(option.value),prefix);
  }
}
function replaceSequenceLabels(names){
  sequenceLabels=names.slice();
  drawSequenceLabelInput();
  drawSequenceLabelOptions();
}
$('sequenceLabel').onchange=()=>{
  const field=$('sequenceLabel');
  const names=sequenceLabels.slice();
  names[Number($('sequenceSlot').value)]=field.value.trim();
  if(!validSequenceLabels(names)){
    drawSequenceLabelInput();
    toast('Use a name up to 24 UTF-8 bytes without control characters.');
    return;
  }
  replaceSequenceLabels(names);
  state();
};
