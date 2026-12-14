function exportProfile() {
  const profile={format:'FriendsPad/1',settings:cfg};
  if(extended.include()){
    const length=usesScreenAreaProfile(extended.data)?EXT_BYTES:extended.data[RELEASE_DELAY_OFFSET]?RELEASE_DELAY_EXT_BYTES:
      usesMetricHallProfile(extended.data)?METRIC_HALL_EXT_BYTES:
      usesFineHallProfile(extended.data)?FINE_HALL_EXT_BYTES:usesHallTravelProfile(extended.data)?HALL_TRAVEL_EXT_BYTES:
      extended.data[1]===OLED_ANIMATED||usesTimedModes(extended.data)||usesKeyPatternProfile(extended.data)?TIMED_EXT_BYTES:
      usesLayerSocd(extended.data)?TIMED_OFFSET:
      usesDksOutputs(extended.data)?LAYER_SOCD_OFFSET:
      usesDksProfile(extended.data)?DKS_OUTPUT_OFFSET:
      usesRtMatch(extended.data)?MATCH_EXT_BYTES:
      usesFlowProfile(extended.data)||usesRegisterProfile(extended.data)?SCRIPT_EXT_BYTES:LEGACY_EXT_BYTES;
    profile.advanced=bytesHex(extended.data.subarray(0,length));
  }
  if(!equal(swatches,initialPalette))profile.palette=swatches;
  if(sequenceLabels.some(Boolean))profile.sequenceLabels=sequenceLabels;
  const blob=new Blob([JSON.stringify(profile,null,2)+'\n'],{type:'application/json'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
  a.download='FriendsPad-'+editions[cfg[11]][0]+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  toast(connected()?'Profile exported. Save to pad to keep changes on the board.':'Profile exported. Import it after connecting a pad.');
}
$('export').onclick=exportProfile;
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  const file=$('file').files[0]; if(!file)return;
  $('file').value='';
  try{
    if(file.size>8192)throw Error();
    const data=JSON.parse(await file.text());
    if(data.format!=='FriendsPad/1'||!valid(data.settings))throw Error();
    const extra=readProfileExtension(data.advanced);
    if(!validateExtension(extra))throw Error();
    if(data.palette!==undefined&&!validPalette(data.palette))throw Error();
    const names=data.sequenceLabels===undefined?unnamedSequences():data.sequenceLabels;
    if(!validSequenceLabels(names))throw Error();
    swatches=(data.palette||initialPalette).slice();drawPalette();
    cfg=data.settings.slice(); $('link').checked=false;
    replaceSequenceLabels(names);
    extended.replace(extra);
    releaseSim();render();tab('keys'); toast('Profile loaded. Sensor calibration is unchanged.');
  }catch{toast('Choose a valid FriendsPad v1 profile. Your settings are unchanged.');}
};
function installProfile(p,extra=extended.base,names=savedSequenceLabels) {
  cfg=p.values.slice();cal=p.cal.slice();base=cfg.slice();baseCal=cal.slice();applied=cfg.slice();
  extended.commit(extra);
  savedSequenceLabels=names.slice();
  replaceSequenceLabels(names);
  extended.replace(extra);
  showSayoDeviceOptions(sayoDeviceOptions);
  $('link').checked=false;held=[[80,80],[80,80]];
}
async function drop(current,msg){
  if(link!==current) return;
  clearTimeout(liveTimer);
  link=null;saving=false;
  lifetimeTaps=null;clearingTapCounts=false;
  scriptTestPreparing=false;scriptTestStatus=0;
  for(const el of all('dialog[open]'))el.close();
  cal=[0,0,0,0];baseCal=cal.slice();
  showSayoDeviceOptions(sayoDeviceOptions);
  releaseSim();render();notice(msg);
  $('connect').disabled=true;
  await current.close();
  if(!link)state();
}
async function handle(current,e){
  if(!current || current!==link)return;
  if(e instanceof DeviceError && !current.broken){
    if($('wizard').open)$('warning').textContent=e.message;else notice(e.message);
    return;
  }
  await drop(current,e.message||'USB connection ended. Reconnect the pad.');
}
async function readTapCounts(peer,reset=false){
  const fields=await peer.ask(reset?'COUNTS RESET':'COUNTS','COUNTS');
  if(fields.length!==2||fields.some(value=>!/^\d+$/.test(value)||Number(value)>0xffffffff))
    throw Error('The pad returned invalid tap counts.');
  return fields.map(Number);
}
$('resetTapCounts').onclick=()=>{
  const current=link;
  if(!current?.synced||!lifetimeTaps||clearingTapCounts||sequenceTestActive())return;
  confirmAction('Clear lifetime tap counts?','This resets both tap totals on the pad. Calibration and bindings are kept.','Clear counts',async()=>{
    if(link!==current)return;
    notice();clearingTapCounts=true;state();
    try{
      const totals=await readTapCounts(current,true);
      if(link!==current)return;
      lifetimeTaps=totals;
      screenRepaint();
      toast('Lifetime tap counts cleared.');
    }catch(e){await handle(current,e);}
    finally{if(link===current){clearingTapCounts=false;state();}}
  });
};
async function connect(){
  if(link||connecting||flashing||restartingDfu)return;
  notice();
  if(!window.isSecureContext || !navigator.serial){
    notice('Open this file in desktop Chrome, Edge, or Firefox 151+ with Web Serial enabled.');return;
  }
  connecting=true;
  state();
  let current;
  try{
    const port=await navigator.serial.requestPort({filters:[RA4M1_CDC]});
    releaseSim();
    current=new PadLink(port); link=current;
    const packet=await current.open();
    if(link!==current)return;
    const extra=await extended.get(current);
    const names=await getSequenceLabels(current);
    const totals=Number(current.version.split('.')[1])>=47?await readTapCounts(current):null;
    if(link!==current)return;
    installProfile(parseConfig(packet),extra,names);
    lifetimeTaps=totals;
    selected=0;
    latest=[0,0,0];
    current.synced=true;
    render();tab('keys');
    scheduleLive(current);
    if(!calibrated())startCalibration();else toast('Connected. Keyboard and volume output paused for testing.');
  }catch(e){
    let msg=e.message;
    if(e.name==='NotFoundError')msg='';
    if(e.name==='NetworkError')msg='Could not open the serial port. Close Serial Monitor and other configurator tabs, then reconnect.';
    if(e.name==='SecurityError'||e.name==='NotAllowedError'){
      msg='Serial access was blocked. Allow the browser’s serial permission for this page and try again.';
    }
    if(current)await drop(current,msg);else notice(msg);
  }finally{connecting=false;state();}
}
async function play(){
  const current=link;
  if(!current || !current.synced)return;
  current.synced=false;
  $('connect').disabled=true;
  try{
    await current.ask('PLAY');
    installProfile({values:base,cal:baseCal});
    const ready=calibrated();
    await drop(current,'');
    toast(ready?'Pad released. Let both keys return to rest, then play.':'Disconnected. Calibrate before playing.');
  }catch(e){await drop(current,e.message);}
}
$('connect').onclick=()=>{
  if(!link){
    if(dirty())confirmAction('Load settings from the pad?','Your simulator changes will be replaced. To keep a copy, cancel and choose Save profile first.','Connect pad',connect);
    else connect();
  }else if(dirty()){
    confirmAction('Leave without saving?','The pad will resume with its last saved settings and calibration.','Discard & leave',play);
  }else play();
};
navigator.serial?.addEventListener('disconnect',e=>{
  if(link&&e.target===link.port)drop(link,'USB disconnected. Reconnect the pad to load its saved settings.');
});
window.addEventListener('pagehide',()=>{
  clearTimeout(liveTimer);
  if(link){const current=link;link=null;current.close();}
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});

function readings(packet) {
  const d=packet.map(Number);
  if(![11,13,15,16].includes(d.length)||d.some(x=>!Number.isInteger(x)||x<0)||
    d.slice(0,3).some(x=>x>16383)||d.slice(3,5).some(x=>x>1000)||
    (d.length>=13&&((d[11]>7&&d[11]!==255)||d[12]>4))||d.slice(13,15).some(x=>x>MAX_SWITCH_TRAVEL_UM)||
    (d.length===16&&d[15]>4))
    throw Error('Invalid sensor data. Reconnect the pad.');
  latest=d.slice(0,3);
  for(let i=0;i<2;++i) {
    const span=cal[i+2]-cal[i];
    const rawDepth=span?Math.max(0,Math.min(1000,Math.trunc((d[i]-cal[i])*1000/span))):0;
    drawKey(i,d[3+i],!!d[5+i],d[7+i],d[3+i],rawDepth);
    showTestDepth(i,d.length>=15&&switchTravelUm(extended.staged,i)?d[13+i]:null);
    $('adc'+(i?'R':'L')).textContent=(i?'Right   ':'Left   ')+d[i];
  }
  for(let i=0;i<3;++i)$('raw'+i).textContent=latest[i];
  $('addr').textContent=d[9]?'SSD1306 · 0x'+d[9].toString(16).toUpperCase():'No OLED detected';
  $('dialpct').textContent=$('testDial').textContent=Math.round((cfg[10]?16383-d[2]:d[2])*100/16383)+'%';
  $('testLocks').textContent=d.length===11?'Requires firmware 1.5':d[11]===255?'Waiting for host report':
    keyboardLocks.map((name,index)=>name+' '+((d[11]&(1<<index))?'on':'off')).join(' · ');
  $('testLockResult').textContent=['—','Completed','Cancelled','Host state unavailable','Host did not confirm a change'][d[12]]||'—';
  $('mapDial').style.setProperty('--dial-angle',(d[2]/16383*280-140)+'deg');
  if(d.length===16)setSequenceTestStatus(d[15]);
}
async function apply(current,values) {
  if(equal(applied,values))return;
  await current.ask('SET '+values.join(' '));
  if(link===current)applied=values.slice();
}
let liveTimer;
function scheduleLive(current){
  if(link!==current||!current.synced)return;
  liveTimer=setTimeout(async()=>{
    if(link!==current||!current.synced)return;
    try{
      if(current.busy||saving||scriptTestPreparing)return;
      if(!sequenceTestActive()&&!equal(applied,cfg))await apply(current,cfg.slice());
      if(link!==current||!current.synced)return;
      const minor=Number(current.version.split('.')[1]);
      const op=minor>=31?'LIVE TEST':minor>=28?'LIVE HALL':minor>=5?'LIVE LOCKS':'LIVE';
      const data=await current.ask(op,'DATA');
      if(link===current)readings(data);
    }catch(e){await handle(current,e);}
    finally{scheduleLive(current);}
  },34);
}
$('reset').onclick=async()=>{
  const current=link;
  if(connected()){
    saving=true;state();
    try {
      const reply=await current.ask('UNDO','CFG');
      const extra=await extended.get(current);
      const names=await getSequenceLabels(current);
      if(link===current)installProfile(parseConfig(reply),extra,names);
    }catch(e){await handle(current,e);}
    finally{saving=false;}
  }else {
    cfg=base.slice();cal=baseCal.slice();extended.revert();replaceSequenceLabels(savedSequenceLabels);
    $('link').checked=false;releaseSim();
  }
  render();toast('Reverted to the loaded settings.');
};
$('save').onclick=async()=>{
  if(!connected())return exportProfile();
  if(!calibrated())return startCalibration();
  const current=link, snapshot=cfg.slice(), endpoints=cal.slice(), extra=extended.data.slice(), names=sequenceLabels.slice();
  const namesChanged=!equal(names,savedSequenceLabels);
  saving=true;state();notice();
  try{
    await current.chain;
    if(namesChanged&&!supportsSequenceLabels(current))throw new DeviceError('SEQUENCE_NAMES_UPDATE');
    await extended.prepare(current,extra);
    await apply(current,snapshot);
    const reply=parseConfig(await current.ask(namesChanged?'SAVE NAMES '+encodeSequenceLabels(names):'SAVE','CFG'));
    if(!equal(reply.values,snapshot)||!equal(reply.cal,endpoints))throw Error('The saved settings did not match. Reconnect to verify.');
    if(namesChanged&&!equal(await getSequenceLabels(current),names))throw Error('The saved sequence names did not match. Reconnect to verify.');
    if(link===current){
      base=snapshot;baseCal=endpoints;extended.commit(extra);
      savedSequenceLabels=names;
      toast('Saved on this pad. Choose Play & disconnect to use it.');
    }
  }catch(e){await handle(current,e);}
  finally{saving=false;state();}
};

let stage=0;
let calScope='';
function calibrationStep(n) {
  stage=n;
  $('warning').textContent='';
  $('wizard').querySelector('.caps').classList.toggle('down',n===1);
  $('calScope').disabled=!!n;
  const keys=calScope==='L'?'the left key':calScope==='R'?'the right key':'both keys';
  $('step').textContent=calScope==='zero'?'Release both keys':n?'2 / 2   ·   Hold '+keys+' down':'1 / 2   ·   Release '+keys;
  $('instructions').textContent=n?
    'Press '+keys+' all the way down. Hold steady and click Capture press with your mouse.':
    'Take your fingers off '+keys+' and wait for the readings to settle.';
  $('capture').textContent=calScope==='zero'?'Reset rest positions':n?'Capture press':'Capture rest';
}
function startCalibration(){
  if(sequenceTestActive()||scriptTestPreparing)return toast(messages.SCRIPT_TEST_BUSY);
  if(!connected())return confirmAction('Connect to calibrate','Calibration reads the two physical Hall sensors. Connecting loads the current settings from your pad. Save any simulator edits to a profile first.','Connect pad',connect);
  $('adcL').textContent='Left   '+latest[0]; $('adcR').textContent='Right   '+latest[1];
  calScope='';$('calScope').value='';
  $('calScopeRow').hidden=!calibrated()||!extended.supported;
  calibrationStep(0); $('wizard').showModal();
}
$('cal').onclick=$('cal2').onclick=startCalibration;
$('calScope').onchange=()=>{calScope=$('calScope').value;calibrationStep(0);};
$('cancel').onclick=async()=>{
  if($('capture').disabled)return;
  const current=link; $('wizard').close();
  if(current)try{await current.ask('CANCEL');}catch(e){await handle(current,e);}
};
$('wizard').oncancel=e=>{ e.preventDefault();$('cancel').click(); };
$('capture').onclick=async()=>{
  const current=link;
  if(!current||!current.synced)return;
  $('capture').disabled=true;$('warning').textContent='';
  try {
    if(!stage&&calScope!=='zero'){
      await current.ask('REST'+(calScope?' '+calScope:''));calibrationStep(1);
    }else{
      const reply=parseConfig(await current.ask(calScope==='zero'?'ZERO':'DOWN','CFG'));
      if(link!==current)return;
      cal=reply.cal.slice();$('wizard').close();render();
      toast('Calibration captured. Test both meters, then save to pad.');
    }
  }catch(e){ await handle(current,e); }
  finally{$('capture').disabled=false;}
};
$('factoryDraft').onclick=()=>confirmAction('Load defaults?','This replaces the open settings and custom assets. Any saved calibration stays with the pad.','Load defaults',()=>{
  cfg=[...presets[0],0,70,0,cfg[11]];
  extended.replace(extDefaults());
  $('link').checked=false;
  releaseSim();render();tab('keys');
  toast('Defaults loaded. Save to keep them.');
});
releaseSim();
tab('keys');
render();
