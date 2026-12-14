const keyPatternFields=new Map([
  [TWO_STEP,[['Press modifiers','modifiers'],['Press key','key'],['Release modifiers','modifiers'],['Release key','key']]],
  [ORDERED_KEYS,[['First key','key'],['Second key','key'],['Third key','key'],['Fourth key','key']]],
  [CYCLING_KEYS,[['First key','key'],['Second key','key'],['Third key','key'],['Interval (6 ms steps)','interval']]],
  [SHORTCUT_SERIES,[['Modifiers','modifiers'],['First key','key'],['Second key','key'],['Third key','key']]],
  [TIMED_SHORTCUT,[['Key','key'],['Modifier mask','modifiers']]]
]);
const keyPatternHelp=new Map([
  [TWO_STEP,'Send the first shortcut on press and the second on release. Modifier masks use the same values as other keyboard actions.'],
  [ORDERED_KEYS,'Press the keys in order and release them together. Leave unused positions empty.'],
  [CYCLING_KEYS,'Repeat the selected keys while held. One step is 6 ms. The report interval determines the minimum reliable spacing.'],
  [SHORTCUT_SERIES,'Hold the modifier mask while sending up to three keys in order.'],
  [TIMED_SHORTCUT,'Modifiers lead the key by 20 ms. Quick taps hold the key for at least 20 ms. Add 1 for Left Ctrl, 2 for Shift, 4 for Alt and 8 for Win.']
]);
const patternUsages=[[0,'No key'],...Array.from({length:232},(_,code)=>code)
  .filter(keyboardUsage).map(code=>[code,sayoBindingName(code)])];
const patternFields=Array.from({length:4},(_,index)=>{
  const label=document.createElement('label'),text=document.createElement('span');
  const key=document.createElement('select'),value=document.createElement('input');
  key.id='patternKey'+index;
  value.id='patternValue'+index;
  value.type='number';value.min='0';value.max='255';value.step='1';
  options(key,patternUsages);
  key.onchange=()=>extended.write(mapOffset()+1+index,Number(key.value));
  value.onchange=()=>{
    if(value.value===''){extended.draw();return;}
    extended.write(mapOffset()+1+index,Math.max(0,Math.min(255,Math.round(Number(value.value)))));
  };
  label.append(text,key,value);
  $('keyPatternFields').append(label);
  return {label,text,key,value};
});
function drawKeyPattern(mode,bytes){
  const fields=keyPatternFields.get(mode);
  $('keyPatternRows').hidden=!fields;
  if(!fields)return;
  $('keyPatternHelp').textContent=keyPatternHelp.get(mode);
  for(const [index,{label,text,key,value}] of patternFields.entries()){
    const field=fields[index];
    label.hidden=!field;
    if(!field)continue;
    const [name,type]=field;
    text.textContent=name;
    key.hidden=type!=='key';
    value.hidden=type==='key';
    const control=type==='key'?key:value;
    control.value=bytes[index];
    control.setAttribute('aria-label',name);
  }
}
