function sayoTimedRecipe(profile,backup){
  const {toggle,ticks,rows}=profile;
  const timed=new Uint8Array(2*TIMED_ROW_BYTES),scripts=[];
  for(const [row,binding] of rows.entries()){
    const {kind,values,source,group,titles}=sayoOutputRecipe(binding,backup);
    timed.set([source?DKS_KEYBOARD:kind,...values],row*TIMED_ROW_BYTES);
    if(source)scripts.push({row,source,group,titles});
  }
  const name=(toggle?'Toggle Key (TK)':'Multi-Tap (MT)')+' · '+ticks*10+' ms';
  return {name,action:sayoAction(toggle?TIMED_TOGGLE:MULTI_TAP,0,0,0,0,70,ticks),timed,scripts};
}
const timedInputs=['timedTap','timedHold'].map((id,row)=>{
  const name=row===0?'Tap':'Hold';
  const address=()=>timedOffset(Number($('actionLayer').value),Number($('advancedKey').value))+row*TIMED_ROW_BYTES;
  return boundOutputEditor($(id),name,name+' chord',
    ()=>extended.data.subarray(address()+1,address()+TIMED_ROW_BYTES),
    (kind,values)=>{
      extended.data.set([kind,...values],address());
      extended.draw();state();
    });
});
$('timedThreshold').onchange=()=>{
  const input=$('timedThreshold');
  if(input.value===''){extended.draw();return;}
  extended.write(mapOffset()+6,Math.max(0,Math.min(255,Math.round(Number(input.value)/10))));
};
function drawTimed(mode,layer,key,ticks){
  $('timedPanel').hidden=!timedMode(mode);
  if(!timedMode(mode))return;
  const toggle=mode===TIMED_TOGGLE;
  $('timedTitle').textContent=actionModes[mode];
  $('timedTapTitle').textContent=toggle?'Tap or hold output':'Short tap';
  $('timedHelp').textContent=toggle?
    'Tap to latch or release the output. Hold for momentary input. A hold preserves the latch.':
    'A short tap sends the first output on release. A longer press sends the second output until release.';
  $('timedThreshold').value=String(ticks*10);
  $('timedHoldRow').hidden=toggle;
  const data=extended.data;
  for(const [row,input] of timedInputs.entries()){
    const from=timedOffset(layer,key)+row*TIMED_ROW_BYTES;
    drawBoundOutput(input,data[from],data.subarray(from+1,from+TIMED_ROW_BYTES));
  }
}
