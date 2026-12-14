const sequenceBackupFormat='FriendsPad/Sequence/1';
const sequenceBackupLimit=8192;
const sequenceSlotIndex=slot=>Number.isInteger(slot)&&slot>=0&&slot<sequenceSlotCount;
function sequenceBackupDependencies(bytes){
  const transfers=new Set();
  let readsRom=false,hasRom=false;
  for(let offset=0;offset<bytes.length;offset+=3){
    const [code,arg,ticks]=bytes.subarray(offset,offset+3);
    if(sequenceTransferStep(code,ticks))transfers.add(arg);
    const fields=registerOperandFields(code,arg);
    readsRom||=Boolean((fields&1)&&firstRegisterOperand(code,arg)===romByteRegister||
      (fields&2)&&ticks===romByteRegister);
    hasRom||=code===flowCodes['rom-range'];
  }
  return {transfers,readsRom,hasRom};
}
function collectSequenceBackupPrograms(root,programs){
  const scope=new Set([root]);
  const properties=new Map(Array.from(programs,([slot,bytes])=>[slot,sequenceBackupDependencies(bytes)]));
  let fixed=false;
  // Iteration also visits destinations added to the Set by earlier scripts.
  for(const slot of scope){
    const program=properties.get(slot);
    if(!program)throw Error(`The backup is missing sequence slot ${slot+1}.`);
    for(const destination of program.transfers)scope.add(destination);
    if(program.readsRom&&!fixed){
      // Indirect reads can use an absolute ROM address, including a different slot's image.
      fixed=true;
      for(const [source,entry] of properties)if(entry.hasRom)scope.add(source);
    }
  }
  return {slots:Array.from(scope),fixed};
}
function makeSequenceBackup(data,root,names){
  if(!sequenceSlotIndex(root)||!validSequenceLabels(names))throw Error('Choose a sequence slot with valid names.');
  if(!validateExtension(data))throw Error('Check the advanced settings before exporting the sequence.');
  const programs=new Map(Array.from({length:sequenceSlotCount},(_,slot)=>[slot,readSequenceBytes(data,slot)]));
  if(!programs.get(root).subarray(0,3).some(Boolean))throw Error('Enter a sequence to export.');
  const {slots}=collectSequenceBackupPrograms(root,programs);
  return {format:sequenceBackupFormat,root,
    programs:slots.map(slot=>({slot,name:names[slot],steps:bytesHex(programs.get(slot))}))};
}
function readSequenceBackup(source){
  if(source.length>sequenceBackupLimit)throw Error('Choose a FriendsPad sequence backup up to 8 KB.');
  let file;
  try{file=JSON.parse(source);}
  catch{throw Error('The sequence backup is not valid JSON.');}
  if(file?.format!==sequenceBackupFormat||!sequenceSlotIndex(file.root)||!Array.isArray(file.programs)||
     !file.programs.length||file.programs.length>sequenceSlotCount)
    throw Error('Choose a FriendsPad sequence backup exported from Sequences & text.');
  const programs=new Map(),names=unnamedSequences(),validation=extDefaults();
  for(const entry of file.programs){
    if(!entry||!sequenceSlotIndex(entry.slot)||programs.has(entry.slot)||typeof entry.name!=='string'||
       typeof entry.steps!=='string'||entry.steps.length!==sequenceLength*6)
      throw Error('The sequence backup contains an invalid or repeated slot.');
    const bytes=decodeBytes(entry.steps,sequenceLength*3);
    names[entry.slot]=entry.name;
    programs.set(entry.slot,bytes);
    writeSequenceBytes(validation,entry.slot,bytes);
  }
  if(!validSequenceLabels(names)||!validateExtension(validation))throw Error('Check the backup’s sequence names and commands.');
  const {slots,fixed}=collectSequenceBackupPrograms(file.root,programs);
  if(slots.length!==programs.size)throw Error('The backup contains slots outside the selected sequence and its dependencies.');
  if(!programs.get(file.root).subarray(0,3).some(Boolean))throw Error('The main sequence is empty.');
  return {slots,programs,names,fixed};
}
function stageSequenceBackup(profile,archive,rootSlot){
  const {slots,programs,names,fixed}=archive;
  const localSlots=new Map(slots.map((slot,index)=>[slot,index]));
  const compiled=slots.map(slot=>{
    const bytes=programs.get(slot).slice();
    for(let offset=0;offset<bytes.length;offset+=3)
      if(sequenceTransferStep(bytes[offset],bytes[offset+2]))bytes[offset+1]=localSlots.get(bytes[offset+1]);
    return bytes;
  });
  const draft=profile.slice();
  const targets=stageSequencePrograms(draft,compiled,fixed?slots[0]:rootSlot,fixed?slots:null);
  if(!validateExtension(draft))throw Error('These sequences could not be applied to the profile.');
  return {draft,targets,titles:slots.map(slot=>names[slot])};
}
function sequenceBackupName(name,slot){
  const base=name.replace(/[<>:"/\\|?*]/g,'-').replace(/[ .]+$/g,'')||'Sequence '+(slot+1);
  return 'FriendsPad-'+base+'.fpseq.json';
}
