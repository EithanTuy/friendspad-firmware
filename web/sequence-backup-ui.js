let sequenceBackupRead=0;
$('sequenceBackupExport').onclick=()=>{
  try{
    const sequence=readSequenceDraft();
    const names=sequenceDraftNames(sequence.preview);
    const file=makeSequenceBackup(sequenceDraftData(sequence),sequence.slot,names);
    const url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)+'\n'],{type:'application/json'}));
    const download=document.createElement('a');
    download.href=url;
    download.download=sequenceBackupName(names[sequence.slot],sequence.slot);
    download.click();
    setTimeout(()=>URL.revokeObjectURL(url),4000);
    toast(file.programs.length===1?'Sequence backup exported.':`Sequence backup exported with ${file.programs.length} slots.`);
  }catch(error){toast(error.message);}
};
$('sequenceBackupFile').onchange=async()=>{
  const input=$('sequenceBackupFile'),file=input.files[0];
  input.value='';
  if(!file)return;
  const read=++sequenceBackupRead, editor=$('sequenceText'), picker=$('sequenceSlot');
  const currentText=editor.value, desired=Number(picker.value);
  try{
    if(file.size>sequenceBackupLimit)throw Error('Choose a FriendsPad sequence backup up to 8 KB.');
    const archive=readSequenceBackup(await file.text());
    if(read!==sequenceBackupRead)return;
    if(currentText!==editor.value||desired!==Number(picker.value)||scriptTestPreparing||sequenceTestActive())
      throw Error('The active sequence changed. Open the backup again to preview it.');
    const base=extended.data.slice();
    const {draft,targets,titles}=stageSequenceBackup(base,archive,desired);
    const slot=targets[0], initialNames=sequenceLabels.slice();
    sequenceImportPreview={backup:true,slot,base,draft,slots:targets,titles,initialNames};
    picker.value=String(slot);
    drawSequenceLabelInput();
    setSequenceSource(sequenceText(readSequenceBytes(draft,slot)));
    const preview=$('sequenceBackupPreview');
    const orderedTargets=targets.map((target,index)=>`${target+1}${titles[index]?' · '+titles[index]:''}`);
    preview.textContent=`${archive.fixed?'Lookup-table slots':'Slots to restore'} ${orderedTargets.join(', ')}. Select Apply sequence to keep the backup.`;
    preview.hidden=false;
    toast('Sequence backup opened for review.');
  }catch(error){if(read===sequenceBackupRead)toast(error.message);}
};
