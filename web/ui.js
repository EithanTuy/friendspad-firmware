const $=id=>document.getElementById(id);
const all=selector=>Array.from(document.querySelectorAll(selector));
const icons={
  keys:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 15h8',
  usb:'M12 21V4m-3 3 3-4 3 4M6 8v4l6 4m6-6v2l-6 4M5 7a1 1 0 1 0 2 0 1 1 0 1 0-2 0Zm12 0h2v2h-2ZM10 20a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  help:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0ZM9.5 9a2.6 2.6 0 1 1 4.5 1.8c-1.1 1.1-2 1.2-2 3M12 17h.01',
  wave:'M2 12h4L9.5 3l5 18 3-9H22',square:'M4 4h16v16H4zM9 9v2m6-2v2M8 15h8',
  target:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0ZM12 1v5m0 12v5M1 12h5m12 0h5M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  stack:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  dial:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0ZM12 12l4-4M6 12h.1M12 6h.1M18 12h.1',
  undo:'m4 10 5-5m-5 5 5 5M4 10h11a5 5 0 0 1 0 10h-4',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload:'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
  bolt:'M14 2 4 14h7l-1 8 10-12h-7z',x:'m6 6 12 12M18 6 6 18',
  pen:'m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM14 6l4 4',
  up:'M12 20V4M5 11l7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7',arrow:'m9 6 6 6-6 6',
  save:'M5 3h11l5 5v11a2 2 0 0 1-2 2H5q-2 0-2-2V5q0-2 2-2ZM7 3v6h9V3M7 21v-8h10v8',
  play:'M6 4v16l14-8z'
};
function icon(name) {return '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';}
all('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const editions=[['Spiral','TheMagicAnimals'],['Brutal','Rebary'],['Vector','etwi_']];
const presets=[[29,25,8,8,27,25,8,8],[44,20,7,7,82,20,7,7],[29,35,0,0,27,35,0,0]];
const bindings=new Map(),codes=new Map();
function bind(id,label,code) {
  bindings.set(id,label); codes.set(code||label,id);
  $('choices').add(new Option(label,String(id)));
}
for(let i=0;i<26;i++){ const ch=String.fromCharCode(65+i); bind(i+4,ch,'Key'+ch); }
for(let i=0;i<10;i++){const n='1234567890'[i];bind(i+30,n,'Digit'+n);}
['Enter','Escape','Backspace','Tab','Space','Minus','Equal','BracketLeft','BracketRight','Backslash',null,'Semicolon','Quote','Backquote','Comma','Period','Slash'].forEach((word,i)=>{
  if(word) bind(i+40,['Enter','Esc','Bksp','Tab','Space','-','=','[',']','\\',null,';',"'","Grave",',','.','/'][i],word);
});
for(let i=1;i<=12;i++) bind(57+i,'F'+i);
['Insert','Home','PageUp','Delete','End','PageDown','ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].forEach((c,i)=>bind(73+i,['Ins','Home','PgUp','Del','End','PgDn','Right','Left','Down','Up'][i],c));
['Control','Shift','Alt','Meta'].forEach((w,i)=>['Left','Right'].forEach((dir,j)=>bind(224+4*j+i,dir[0]+['Ctrl','Shift','Alt','Win'][i],w+dir)));
const equal=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
function valid(c) {
  if(!Array.isArray(c)||c.length!==12||!c.every(n=>Number.isInteger(n)&&n>=0))return false;
  return [0,4].every(i=>bindings.has(c[i]) && c[i+1]>=5 && c[i+1]<=95 &&
    ((!c[i+2]&&!c[i+3])||[c[i+2],c[i+3]].every(n=>n>=2&&n<=50))) &&
    c[0]!==c[4] && c[8]<=1 && c[9]<=100 && c[10]<=1 && c[11]<=2;
}
function parseConfig(parts){
  const all=parts.map(Number), values=all.slice(0,12), cal=all.slice(12);
  if(!valid(values)||cal.length!==4 || !cal.every(x=>Number.isInteger(x)&&x>=0&&x<=16383) ||
     (cal.some(Boolean) && ![0,1].every(i=>Math.abs(cal[i]-cal[i+2])>=200)))
    throw Error('Invalid settings received. Check which XIAO is connected.');
  return {values,cal};
}
let cfg=[...presets[0],0,70,0,0], base=cfg.slice(), cal=[0,0,0,0], baseCal=cal.slice(), applied=[];
let link=null, selected=0, saving=false, flashing=false, connecting=false, restartingDfu=false;
let latest=[0,0,0], displayed=-1, toastTimer;
let lifetimeTaps=null, clearingTapCounts=false;
let held=[[80,80],[80,80]], sim=[{},{}], editingKey=0;
const dirty=()=>!equal(cfg,base)||!equal(cal,baseCal)||extended.changed()||!equal(sequenceLabels,savedSequenceLabels);
const connected=()=>Boolean(link?.version);
const calibrated=()=>cal.some(Boolean);
function toast(s) {
  $('toast').textContent=s; $('toast').hidden=false; clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').hidden=true,3800);
}
function notice(msg='') { $('notice').textContent=msg; $('notice').hidden=!msg; }
function confirmAction(title,text,go,run) {
  $('qtitle').textContent=title; $('qtext').textContent=text; $('proceed').textContent=go;
  $('proceed').onclick=()=>{ $('confirm').close(); run(); };
  $('confirm').showModal();
}
$('help').onclick=()=>$('guide').showModal();
all('[data-close]').forEach(el=>el.onclick=()=>el.closest('dialog').close());
const keyViews=new Set(['keys','bindings','test']);
const tabTitles={keys:'Key parameters',bindings:'Key bindings',test:'Device test'};
let activeTab='keys';
function tab(name) {
  activeTab=name;
  const pane=keyViews.has(name)?'keys':name;
  for(const button of all('[data-tab]'))button.setAttribute('aria-pressed',button.dataset.tab===name);
  for(const section of all('.editor .content'))section.hidden=section.id!==pane;
  $('keys').dataset.view=keyViews.has(name)?name:'keys';
  $('keysTitle').textContent=tabTitles[name]||tabTitles.keys;
  $('link').closest('label').hidden=name!=='keys';
  $('binding-help').hidden=name!=='bindings';
  $('parameters').hidden=name!=='keys';
  $('test-fields').hidden=name!=='test';
  if(typeof renderCurve==='function')renderCurve();
  if(name==='device')document.dispatchEvent(new Event('oled-settings'));
}
all('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
function button(id,s,ic){
  const b=$(id); b.querySelector('i').innerHTML=icon(ic); b.querySelector('span').textContent=s;
}
function state() {
  const live=connected();
  const scriptBusy=sequenceTestActive()||scriptTestPreparing;
  const updating=flashing||restartingDfu;
  $('state').textContent=saving?'Saving…':dirty()?(live?'Unsaved':'Edited'):live?(calibrated()?'Saved':'New pad'):'';
  $('reset').disabled=!dirty()||saving||updating||scriptBusy;
  $('save').disabled=saving||updating||scriptBusy||clearingTapCounts;
  $('connect').disabled=saving||updating||scriptTestPreparing||connecting||clearingTapCounts;
  $('lifetimeTapCounts').hidden=!lifetimeTaps;
  $('resetTapCounts').disabled=!lifetimeTaps||clearingTapCounts||saving||updating||scriptBusy;
  if(lifetimeTaps)for(let i=0;i<2;++i)$('totalTaps'+i).textContent=lifetimeTaps[i].toLocaleString();
  $('releaseDelay').disabled=live&&extended.wireVersion<34;
  $('releaseDelayUpgrade').hidden=!$('releaseDelay').disabled;
  $('screenArea').disabled=live&&extended.wireVersion<35;
  $('screenAreaUpgrade').hidden=!$('screenArea').disabled;
  $('status').textContent=live?'XIAO RA4M1   /   USB connected   ·   '+(sequenceTestActive()?'Sequence test':'Output paused'):'XIAO RA4M1   /   USB-C';
  button('connect',live?'Play & disconnect':'Connect pad',live?'play':'usb');
  button('save',live?(calibrated()?'Save to pad':'Calibrate'):'Save profile',live?(calibrated()?'save':'target'):'download');
  vaultDraw();
  updateHidStatus();
  drawSequenceTest();
  refreshSequenceCommandEditor();
  document.dispatchEvent(new Event('firmware-controls'));
}
function showTestDepth(index,micrometers){
  const value=$('testDepth'+index);
  value.hidden=micrometers===null;
  value.textContent=micrometers===null?'':(micrometers/1000).toFixed(3)+' mm travel';
}
function drawKey(i,p,down,taps,sliderPosition=p,unshaped=sliderPosition){
  const count=taps+(taps===1?' tap':' taps');
  $('taps'+i).textContent=$('testTaps'+i).textContent=count;
  $('test'+i).textContent=down?'Pressed':'Released';
  $('fill'+i).style.setProperty('--val',p/10+'%');
  $('pct'+i).textContent=Math.round(p/10)+'%';
  $('cap'+i).classList.toggle('lit',down);
  $('cap'+i).setAttribute('aria-pressed',down);
  $('cap'+i).title=(down?'Pressed':'Released')+' · '+taps+' taps';
  document.querySelector('[data-select-key="'+i+'"]').classList.toggle('on',down);
  $(i?'oled-right':'oled-left').style.setProperty('--depth',p/10+'%');
  $('pos'+i).value=sliderPosition;
  $('pos'+i).setAttribute('aria-valuetext',Math.round(p/10)+' percent');
  if(!connected()){
    const travel=switchTravelUm(extended.data,i);
    showTestDepth(i,travel?(fullHallKey(i)?Math.floor(p*travel/1000+1e-8):Math.round(unshaped*travel/1000)):null);
  }
  document.dispatchEvent(new CustomEvent('hall-sample',{detail:{i,p,down,taps,unshaped}}));
}
function settleHallInput(i,s,field,end){
  const settle=()=>{
    if(connected()||sim[i]!==s||s[field]!==end)return;
    const remaining=end-performance.now();
    if(remaining>0){setTimeout(settle,remaining);return;}
    simulate(i,s.raw);
  };
  setTimeout(settle,Math.max(0,end-performance.now()));
}
function suppressRebound(i,s,raw,position,duration,now){
  const atFloor=raw>=990;
  if(s.reboundUntil){
    if(now<s.reboundUntil)return true;
    s.reboundUntil=0;s.extreme=position;s.bottomed=atFloor;
    return true;
  }
  if(s.bottomed&&!atFloor){
    const end=now+duration;
    s.reboundUntil=end;s.bottomed=false;
    settleHallInput(i,s,'reboundUntil',end);
    return true;
  }
  s.bottomed=atFloor;
  return false;
}
function simulate(i,p,now=performance.now()) {
  if(connected())return;
  const s=sim[i];
  const wasDown=s.down, delay=extended.data[RELEASE_DELAY_OFFSET];
  const cooling=Boolean(delay&&s.releaseUntil>now);
  if(!cooling)s.releaseUntil=0;
  const raw=p,curve=hallCurveForKey(extended.data,i);
  s.raw=raw;
  if(curve===1)p=Math.floor(p*(2000-p)/1000);
  if(curve===2)p=Math.floor(p*p/1000);
  const points=hallTriggers(cfg,extended.data,i);
  const {act,fixed,start,end,rest,press,release,global,ranged,span,rt}=points;
  if(metricHall(extended.data,i))p=Math.floor((p*span/1000)+1e-8);
  const inWindow=global||(p>=start&&p<=end);
  const match=rt&&(global||(start===rest&&end===span))?rtMatchUs(extended.data,i)/1000:0;
  if(p<=rest||((global||ranged)&&p<=fixed))Object.assign(s,{at:p,down:false,active:false,extreme:p,taps:s.taps||0,
    bottomed:false,reboundUntil:0,pendingFixed:false});
  else if(ranged){
    const top=hallRangeTop(points),depth=boundedHallPoint(p,top,end);
    const anchor=boundedHallPoint(s.extreme,top,end);
    if(s.down){
      s.extreme=Math.max(depth,anchor);
      if(s.extreme-depth>=release){s.down=false;s.extreme=depth;}
    }else{
      s.extreme=Math.min(depth,anchor);
      const threshold=fixedRangeTrigger(points);
      const crossed=hasFixedRangeActuation(points)&&p>=threshold&&(s.at<threshold||s.pendingFixed);
      s.pendingFixed=cooling&&crossed;
      if(!cooling&&(crossed||depth-s.extreme>=press)){s.down=s.active=true;s.extreme=depth;s.taps++;}
    }
  }
  else if(!s.down) {
    s.extreme=Math.min(s.extreme,p);
    if(!cooling&&(s.active&&inWindow?p-s.extreme>=press:p>=act)){
      s.down=true;s.active=rt;s.extreme=p;s.taps++;s.bottomed=Boolean(match&&raw>=990);
    }
  } else if(!match||!suppressRebound(i,s,raw,p,match,now)) {
    s.extreme=Math.max(s.extreme,p);
    if(s.active&&inWindow?s.extreme-p>=release:p<=fixed){
      s.down=false;s.extreme=p;
    }
  }
  if(wasDown&&!s.down&&delay){
    s.releaseUntil=now+delay;
    settleHallInput(i,s,'releaseUntil',s.releaseUntil);
  }
  s.at=p;drawKey(i,p*1000/span,s.down,s.taps,raw);
}
function releaseSim(){
  for(let i=0;i<2;i++){
    sim[i]={taps:sim[i].taps||0};
    simulate(i,0);
  }
}
const keyTravel=key=>switchTravelUm(extended.data,key);
const fullHallKey=key=>metricHall(extended.data,key);
const hallUnit=key=>fullHallKey(key)?'full':millimeterTuning(extended.data,key)?'mm':'percent';
const metricKey=key=>hallUnit(key)!=='percent';
const hallMicronStep=key=>1000/keyTravel(key);
const hallInputPoint=(key,value)=>fullHallKey(key)?Math.round(value*1000)*hallMicronStep(key):
  metricKey(key)?hallPermille(keyTravel(key),value):10*Math.round(value);
const fixedHallMaximum=key=>fullHallKey(key)?Math.max(0,currentHallPoint(key,hallField.actuation)-hallMicronStep(key)):
  Math.min(940,currentHallPoint(key,hallField.actuation)-(metricKey(key)?1:10));
const primaryHallFields=[hallField.actuation,hallField.press,hallField.release];
const hallBounds=(key,field)=>fullHallKey(key)?[hallMicronStep(key),1000]:legacyHallBounds[field];
function putKeyTuning(key,field,point){
  const sayoMode=hallMode(extended.data,key)!=='range';
  if(sayoMode&&field===hallField.release&&point)point=Math.max(point,currentHallPoint(key,hallField.press));
  putHallPoint(key,field,point);
  if((sayoMode||fullHallKey(key))&&field===hallField.actuation&&currentHallPoint(key,hallField.fixed)>fixedHallMaximum(key))
    putHallPoint(key,hallField.fixed,fixedHallMaximum(key));
  if(sayoMode&&field===hallField.press){
    const release=currentHallPoint(key,hallField.release);
    if(release&&release<point)putHallPoint(key,hallField.release,point);
  }
  return point;
}
function tuning(field,value) {
  if(field===hallField.fixed&&value===null){
    for(const key of $('link').checked?[selected,1-selected]:[selected]){
      if(fullHallKey(key))setMetricHallValue(extended.data,key,field,automaticReleaseUm);
      else putHallPoint(key,field,0);
    }
    return;
  }
  value=putKeyTuning(selected,field,value);
  if(!$('link').checked)return;
  const other=1-selected;
  const metric=metricKey(selected);
  const equivalent=metric?hallInputPoint(other,hallMm(keyTravel(selected),value)):value;
  const [low,high]=field===hallField.fixed?[fullHallKey(other)?0:10,fixedHallMaximum(other)]:hallBounds(other,field);
  putKeyTuning(other,field,value?boundedHallPoint(equivalent,low,high):0);
}
function syncHallLink(){
  if(!$('link').checked)return;
  const metric=metricKey(selected),other=1-selected;
  if(metric&&!keyTravel(other)){
    $('link').checked=false;
    toast('Set total switch travel for both keys before linking millimeter tuning.');
    return;
  }
  changeHallUnits(cfg,extended.data,other,hallUnit(selected));
  const mode=hallMode(extended.data,selected);
  setHallMode(extended.data,other,mode);
  for(const field of primaryHallFields)tuning(field,currentHallPoint(selected,field));
  if(metric||mode!=='range')tuning(hallField.fixed,autoHallRelease(extended.data,selected)?null:currentHallPoint(selected,hallField.fixed));
}
function updateHallTravel(input,key){
  const value=input.value===''?0:Math.round(Number(input.value)*1000);
  if(input.validity.valid&&validSwitchTravelUm(value)){
    const wasMetric=metricKey(key);
    if(!changeSwitchTravel(cfg,extended.data,key,value))toast('Increase total travel or lower the saved Hall positions and distances first.');
    else if(!value&&wasMetric)$('link').checked=false;
    else if(value&&$('link').checked)syncHallLink();
  }else toast('Enter a total switch travel from 0.5 to 8 mm, or clear the field.');
  extended.draw();releaseSim();render();
}
$('hallUnits').onchange=()=>{
  const unit=$('hallUnits').value,metric=unit!=='percent';
  if(metric&&!keyTravel(selected)){
    toast('Enter the switch’s total travel before choosing millimeters.');
    $('hallTravel').focus();
  }else if(unit==='full'&&connected()&&extended.wireVersion<33){
    toast('Flash FriendsPad 1.43 or later to save full-travel millimeter tuning.');
  }else if(metric&&connected()&&extended.wireVersion<28){
    toast('Flash FriendsPad 1.38 or later to save millimeter tuning.');
  }else{
    changeHallUnits(cfg,extended.data,selected,unit);
    syncHallLink();
  }
  extended.draw();releaseSim();render();
};
$('hallTravel').onchange=()=>updateHallTravel($('hallTravel'),selected);
$('rtMode').onchange=()=>{
  const mode=$('rtMode').value;
  if(connected()&&mode==='sayo-range'&&extended.wireVersion<32){
    toast('Flash FriendsPad 1.42 or later to use Sayo range.');
  }else if(connected()&&mode==='global'&&extended.wireVersion<30){
    toast('Flash FriendsPad 1.40 or later to use Global rapid trigger.');
  }else{
    setHallMode(extended.data,selected,mode);
    putKeyTuning(selected,hallField.actuation,currentHallPoint(selected,hallField.actuation));
    putKeyTuning(selected,hallField.release,currentHallPoint(selected,hallField.release));
    syncHallLink();
  }
  extended.draw();releaseSim();render();
};
$('hallFixed').onchange=()=>{
  const value=$('hallFixed').value;
  if(fullHallKey(selected)&&value==='')tuning(hallField.fixed,null);
  else if(value!==''){
    const point=hallInputPoint(selected,+value);
    tuning(hallField.fixed,point?boundedHallPoint(point,fullHallKey(selected)?0:10,fixedHallMaximum(selected)):0);
  }
  releaseSim();render();
};
const sliders=[];
function slider(parent,id,name,min,max,offset,arrow='',ends='') {
  const el=document.createElement('div');
  el.innerHTML='<div class="label"><div>'+(arrow?'<i>'+icon(arrow)+'</i>':'')+
    '<label for="'+id+'">'+name+'</label></div><span class="number"><input id="'+id+'Num" aria-label="'+name+' percent" type="number" min="'+min+'" max="'+max+'" step="1"><em>%</em></span></div>'+
    '<input class="slider" type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="1">'+ends;
  $(parent).append(el);
  const range=$(id),box=$(id+'Num'),field=primaryHallFields[offset-1];
  const inMm=()=>offset!==9&&metricKey(selected);
  const set=value=>{
    if(offset===9)cfg[9]=value;
    else tuning(field,value);
    releaseSim(); render();
  };
  range.oninput=()=>set(+range.value*(offset===9?1:fullHallKey(selected)?hallMicronStep(selected):inMm()?1:10));
  box.onchange=()=>{
    if(box.value==='')return render();
    if(inMm())set(boundedHallPoint(hallInputPoint(selected,+box.value),...hallBounds(selected,field)));
    else set(boundedHallPoint(Math.round(+box.value),min,max)*(offset===9?1:10));
  };
  box.onkeydown=e=>{ if(e.key==='Enter')box.blur(); };
  sliders.push(()=>{
    const metric=inMm(),travel=metric?keyTravel(selected):0,full=metric&&fullHallKey(selected);
    const point=offset===9?cfg[9]:currentHallPoint(selected,field);
    const v=full?metricHallValue(extended.data,selected,field):offset===9||metric?point:point/10;
    const disabled=offset!==9 && !v;
    const unit=metric?'mm':'%';
    const low=full?1:metric?10*min:min,high=full?travel:metric?10*max:max;
    range.min=low;range.max=high;
    box.min=full?low/1000:metric?millimeterValue(travel,low):min;
    box.max=full?high/1000:metric?millimeterValue(travel,high):max;
    box.step=metric?'0.001':'1';
    box.setAttribute('aria-label',name+(metric?' in millimeters':' percent'));
    el.querySelector('em').textContent=unit;
    if(id==='actuation'){
      const [a,b]=el.querySelectorAll('.ends span');
      a.textContent=(metric?box.min+' mm':'5%')+' · Shallow';
      b.textContent=(metric?box.max+' mm':'95%')+' · Deep';
    }
    range.disabled=box.disabled=disabled;
    range.value=disabled?low:v;box.value=disabled?'':full?v/1000:metric?millimeterValue(travel,v):v;
    range.style.setProperty('--at',((+range.value-low)*100/(high-low))+'%');
    range.setAttribute('aria-valuetext',box.value+(metric?' millimeters':' percent'));
  });
}
slider('act','actuation','Actuation point',5,95,1,'','<div class="ends row"><span>5% · Shallow</span><span>95% · Deep</span></div>');
slider('deltas','release','Release',2,50,3,'up');
slider('deltas','repress','Re-press',2,50,2,'down');
slider('bright','brightness','Brightness',0,100,9,'','<div class="ends row"><span>Off</span><span>100%</span></div>');

for(let i=0;i<2;i++){
  const side=i?'Right':'Left';
  const row=document.createElement('div');
  row.className='meter';
  row.innerHTML='<button class="cap" id="cap'+i+'" data-press="'+i+'" aria-label="Hold '+side+' key"></button><div class="track" id="track'+i+'"><div class="fill" id="fill'+i+'"></div><b class="marker"></b><input type="range" id="pos'+i+'" min="0" max="1000" value="0" aria-label="'+side+' simulated travel"></div><output class="amount" id="pct'+i+'" aria-live="off">0%</output>';
  $('meters').append(row);
  $('pos'+i).oninput=()=>simulate(i,+$('pos'+i).value);
  const group=document.createElement('div');
  group.className='keychoice';group.id='group'+i;
  group.innerHTML='<button class="select" id="key'+i+'"><span class="keybox" id="box'+i+'"></span>'+side+' key</button><button class="edit" id="edit'+i+'" aria-label="Remap '+side+' key" title="Remap '+side.toLowerCase()+' key">'+icon('pen')+'</button>';
  $('keylist').append(group);
  $('key'+i).onclick=()=>{selected=i;render();};
  $('edit'+i).onclick=()=>{
    editingKey=i; selected=i; render(); releaseSim();
    $('bindtitle').textContent='Remap '+side.toLowerCase()+' key';
    $('choices').value=cfg[i*4]; $('bindhelp').textContent='';
    $('binding').showModal();
  };
}
$('assign').onclick=()=>{
  const v=Number($('choices').value), j=4*editingKey;
  if(cfg[4-j]===v)cfg[4-j]=cfg[j];
  cfg[j]=v; $('binding').close();render();
};
all('[data-select-key]').forEach(b=>b.onclick=()=>{
  selected=+b.dataset.selectKey;
  if(activeTab==='advanced'){$('advancedKey').value=selected;extended.draw();}
  else if(!keyViews.has(activeTab))tab('keys');
  render();
});
$('mapDial').onclick=()=>{
  tab('device');
  $('reverse').focus({preventScroll:true});
};
$('mapOled').onclick=()=>{
  tab('device');
  $('brightness').focus({preventScroll:true});
};
all('[data-press]').forEach(b=>{
  const i=+b.dataset.press;
  b.onpointerdown=e=>{ if(connected())return;b.setPointerCapture(e.pointerId); simulate(i,1000); };
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>simulate(i,0);
  b.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();simulate(i,1000);}};
  b.onkeyup=()=>simulate(i,0);
});
function keyboardEvent(e) {
  if($('binding').open){
    if(e.type==='keydown' && e.key!=='Escape' && e.key!=='Tab' && e.target!==$('choices') && e.key!=='Enter'){
      const code=codes.get(e.code);
      if(code){ e.preventDefault(); $('choices').value=code; $('bindhelp').textContent=''; }
      else $('bindhelp').textContent='Choose this key from the list if available.';
    }
    return;
  }
  const editingText=e.target.isContentEditable||e.target.closest('input:not([type=range]),select,textarea');
  if(connected()||document.querySelector('dialog[open]')||editingText)return;
  const id=codes.get(e.code), i=cfg[0]===id?0:cfg[4]===id?1:-1;
  if(i<0||e.defaultPrevented||(e.type==='keydown' && (e.ctrlKey||e.metaKey||e.altKey))) return;
  if(['Tab','Escape','Enter','Space'].includes(e.code)&&e.target.matches('button,input'))return;
  e.preventDefault();simulate(i,e.type==='keydown'?1000:0);
}
document.addEventListener('keydown',keyboardEvent);document.addEventListener('keyup',keyboardEvent);
window.addEventListener('blur',releaseSim);
$('link').onchange=()=>{
  syncHallLink();
  releaseSim();render();
};
$('rt').onchange=()=>{
  const enabled=$('rt').checked, fields=[hallField.press,hallField.release];
  if(!enabled){
    held[selected]=fields.map(field=>currentHallPoint(selected,field));
    if($('link').checked)held[1-selected]=fields.map(field=>currentHallPoint(1-selected,field));
  }
  for(const [index,field] of fields.entries())tuning(field,enabled?held[selected][index]:0);
  releaseSim();render();
};
$('flip').onchange=()=>{cfg[8]=+$('flip').checked;render();};
$('reverse').onchange=()=>{cfg[10]=+$('reverse').checked;render();};
all('[data-case]').forEach(b=>b.onclick=()=>{ cfg[11]=+b.dataset.case;render();});
all('[data-preset]').forEach(b=>b.onclick=()=>{
  cfg.splice(0,8,...presets[+b.dataset.preset]);
  for(let i=0;i<2;i++){
    clearMetricHall(extended.data,i);
    setMillimeterTuning(extended.data,i,false);
  }
  $('link').checked=false;releaseSim();render();tab('keys');toast('Tuning loaded. Try the keys before saving.');
});
function render(){
  const live=connected(), ed=cfg[11];
  document.body.classList.toggle('online',live);
  if(displayed!==ed){
    displayed=ed;document.body.dataset.edition=ed;
    $('model').textContent=editions[ed][0];$('owner').textContent=editions[ed][1];
    $('render').src=images[ed]; $('render').alt=editions[ed][0]+' two-key FriendsPad for '+editions[ed][1];
    $('oled-signature').textContent=['TMA','REBARY','ETWI_'][ed];
    all('[data-case]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.case===ed));
  }
  $('mode').querySelector('span').textContent=live?'Test mode':'Simulator';
  $('rail-state').textContent=live?'Connected / test mode':'Offline preview';
  $('hint').textContent=live?(calibrated()?'Output paused. Test both keys, then choose Play & disconnect.':'Calibrate both switches to enable keyboard input.'):
    'Hold '+bindings.get(cfg[0])+' or '+bindings.get(cfg[4])+', or drag the meters to simulate a press.';
  $('selectedTitle').textContent=selected?'K2 · Right key':'K1 · Left key';
  $('calinfo').textContent=live?(calibrated()?'Calibrated span in ADC counts · L '+Math.abs(cal[0]-cal[2])+' / R '+Math.abs(cal[1]-cal[3]):'Capture both endpoints to start.'):'Connect a pad for live 14-bit ADC readings.';
  $('version').textContent=live?'Firmware  '+link.version:'FriendsPad  /  '+configuratorVersion;
  for(let i=0;i<2;++i){
    const label=bindings.get(cfg[4*i]);
    $('box'+i).textContent=$('cap'+i).textContent=$('map'+i).textContent=label;
    document.querySelector('[data-select-key="'+i+'"]').setAttribute('aria-pressed',i===selected);
    $('group'+i).classList.toggle('selected',i===selected);
    $('key'+i).setAttribute('aria-pressed',i===selected);
    const points=hallTriggers(cfg,extended.data,i),marker=firstHallTrigger(points);
    $('track'+i).querySelector('.marker').hidden=!Number.isFinite(marker);
    if(Number.isFinite(marker))$('track'+i).style.setProperty('--act',marker*100/points.span+'%');
    $('pos'+i).step=fullHallKey(i)?'0.001':'1';
    $('pos'+i).disabled=live;
    if(!live)$('raw'+i).textContent='—';
  }
  all('[data-press]').forEach(el=>el.disabled=live);
  if(!live){
    $('raw2').textContent=$('dialpct').textContent=$('testDial').textContent='—';
    $('testLocks').textContent=$('testLockResult').textContent='—';
    $('addr').textContent='SSD1306';
    $('mapDial').style.removeProperty('--dial-angle');
  }
  const points=hallTriggers(cfg,extended.data,selected),rt=points.rt;
  $('rt').checked=rt; $('deltas').classList.toggle('off',!rt);
  const metric=metricKey(selected),travel=keyTravel(selected);
  const mode=hallMode(extended.data,selected);
  $('rtModeRow').hidden=!rt;
  $('rtMode').value=mode;
  $('hallUnits').value=hallUnit(selected);
  $('parameters').dataset.units=metric?'mm':'percent';
  $('hallTravel').value=travel?travel/1000:'';
  $('hallMetricHelp').hidden=!metric;
  $('hallFixedRow').hidden=$('hallFixedHelp').hidden=!(metric||(rt&&mode!=='range'));
  $('hallFixedUnit').textContent=metric?'mm':'%';
  const display=point=>metric?millimeterValue(travel,point):point/10;
  $('hallFixed').step=metric?'0.001':'1';
  $('hallFixed').value=fullHallKey(selected)&&autoHallRelease(extended.data,selected)?'':display(currentHallPoint(selected,hallField.fixed));
  $('hallFixedHelp').textContent=fullHallKey(selected)?'Clear the field for automatic release. 0 mm is a fixed release at the top.':'Enter 0 for automatic release.';
  $('hallFixed').max=display(fixedHallMaximum(selected));
  const reset=Math.max(points.rest,points.fixed);
  const resetText=display(reset*1000/points.span)+(metric?' mm':'% of the calibrated signal');
  $('rthint').textContent=points.global?'Global RT ends at '+resetText+'.':
    points.ranged?'Movement inside the window uses RT distances. Fixed reset at '+resetText+'.':
    rt?'Release on the way up. Re-press without returning to the top.':'Fixed reset at '+resetText+'.';
  $('flip').checked=!!cfg[8];$('reverse').checked=!!cfg[10];
  sliders.forEach(update=>update()); state();
  renderCurve();
  document.dispatchEvent(new Event('oled-settings'));
}
