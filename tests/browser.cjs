const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {scriptJson,scriptPreview,threadBinary,keyControlBinary,keyControlPreview,hidBinary,hidPreview,backupFile,backupScriptPreview,keyBackupFile,timedShortcutBackupFile,multilingualBackupFile,
  optionsBackupFile,screenAreaBackupFile,azertyOptionsBackupFile,hallBackupFile,dksBackupFile,mixedDksBackupFile,deviceControlsBackupFile,socdPairsBackupFile,
  timedBackupFile,pictureBackupFile,keyPatternsBackupFile,memoryBackupFile,memoryPreview,
  timingBackupFile,timingPreview,addressBackupFile,addressPreview,transferBackupFile,transferPreviews,
  reportBackupFile,reportPreview,romBackupFile,keyboardBackupFile,layerPreview,hallDepthBackupFile,
  printBackupFile,printPreview,lightBackupFile,lightPreview,jogBinary,jogPreview,captureBinary,capturePreview,sayoMouseAxisBackupFile}=require('./sayo-files.cjs');
const [wasm,channel='chrome',out=process.cwd()]=process.argv.slice(2);
const url=pathToFileURL(path.resolve(__dirname,'../FriendsPad.html')).href;
const child=spawn(process.execPath,[path.join(__dirname,'run.cjs'),wasm,'interactive'],{stdio:['pipe','pipe','inherit']});
const queue=[],log=[];
createInterface({input:child.stdout}).on('line',s=>queue.shift()(s));
function peer(s) {
  log.push(s);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Test endpoint stopped responding')),3200);
    queue.push(r=>{clearTimeout(timer);resolve(r);});
    child.stdin.write(s+'\n');
  });
}
async function test() {
 const browser=await chromium.launch({channel,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true});
  p.setDefaultTimeout(4000);
  const errors=[];
  p.on('pageerror',e=>{console.error(e); errors.push(e);});
  p.on('request',r=>{ if(!r.url().startsWith('file:')&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))errors.push(r.url()); });
  const click=sel=>p.locator(sel).click(), text=sel=>p.locator(sel).textContent();
  const contains=(sel,s)=>p.waitForFunction(([q,t])=>document.querySelector(q).textContent.includes(t),[sel,s]);
  const shot=name=>p.screenshot({path:path.join(out,channel+'-'+name+'.png'),fullPage:true,timeout:15000});
  const set=async(sel,x)=>p.locator(sel).evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}));},x);
  await p.goto(url,{timeout:20000});
  assert(await p.evaluate(()=>isSecureContext && !!navigator.serial));
  await contains('#version','1.56.0');
  assert.deepEqual(await p.evaluate(async()=>{
    const legacy=extDefaults().subarray(0,LEGACY_EXT_BYTES);
    const model={...extended};
    let uploaded=0;
    const peer={version:'1.7.0',async ask(op){
      if(op==='XINFO')return ['1',String(LEGACY_EXT_BYTES)];
      if(op==='HIDINFO')return ['30','0'];
      const [command,offset,hex]=op.split(' ');
      if(command==='XGET')return [offset,bytesHex(legacy.subarray(Number(offset),Number(offset)+56))];
      if(command==='XBEGIN'){uploaded=0;return [];}
      if(command==='XPUT'){
        if(Number(offset)!==uploaded)throw Error('Incorrect legacy write offset');
        uploaded+=hex.length/2;return [];
      }
      if(command==='XEND')return [];
      throw Error('Unexpected legacy request');
    }};
    const received=await model.get(peer);
    const profile=readProfileExtension(bytesHex(legacy));
    if(!equal(received,profile))throw Error('Legacy read and file import diverged');
    received[0]=1;
    await model.prepare(peer,received);
    return {length:received.length,uploaded};
  }),{length:2520,uploaded:1436});
  await click('[data-tab=sequences]');
  await click('#recordSequence');
  await p.keyboard.down('ShiftRight');
  await p.keyboard.down('KeyA');
  await p.keyboard.down('KeyB');
  await p.keyboard.up('KeyA');
  await p.keyboard.up('KeyB');
  await p.keyboard.up('ShiftRight');
  const recordArea=await p.locator('#sequenceRecordPad').boundingBox();
  await p.mouse.move(recordArea.x+10,recordArea.y+20);
  await p.mouse.move(recordArea.x+45,recordArea.y+28,{steps:3});
  await p.mouse.down({button:'right'});
  await p.mouse.up({button:'right'});
  await p.mouse.wheel(0,120);
  await p.waitForFunction(()=>recording?.rows.includes('mouse-move 2 -3'));
  await click('#recordSequence');
  await contains('#sequenceRecordStatus','Input captured');
  const captured=await p.inputValue('#sequenceText');
  assert.match(captured,/^mode once\nmodifiers 32 0\n[\s\S]*down 4 0\n[\s\S]*down 5 0\n[\s\S]*up 4 0\n[\s\S]*up 5 0\n[\s\S]*modifiers 0 0/);
  assert.match(captured,/mouse-move 0 -?\d+/);
  assert.match(captured,/mouse-move 1 -?\d+/);
  assert.match(captured,/buttons 2 0\n[\s\S]*buttons 0 0\n[\s\S]*mouse-move 2 -3\nsleep 8\nexit$/);
  await p.evaluate(source=>parseSequence(source,validSequenceKey,mediaNames.length),captured);
  await click('#recordSequence');
  await p.keyboard.press('Escape');
  assert.equal(await p.inputValue('#sequenceText'),captured);
  await click('#recordSequence');
  await p.evaluate(()=>{
    const capture=document.getElementById('sequenceRecordPad');
    for(let i=0;i<60;i++)for(const type of ['keydown','keyup'])
      capture.dispatchEvent(new KeyboardEvent(type,{key:'c',code:'KeyC',bubbles:true}));
  });
  await contains('#sequenceRecordStatus','Step limit reached');
  const limitedCapture=await p.inputValue('#sequenceText');
  assert(limitedCapture.split('\n').length<=96);
  assert(limitedCapture.endsWith('sleep 8\nexit'));
  await p.locator('#sequenceText').fill('');
  await click('#sequenceCommands summary');
  await p.locator('#sequenceText').focus();
  await p.keyboard.press('z');await p.keyboard.press('x');
  assert.equal(await p.inputValue('#sequenceText'),'zx');
  await contains('#sequenceCommandStatus','Check sequence row 1');
  assert(await p.isDisabled('#sequenceInsert'));
  const commandsBefore=await p.evaluate(()=>bytesHex(extended.data));
  await p.locator('#sequenceText').fill('sleep 12\ngoto 4\nsleep 24\nexit');
  await p.selectOption('#sequenceRows',['0']);
  assert.equal(await p.inputValue('#sequenceCommandType'),'sleep');
  await p.locator('#sequenceOperands input').fill('15');
  await click('#sequenceUpdate');
  await p.selectOption('#sequenceCommandType','press-release');
  await p.locator('#sequenceOperands input').nth(0).fill('50');
  await p.locator('#sequenceOperands input').nth(1).fill('25');
  await click('#sequenceInsert');
  assert.equal(await p.inputValue('#sequenceText'),'sleep 15\ndown 4 50\nup 4 25\ngoto 6\nsleep 24\nexit');
  await click('#sequenceMoveUp');
  assert.equal(await p.inputValue('#sequenceText'),'down 4 50\nup 4 25\nsleep 15\ngoto 6\nsleep 24\nexit');
  await p.locator('#sequenceRows').press('Control+c');
  await contains('#sequenceCommandStatus','Copied commands');
  await p.selectOption('#sequenceRows',['2']);
  await click('#sequencePaste');
  await click('#sequencePasteCopy');
  const pasted='down 4 50\nup 4 25\nsleep 15\ndown 4 50\nup 4 25\ngoto 8\nsleep 24\nexit';
  assert.equal(await p.inputValue('#sequenceText'),pasted);
  await p.selectOption('#sequenceRows',['7']);
  await click('#sequenceDelete');await click('#proceed');
  await contains('#sequenceCommandStatus','jumps to a command outside');
  assert.equal(await p.inputValue('#sequenceText'),pasted);
  await p.selectOption('#sequenceRows',['4']);
  await click('#sequenceDelete');await click('#proceed');
  assert.match(await p.inputValue('#sequenceText'),/goto 7\nsleep 24\nexit$/);
  await p.selectOption('#sequenceRows',['3']);
  await click('#sequencePaste');
  await p.locator('#sequencePasteText').fill('down 5 25\nup 5 0');
  await click('#sequencePasteApply');
  assert.match(await p.inputValue('#sequenceText'),/down 5 25\nup 5 0\ngoto 9\nsleep 24\nexit$/);
  assert.equal(await p.evaluate(()=>bytesHex(extended.data)),commandsBefore);
  for(const width of [390,320]){
    await p.setViewportSize({width,height:844});
    assert(await p.locator('#sequenceCommands').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await p.setViewportSize({width:1366,height:768});
  await shot('command-editor');
  await click('#sequenceCommands summary');
  await p.locator('#sequenceLabel').fill('音量 ↓');
  await p.locator('#sequenceLabel').press('Tab');
  assert.equal(await p.locator('#sequenceSlot option[value="0"]').textContent(),'1 · 音量 ↓');
  await click('[data-tab=profiles]');
  const nameDownload=p.waitForEvent('download');
  await click('#save');
  const namesProfile=fs.readFileSync(await(await nameDownload).path());
  assert.deepEqual(JSON.parse(namesProfile.toString()).sequenceLabels,['音量 ↓','','','']);
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Named profile.json',mimeType:'application/json',buffer:namesProfile});
  await contains('#toast','Profile loaded');
  assert.equal(await p.locator('#sequenceSlot option[value="0"]').textContent(),'1 · 音量 ↓');
  await click('#reset');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  await click('#sequences details:has(#sayoSource) summary');
  await p.locator('#sayoFile').setInputFiles({name:'Chain.sayobak',mimeType:'application/octet-stream',buffer:transferBackupFile});
  await contains('#toast','Choose a script or saved text');
  await p.selectOption('#sayoBackupItem',{value:'0'});
  await click('#translateSayo');
  await contains('#toast','import slots 1, 2, 3');
  const beforeSequenceBackup=await p.evaluate(()=>bytesHex(extended.data));
  await click('#sequenceBackupControls summary');
  const sequenceDownload=p.waitForEvent('download');
  await click('#sequenceBackupExport');
  const sequenceFile=await sequenceDownload;
  assert.match(sequenceFile.suggestedFilename(),/\.fpseq\.json$/);
  const portable=fs.readFileSync(await sequenceFile.path());
  const packaged=JSON.parse(portable);
  assert.equal(packaged.format,'FriendsPad/Sequence/1');
  assert.deepEqual(packaged.programs.map(entry=>entry.slot),[0,1,2]);
  assert.equal(await p.evaluate(()=>bytesHex(extended.data)),beforeSequenceBackup);
  await p.selectOption('#sequenceSlot',{value:'2'});
  await p.locator('#sequenceBackupFile').setInputFiles({name:'Shared.fpseq.json',mimeType:'application/json',buffer:portable});
  await contains('#sequenceBackupPreview','Slots to restore 3');
  assert.match(await p.inputValue('#sequenceText'),/jump-sequence 1/);
  assert.equal(await p.evaluate(()=>bytesHex(extended.data)),beforeSequenceBackup);
  await click('#applySequence');
  assert.equal(await p.inputValue('#sequenceLabel'),packaged.programs[0].name);
  assert.match(await p.inputValue('#sequenceText'),/jump-sequence 1/);
  const appliedBackup=await p.evaluate(()=>bytesHex(extended.data));
  packaged.programs.pop();
  await p.locator('#sequenceBackupFile').setInputFiles({name:'Incomplete.fpseq.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(packaged))});
  await contains('#toast','missing sequence slot');
  assert.equal(await p.evaluate(()=>bytesHex(extended.data)),appliedBackup);
  await click('#sequenceBackupControls summary');
  await click('#sequences details:has(#sayoSource) summary');
  await click('#reset');
  await p.selectOption('#sequenceSlot',{value:'0'});
  await click('[data-tab=keys]');
  await shot('start');
  await click('[data-tab=lighting]');
  await p.selectOption('#lightMode','3');
  const interval=p.locator('[data-ext="1395"]');
  await interval.fill('4');
  await interval.press('Tab');
  await click('[data-tab=profiles]');
  const optionsFile={name:'Sayo device options.sayobak',mimeType:'application/octet-stream',buffer:optionsBackupFile};
  const beforeOptions=await p.evaluate(()=>bytesHex(extended.data));
  await p.locator('#sayoBindingFile').setInputFiles(optionsFile);
  await contains('#sayoOptionPreview','Relative mouse · Off');
  assert(await p.locator('#sayoBindingRows').isHidden());
  assert.deepEqual(await p.locator('#sayoOptionPreview li').allTextContents(),[
    'Media controls · Off','Relative mouse · Off','Gamepad · On','Absolute pointer · On',
    'Windows Dial · Off','500 ms startup delay · On','Onboard RGB LED · Off','Release delay · 9 ms'
  ]);
  await contains('#sayoPollingNote','8000 Hz. FriendsPad uses 1000 Hz');
  assert.equal(await p.evaluate(()=>bytesHex(extended.data)),beforeOptions);
  await p.locator('#sayoBindingFile').setInputFiles({...optionsFile,buffer:optionsBackupFile.subarray(0,-1)});
  await contains('#toast','Truncated Sayo backup record');
  await click('#applySayoOptions');
  assert(await p.locator('#lighting').isVisible());
  assert.equal(await p.inputValue('#lightMode'),'0');
  assert.equal(await interval.inputValue(),'4');
  const releaseDelay=p.locator('#releaseDelay');
  assert.equal(await releaseDelay.inputValue(),'9');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:33,wireBytes:METRIC_HALL_EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.43.0'},extended.data);}
    catch(error){return error.code;}
  }),'RELEASE_DELAY_UPDATE');
  await releaseDelay.fill('150');
  await releaseDelay.press('Tab');
  await click('[data-tab=keys]');
  const bounce=await p.evaluate(()=>{
    simulate(0,400);
    simulate(0,0);
    const released=document.querySelector('#test0').textContent;
    simulate(0,400);
    return [released,document.querySelector('#test0').textContent];
  });
  assert.deepEqual(bounce,['Released','Released']);
  await contains('#test0','Pressed');
  assert.equal(await p.evaluate(()=>configuredHid(extended.data)),24);
  assert(await p.locator('#usbStartupDelay').isChecked());
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({...optionsFile,buffer:azertyOptionsBackupFile});
  await contains('#sayoOptionPreview','Keyboard layout · French (Legacy, AZERTY)');
  await click('#applySayoOptions');
  assert.deepEqual(await p.locator('[data-text-layout]').evaluateAll(inputs=>inputs.map(input=>input.value)),['1','1','1']);
  assert.equal(await releaseDelay.inputValue(),'9');
  const debounceExport=p.waitForEvent('download');
  await click('#save');
  const debounceProfile=fs.readFileSync(await(await debounceExport).path());
  assert.equal(JSON.parse(debounceProfile).advanced.slice(-8),'09000000');
  assert.equal(JSON.parse(debounceProfile).advanced.length,2512*2);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:24,wireBytes:EXT_BYTES,staged:extDefaults()};
    const compatible=extended.data.slice();
    compatible[RELEASE_DELAY_OFFSET]=0;
    try{await older.prepare({version:'1.34.0'},compatible);}
    catch(error){return error.code;}
  }),'TEXT_LAYOUT_UPDATE');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({...optionsFile,buffer:screenAreaBackupFile});
  await contains('#sayoOptionPreview','Screen area · 1280 px left, 720 px up, 1600 px right, 2560 px down');
  await click('#applySayoOptions');
  const readArea=()=>p.locator('[data-screen-area]').evaluateAll(inputs=>inputs.map(input=>Number(input.value)));
  assert.deepEqual(await readArea(),[1280,720,1600,2560]);
  await p.locator('#screenAreaRight').fill('2560');
  await p.locator('#screenAreaRight').press('Tab');
  const areaExport=p.waitForEvent('download');
  await click('#save');
  const areaProfile=fs.readFileSync(await(await areaExport).path());
  assert.equal(JSON.parse(areaProfile).advanced.slice(-16),'0005d002000a000a');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:34,wireBytes:RELEASE_DELAY_EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.44.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCREEN_AREA_UPDATE');
  await p.locator('#file').setInputFiles({name:'Debounce.json',mimeType:'application/json',buffer:debounceProfile});
  await p.waitForFunction(()=>document.querySelector('#screenAreaRight').value==='1920');
  assert.deepEqual(await readArea(),[0,0,1920,1080]);
  await p.locator('#file').setInputFiles({name:'Screen area.json',mimeType:'application/json',buffer:areaProfile});
  await p.waitForFunction(()=>document.querySelector('#screenAreaRight').value==='2560');
  assert.deepEqual(await readArea(),[1280,720,2560,2560]);
  assert.equal(await p.evaluate(()=>Array.from({length:95},(_,index)=>textStrokes(String.fromCharCode(32+index),true)).length),95);
  assert.deepEqual(await p.evaluate(()=>Array.from('Az09,@€<>~`ê',ch=>textStrokes(ch,true))),[
    [[20,2]],[[26,0]],[[39,2]],[[38,2]],[[16,0]],[[39,64]],[[8,64]],[[100,0]],[[100,2]],[[31,64],[44,0]],[[36,64],[44,0]],[[47,0],[8,0]]
  ]);
  await click('[data-tab=sequences]');
  await p.locator('#shortText').fill('ça <z>.');
  await click('#typeText');
  await contains('#toast','Sequence is ready');
  assert.equal(await p.inputValue('#sequenceText'),
    '38 0 20\n20 0 20\n44 0 20\ndown 100 20\nup 100 12\n26 0 20\nmodifiers 2 0\ndown 100 20\nup 100 12\nmodifiers 0 0\n54 2 20');
  await p.selectOption('#sequenceTextLayout','0');
  assert.equal(await p.inputValue('#usbTextLayout'),'0');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Multilingual key backup.sayobak',mimeType:'application/octet-stream',buffer:multilingualBackupFile});
  await contains('#sayoLeftBinding','Text 2 · GB18030');
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'4');
  const gbkSlot=await p.inputValue('#seqRow select');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:gbkSlot});
  assert.equal(await p.inputValue('#sequenceText'),'mode once\ngbk 0041\ngbk D6D0\ngbk CEC4\n40 0 20');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo Hall tuning.sayobak',
    mimeType:'application/octet-stream',buffer:hallBackupFile});
  await contains('#toast','Choose Hall tuning to preview');
  assert(await p.locator('#sayoBindingRows').isHidden());
  assert(await p.locator('#sayoOptionRows').isHidden());
  assert(await p.locator('#applySayoHall').isDisabled());
  assert(await p.locator('#sayoHallPrecise').isChecked());
  await p.selectOption('#sayoLeftHall','1');
  await p.selectOption('#sayoRightHall','0');
  await contains('#sayoHallPreview','Fixed release 0.650 mm');
  assert.deepEqual(await p.evaluate(()=>{
    const mapped=planSayoHall(cfg,extended.data,[sayoHallChoices[0]],true,true,true);
    return [millimeterTuning(mapped.draft,0),millimeterValue(4000,hallPoint(mapped.settings,mapped.draft,0,hallField.fixed))];
  }),[true,0.652]);
  await click('#applySayoHall');
  assert.equal(await p.inputValue('#hallUnits'),'full');
  assert.equal(await p.inputValue('#actuationNum'),'0.7');
  await p.setViewportSize({width:390,height:844});
  assert(await p.locator('#parameters').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await p.setViewportSize({width:1366,height:768});
  await click('#key1');
  assert.equal(await p.inputValue('#actuationNum'),'1.35');
  assert.equal(await p.inputValue('#hallFixed'),'0.65');
  await set('#pos1',337);await contains('#test1','Released');
  await set('#pos1',338);await contains('#test1','Pressed');
  await set('#pos1',164);await contains('#test1','Pressed');
  await set('#pos1',162.5);await contains('#test1','Released');
  await p.fill('#actuationNum','0.601');
  await p.locator('#actuationNum').blur();
  assert.equal(await p.inputValue('#hallFixed'),'0.6');
  await p.fill('#hallFixed','0');await p.locator('#hallFixed').blur();
  assert.equal(await p.inputValue('#hallFixed'),'0');
  assert.equal(await p.evaluate(()=>autoHallRelease(extended.data,1)),false);
  await p.fill('#hallFixed','');await p.locator('#hallFixed').blur();
  assert.equal(await p.evaluate(()=>autoHallRelease(extended.data,1)),true);
  await click('#key0');
  await p.locator('#link').check();
  await p.fill('#actuationNum','0.749');
  await p.locator('#actuationNum').blur();
  assert.equal(await p.inputValue('#actuationNum'),'0.749');
  await click('#key1');
  assert.equal(await p.inputValue('#actuationNum'),'0.749');
  assert.equal(await p.inputValue('#rtMode'),'sayo-range');
  assert.equal(await p.locator('#track1').evaluate(el=>el.style.getPropertyValue('--act')),'12.25%');
  await set('#pos1',122);await contains('#test1','Released');
  await set('#pos1',123);await contains('#test1','Pressed');
  const metricDownload=p.waitForEvent('download');
  await click('#save');
  const metricProfile=fs.readFileSync(await(await metricDownload).path());
  assert.equal(JSON.parse(metricProfile).advanced.length,2508*2);
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Metric tuning.json',mimeType:'application/json',buffer:metricProfile});
  await contains('#toast','Profile loaded');
  await click('#key1');
  assert.equal(await p.inputValue('#hallUnits'),'full');
  assert.equal(await p.inputValue('#actuationNum'),'0.749');
  assert.equal(await p.inputValue('#rtMode'),'sayo-range');
  assert.equal(await p.evaluate(async()=>{
    const old={...extended,supported:true,wireVersion:32,wireBytes:FINE_HALL_EXT_BYTES,staged:extDefaults()};
    const legacy=extended.data.slice();
    for(let i=0;i<2;i++)setHallMode(legacy,i,'range');
    try{await old.prepare({version:'1.42.0'},legacy);}
    catch(error){return error.code;}
  }),'METRIC_HALL_UPDATE');
  assert.deepEqual(await p.evaluate(()=>{
    const choice={...sayoHallChoices[3],actuation:3999,reset:0,repress:1,release:3};
    const plan=planSayoHall(cfg,extended.data,[choice],true,true,true,true);
    return [validateExtension(plan.draft),valid(plan.settings),...Object.values(hallField)
      .map(field=>metricHallValue(plan.draft,0,field))];
  }),[true,true,3999,0,1,3,0,0,4000]);
  assert.deepEqual(await p.evaluate(()=>{
    const settings=[...presets[0],0,70,0,0],profile=extDefaults(),otherKey=settings.slice(4);
    const offset=analogOffset(0),fields=Object.values(hallField);
    const points=()=>fields.map(field=>metricHallValue(profile,0,field));
    const missing=changeHallUnits(settings,profile,0,'full');
    changeSwitchTravel(settings,profile,0,4000);
    settings[1]=5;settings[2]=settings[3]=0;
    profile[offset]=0;profile[offset+2]=rangedRtFlag;setHallCurve(profile,0,2);
    setFineHallWord(profile,0,fineHallEnabled|11|(1<<(4*hallField.press))|
      (11<<(4*hallField.rest))|(11<<(4*hallField.start))|(4<<(4*hallField.end)));
    const before=validateExtension(profile)&&!hallTriggers(settings,profile,0).rt;
    changeHallUnits(settings,profile,0,'full');
    const converted=points();
    changeSwitchTravel(settings,profile,0,5000);
    const follows=points();
    setHallPoint(settings,profile,0,hallField.end,740);
    changeSwitchTravel(settings,profile,0,6000);
    const still=points(),rejected=!changeSwitchTravel(settings,profile,0,3000)&&
      !changeSwitchTravel(settings,profile,0,499)&&switchTravelUm(profile,0)===6000&&equal(still,points());
    setHallPoint(settings,profile,0,hallField.fixed,0);
    changeHallUnits(settings,profile,0,'mm');
    const explicitFine=!autoHallRelease(profile,0)&&hallPoint(settings,profile,0,hallField.fixed)===5;
    changeHallUnits(settings,profile,0,'full');
    setHallPoint(settings,profile,0,hallField.fixed,0);
    changeSwitchTravel(settings,profile,0,0);
    const cleared=!metricHall(profile,0)&&!millimeterTuning(profile,0)&&!switchTravelUm(profile,0)&&
      !autoHallRelease(profile,0)&&profile[offset+1]===1;
    changeSwitchTravel(settings,profile,0,4000);
    changeHallUnits(settings,profile,0,'full');
    setHallPoint(settings,profile,0,hallField.actuation,999.75);
    setHallPoint(settings,profile,0,hallField.fixed,999.5);
    changeHallUnits(settings,profile,0,'mm');
    const capped=profile[offset+1]===94&&validateExtension(profile)&&valid(settings);
    return {missing,before,converted,follows,still,rejected,explicitFine,cleared,capped,
      otherKey:equal(otherKey,settings.slice(4))&&!switchTravelUm(profile,1),mode:hallMode(profile,0),curve:profile[offset+4]};
  }),{missing:false,before:true,converted:[200,65535,0,0,0,0,4000],follows:[200,65535,0,0,0,0,5000],
    still:[200,65535,0,0,0,0,3700],rejected:true,explicitFine:true,cleared:true,capped:true,
    otherKey:true,mode:'sayo-range',curve:2});
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoHallPrecise').uncheck();
  await p.selectOption('#sayoLeftHall','3');
  await contains('#sayoHallPreview','Global RT ends at 18%');
  await contains('#sayoHallPreview','rt re-press limited to 2%');
  assert.deepEqual(await p.evaluate(()=>{
    const {draft,preview}=planSayoHall(cfg,extended.data,[sayoHallChoices[3]],false,false);
    return [globalRapidTrigger(draft,0),draft[analogOffset(0)],preview[0].limits.some(note=>note.includes('Flash FriendsPad 1.40'))];
  }),[false,12,true]);
  await p.selectOption('#sayoLeftHall','1');
  await p.selectOption('#sayoRightHall','0');
  await contains('#sayoHallPreview','RT start 0.490 mm → 14%');
  await contains('#sayoHallPreview','Fixed release 0.650 mm → 16%');
  await contains('#sayoHallPreview','Total travel 3.500 mm');
  assert.equal(await p.inputValue('#actuation'),'25');
  await click('#applySayoHall');
  assert(await p.locator('#keys').isVisible());
  assert.equal(await p.inputValue('#actuation'),'20');
  assert.equal(await p.inputValue('#repress'),'4');
  assert.equal(await p.inputValue('#release'),'6');
  assert.equal(await p.inputValue('#rtMode'),'sayo-range');
  assert.deepEqual(await p.evaluate(()=>Array.from(extended.data.slice(8,20))),[3,10,142,78,0,3,3,16,3,100,0,3]);
  assert.equal(await p.locator('#track0').evaluate(el=>el.style.getPropertyValue('--act')),'18%');
  await set('#pos0',179);await contains('#test0','Released');
  await set('#pos0',180);await contains('#test0','Pressed');
  await set('#pos0',300);
  await set('#pos0',241);await contains('#test0','Pressed');
  await set('#pos0',240);await contains('#test0','Released');
  await set('#pos0',280);await contains('#test0','Pressed');
  await set('#pos0',100);await contains('#test0','Released');
  assert.deepEqual(await p.evaluate(()=>{
    const source={...sayoHallChoices[1],start:175,end:1050};
    const current=planSayoHall(cfg,extended.data,[source],false,true,true);
    const legacy=planSayoHall(cfg,extended.data,[source],false,true,false);
    return [rangedRapidTrigger(current.draft,0),hallPoint(null,current.draft,0,hallField.end),
      rangedRapidTrigger(legacy.draft,0),hallPoint(null,legacy.draft,0,hallField.end)];
  }),[true,300,false,600]);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:31,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.41.0'},extended.data);}
    catch(e){return e.code;}
  }),'RANGED_RT_UPDATE');
  await click('#key1');
  assert.equal(await p.inputValue('#actuation'),'34');
  assert(!await p.locator('#rt').isChecked());
  await contains('#rthint','Fixed reset at 16%');
  await set('#pos1',350);await contains('#test1','Pressed');
  await set('#pos1',170);await contains('#test1','Pressed');
  await set('#pos1',160);await contains('#test1','Released');
  assert.deepEqual(await p.evaluate(()=>[switchTravelUm(extended.data,0),switchTravelUm(extended.data,1)]),[3500,4000]);
  await contains('#testDepth1','0.640 mm travel');
  assert.equal(await text('#box0'),'Z');
  assert.equal(await text('#box1'),'X');
  await click('[data-tab=profiles]');
  await p.selectOption('#sayoLeftHall','2');
  await p.selectOption('#sayoRightHall','');
  await contains('#sayoHallPreview','RT Match 2.813 ms');
  await click('#applySayoHall');
  assert.equal(await p.inputValue('#rtMode'),'global');
  assert.equal(await p.inputValue('#hallFixed'),'5');
  await set('#repress',8);
  assert.equal(await p.inputValue('#release'),'8');
  await set('#release',4);
  assert.equal(await p.inputValue('#release'),'8');
  await set('#repress',3);
  await set('#release',5);
  await click('#showCurve');
  await p.selectOption('#curveSelect','1');
  assert(await p.evaluate(()=>globalRapidTrigger(extended.data,0)&&hallCurveForKey(extended.data,0)===1));
  await p.selectOption('#curveSelect','0');
  await click('#showParams');
  await p.fill('#hallFixed','18');
  await p.locator('#hallFixed').blur();
  await contains('#rthint','Global RT ends at 18%');
  await set('#pos0',299);await contains('#test0','Released');
  await set('#pos0',300);await contains('#test0','Pressed');
  await set('#pos0',250);await contains('#test0','Released');
  await set('#pos0',280);await contains('#test0','Pressed');
  await set('#pos0',180);await contains('#test0','Released');
  await set('#pos0',299);await contains('#test0','Released');
  await set('#pos0',300);await contains('#test0','Pressed');
  await p.fill('#hallFixed','5');
  await p.locator('#hallFixed').blur();
  assert.deepEqual(await p.evaluate(async()=>{
    const data=extended.data.slice();
    setSwitchTravelUm(data,0,0);setSwitchTravelUm(data,1,0);
    const prior={...extended,supported:true,wireVersion:29,wireBytes:EXT_BYTES,staged:extDefaults()};
    let globalError;
    try{await prior.prepare({version:'1.39.0'},data);}
    catch(e){globalError=e.code;}
    setGlobalRapidTrigger(data,0,false);
    const older={...extended,supported:true,wireVersion:5,wireBytes:SCRIPT_EXT_BYTES,staged:extDefaults()};
    let versionError;
    try{await older.prepare({version:'1.11.0'},data);}
    catch(e){versionError=e.code;}
    const legacy=readProfileExtension(bytesHex(data.subarray(0,SCRIPT_EXT_BYTES)));
    const imported=readProfileExtension(bytesHex(data));
    const start=performance.now();
    simulate(0,0,start);
    simulate(0,1000,start+.25);
    simulate(0,920,start+.5);
    const held=sim[0].down;
    simulate(0,915,start+3.5);
    const rebased=sim[0].extreme;
    simulate(0,865,start+3.75);
    const released=!sim[0].down;
    simulate(0,0,start+4);
    return [globalError,versionError,rtMatchUs(legacy,0),rtMatchUs(imported,0),held,rebased,released];
  }),['GLOBAL_RT_UPDATE','RT_MATCH_UPDATE',0,2813,true,915,true]);
  await click('[data-tab=advanced]');
  await p.selectOption('#advancedKey','0');
  assert(await p.locator('#fullStroke').isChecked());
  assert(await p.locator('#fullStroke').isDisabled());
  assert.equal(await p.inputValue('#rtMatchTime'),'2.813');
  await click('[data-tab=keys]');
  await p.selectOption('#rtMode','range');
  await click('[data-tab=advanced]');
  await p.locator('#fullStroke').uncheck();
  assert.equal(await p.inputValue('[data-hall="3"]'),'95');
  await p.locator('#fullStroke').check();
  assert.equal(await p.inputValue('[data-hall="3"]'),'100');
  await p.fill('#hallSampleCount','40');
  await p.locator('#hallSampleCount').blur();
  await contains('#hallSampleHint','2.5 ms');
  await p.fill('#hallSmoothing','6');
  await p.locator('#hallSmoothing').blur();
  await p.selectOption('#responseCurve','2');
  assert.deepEqual(await p.evaluate(()=>[
    hallSamples(extended.data,0),hallSmoothing(extended.data,0),hallCurveForKey(extended.data,0),
    hallSamples(extended.data,1),validateExtension(extended.data)
  ]),[40,6,2,0,true]);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:30,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.40.0'},extended.data);}
    catch(e){return e.code;}
  }),'HALL_SAMPLING_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo dynamic keystrokes.sayobak',
    mimeType:'application/octet-stream',buffer:dksBackupFile});
  await contains('#toast','Choose Hall tuning to preview');
  await p.selectOption('#sayoBindingLayer','1');
  await p.selectOption('#sayoLeftBinding','0');
  await contains('#sayoBindingPreview','Dynamic keystrokes · 25% / 75%');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'19');
  assert.equal(await p.inputValue('#dksShallow'),'25');
  assert.equal(await p.inputValue('#dksDeep'),'75');
  assert.equal(await p.getByLabel('Chord 1',{exact:true}).inputValue(),'Left Ctrl + A + B');
  assert.equal(await p.getByLabel('Chord 1 shallow down',{exact:true}).inputValue(),'3');
  assert.equal(await p.getByLabel('Chord 1 deep up',{exact:true}).inputValue(),'2');
  assert.equal(await p.getByLabel('Chord 4 shallow up',{exact:true}).inputValue(),'1');
  const chord=p.getByLabel('Chord 2',{exact:true});
  await chord.fill('Left Shift + F');await chord.press('Tab');
  assert.equal(await chord.inputValue(),'Left Shift + F');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:6,wireBytes:MATCH_EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.12.0'},extended.data);}
    catch(e){return e.code;}
  }),'DKS_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo mixed DKS.sayobak',
    mimeType:'application/octet-stream',buffer:mixedDksBackupFile});
  await contains('#toast','Choose Hall tuning to preview');
  await p.selectOption('#sayoBindingLayer','0');
  await p.selectOption('#sayoRightBinding','0');
  await click('#applySayoBindings');
  assert.equal(await p.getByLabel('Row 1 output',{exact:true}).inputValue(),'3');
  assert.equal(await p.getByLabel('Row 1 mouse Y',{exact:true}).inputValue(),'-6');
  assert.equal(await p.getByLabel('Row 2 media control',{exact:true}).inputValue(),'1');
  assert.equal(await p.getByLabel('Row 3 gamepad button',{exact:true}).inputValue(),'128');
  assert.equal(await p.getByLabel('Row 4 sequence',{exact:true}).inputValue(),'0');
  assert.equal(await p.getByLabel('Row 4 parameter V1',{exact:true}).inputValue(),'31');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:7,wireBytes:DKS_OUTPUT_OFFSET,staged:extDefaults()};
    try{await older.prepare({version:'1.13.0'},extended.data);}
    catch(e){return e.code;}
  }),'DKS_OUTPUT_UPDATE');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot','0');
  assert.match(await p.inputValue('#sequenceText'),/reload-parameter V0\ndown-reg V0\nsleep-reg V1/);
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo device controls.sayobak',
    mimeType:'application/octet-stream',buffer:deviceControlsBackupFile});
  const unavailableCommand=p.locator('#sayoLeftBinding option[value="3"]');
  await unavailableCommand.waitFor({state:'attached'});
  assert(await unavailableCommand.evaluate(el=>el.disabled&&el.textContent.includes('Sayo device command 4')));
  await p.selectOption('#sayoBindingLayer','0');
  await p.selectOption('#sayoLeftBinding','0');
  await p.selectOption('#sayoRightBinding','2');
  await contains('#sayoBindingPreview','Toggle SOCD');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'20');
  assert.equal(await text('#actionCodeLabel'),'Command');
  assert.equal(await p.inputValue('#actionCode'),'252');
  await p.selectOption('#actionCode','17');
  assert.equal(await p.inputValue('#actionCode'),'17');
  await p.selectOption('#advancedKey','1');
  assert.equal(await p.inputValue('#actionMode'),'19');
  assert.equal(await p.getByLabel('Row 2 device command',{exact:true}).inputValue(),'16');
  assert.equal(await p.getByLabel('Row 4 device command',{exact:true}).inputValue(),'2');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:8,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.14.0'},extended.data);}
    catch(e){return e.code;}
  }),'DEVICE_CONTROL_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo SOCD pairs.sayobak',
    mimeType:'application/octet-stream',buffer:socdPairsBackupFile});
  await p.locator('#sayoSocdRows').waitFor();
  assert.equal(await p.locator('#sayoSocdPair option').count(),3);
  await p.selectOption('#sayoSocdPair','0');
  await p.selectOption('#sayoSocdLayer','1');
  await contains('#sayoSocdPreview','Left priority');
  await p.locator('#sayoSocdSwap').check();
  await contains('#sayoSocdPreview','Right priority');
  await contains('#sayoSocdPreview','last 1.4% / 1.2%');
  await click('#applySayoSocd');
  assert.equal(await p.inputValue('#actionLayer'),'1');
  assert.equal(await p.inputValue('#actionCode'),'7');
  assert.equal(await p.inputValue('#socd'),'0');
  assert.equal(await p.inputValue('#socdLayerMode'),'5');
  assert.equal(await p.inputValue('#socdBottomLeft'),'1.4');
  assert.equal(await p.inputValue('#socdBottomRight'),'1.2');
  await p.selectOption('#advancedKey','1');
  assert.equal(await p.inputValue('#actionMode'),'28');
  assert.equal(await p.inputValue('#patternKey0'),'4');
  assert.equal(await p.inputValue('#patternValue1'),'1');
  await p.selectOption('#actionLayer','0');
  assert.equal(await p.inputValue('#socdLayerMode'),'255');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:9,wireBytes:LAYER_SOCD_OFFSET,staged:extDefaults()};
    const layerOnly=extended.data.slice();
    layerOnly[PICK_OFFSET+24]=0;
    try{await older.prepare({version:'1.15.0'},layerOnly);}
    catch(e){return e.code;}
  }),'LAYER_SOCD_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo MT and TK.sayobak',
    mimeType:'application/octet-stream',buffer:timedBackupFile});
  await p.locator('#sayoLeftBinding option').filter({hasText:'Multi-Tap (MT)'}).waitFor({state:'attached'});
  await p.selectOption('#sayoLeftBinding','0');
  await p.selectOption('#sayoRightBinding','2');
  await p.selectOption('#sayoBindingLayer','1');
  await contains('#sayoBindingPreview','Multi-Tap (MT) · 170 ms');
  await contains('#sayoBindingPreview','Toggle Key (TK) · 2300 ms');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'21');
  assert.equal(await p.inputValue('#timedThreshold'),'170');
  assert.equal(await p.getByLabel('Tap chord',{exact:true}).inputValue(),'Left Ctrl + A + B');
  assert.equal(await p.getByLabel('Hold media control',{exact:true}).inputValue(),'1');
  await p.locator('#timedThreshold').fill('500');
  await p.locator('#timedThreshold').press('Tab');
  await p.selectOption('#advancedKey','1');
  assert.equal(await p.inputValue('#actionMode'),'22');
  assert.equal(await p.inputValue('#timedThreshold'),'2300');
  assert(await p.locator('#timedHoldRow').isHidden());
  assert.equal(await p.getByLabel('Tap gamepad button',{exact:true}).inputValue(),'128');
  assert.equal(await p.evaluate(()=>{
    const draft=extDefaults();
    for(let i=1;i<4;++i){draft[PICK_OFFSET+8*i]=SEQUENCE;draft[PICK_OFFSET+8*i+7]=i;}
    const recipe=sayoTimedRecipe({toggle:true,ticks:23,rows:[{mode:3,values:[10,3,0,0]}]},{});
    const applied=planSayoBindings(draft,0,[recipe,null]);
    return applied[TIMED_OFFSET]===DKS_SEQUENCE&&Boolean(applied[sequenceOffset(0)]);
  }),true);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:10,wireBytes:TIMED_OFFSET,staged:extDefaults()};
    try{await older.prepare({version:'1.16.0'},extended.data);}
    catch(e){return e.code;}
  }),'TIMED_ACTIONS_UPDATE');
  const timedDownload=p.waitForEvent('download');
  await click('#save');
  const timedProfile=fs.readFileSync(await (await timedDownload).path());
  assert.equal(JSON.parse(timedProfile.toString()).advanced.length,2468*2);
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Timed.json',mimeType:'application/json',buffer:timedProfile});
  await contains('#toast','Profile loaded');
  await click('[data-tab=advanced]');
  await p.selectOption('#actionLayer','1');
  await p.selectOption('#advancedKey','0');
  assert.equal(await p.inputValue('#timedThreshold'),'500');
  assert.equal(await p.getByLabel('Tap chord',{exact:true}).inputValue(),'Left Ctrl + A + B');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Screen pictures.sayobak',
    mimeType:'application/octet-stream',buffer:pictureBackupFile});
  await contains('#sayoPictureInfo','3 × 2 source pixels');
  assert(await p.locator('#sayoPictureFrameRow').isHidden());
  assert(await p.locator('#sayoBindingRows').isHidden());
  await p.selectOption('#sayoPicture','3');
  await contains('#sayoPictureInfo','2 frames');
  await click('#toggleSayoPicture');
  await p.waitForFunction(()=>document.querySelector('#sayoPictureFrame').value==='1');
  await click('#toggleSayoPicture');
  await p.selectOption('#sayoPictureFrame','1');
  const oledPixels=id=>p.evaluate(sel=>{
    const ctx=document.querySelector(sel).getContext('2d');
    return [[48,16],[80,48],[0,0]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[0]);
  },id);
  assert.deepEqual(await oledPixels('#sayoPicturePreview'),[13,199,13]);
  await p.locator('#sayoPictureInvert').check();
  assert.deepEqual(await oledPixels('#sayoPicturePreview'),[199,13,13]);
  await p.locator('#sayoPictureInvert').uncheck();
  await click('#applySayoPicture');
  await contains('#toast','Picture added');
  assert.equal(await p.inputValue('#screenMode'),'3');
  assert.deepEqual(await oledPixels('#oledBitmap'),[13,199,13]);
  const pictureDownload=p.waitForEvent('download');
  await click('#save');
  const pictureProfile=fs.readFileSync(await (await pictureDownload).path());
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Picture.json',mimeType:'application/json',buffer:pictureProfile});
  await contains('#toast','Profile loaded');
  await click('[data-tab=device]');
  assert.deepEqual(await oledPixels('#oledBitmap'),[13,199,13]);
  await click('[data-tab=profiles]');
  await click('#applySayoAnimation');
  await contains('#toast','Animation added');
  assert.equal(await p.inputValue('#screenMode'),'5');
  await p.waitForFunction(()=>document.querySelector('#oledBitmap').getContext('2d').getImageData(48,16,1,1).data[0]===199);
  await p.waitForFunction(()=>document.querySelector('#oledBitmap').getContext('2d').getImageData(80,48,1,1).data[0]===199);
  assert.equal(await p.evaluate(async()=>{
    const old={...extended,supported:true,wireVersion:11,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await old.prepare({version:'1.17.0'},extended.data);}
    catch(error){return error.code;}
  }),'OLED_ANIMATION_UPDATE');
  const animationDownload=p.waitForEvent('download');
  await click('#save');
  const animationProfile=fs.readFileSync(await (await animationDownload).path());
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Animated.json',mimeType:'application/json',buffer:animationProfile});
  await contains('#toast','Profile loaded');
  await click('[data-tab=device]');
  assert.equal(await p.inputValue('#screenMode'),'5');
  assert.deepEqual(await p.evaluate(()=>readOledAnimation(extended.data.subarray(IMAGE_OFFSET,OPTIONS_OFFSET)).frames.map(frame=>frame.duration)),
    [70,130]);
  await p.selectOption('#screenMode','3');
  assert.deepEqual(await oledPixels('#oledBitmap'),[199,13,13]);
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo key patterns.sayobak',mimeType:'application/octet-stream',buffer:keyPatternsBackupFile});
  await contains('#toast','Choose the bindings to import');
  const patterns=await p.evaluate(()=>sayoBindingChoices.map(recipe=>{
    return {action:recipe.action,media:recipe.timed?[...recipe.timed]:null};
  }));
  assert.deepEqual(patterns.map(({action})=>action.slice(0,5)),[
    [21,0,0,0,0],[23,1,25,2,40],[16,4,0,1,8],[24,4,5,6,7],[25,81,44,0,7],
    [26,1,4,6,23],[7,1,0,0,0],[27,1,0,0,0],[13,3,2,12,0],[30,8,1,0,0]
  ]);
  assert.deepEqual(patterns[0].media,[1,3,0,0,0,1,1,0,0,0]);
  await p.selectOption('#sayoBindingLayer','0');
  await p.selectOption('#sayoLeftBinding','1');
  await p.selectOption('#sayoRightBinding','4');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'23');
  assert.equal(await p.inputValue('#patternValue0'),'1');
  assert.equal(await p.inputValue('#patternKey1'),'25');
  assert.equal(await p.inputValue('#patternKey3'),'40');
  await p.selectOption('#patternKey3','41');
  await p.selectOption('#advancedKey','1');
  assert.equal(await p.inputValue('#actionMode'),'25');
  assert.equal(await p.inputValue('#patternValue3'),'7');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:12,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.19.0'},extended.data);}
    catch(error){return error.code;}
  }),'KEY_PATTERN_UPDATE');
  const patternDownload=p.waitForEvent('download');
  await click('#save');
  const patternProfile=fs.readFileSync(await (await patternDownload).path());
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Patterns.json',mimeType:'application/json',buffer:patternProfile});
  await contains('#toast','Profile loaded');
  await click('[data-tab=advanced]');
  await p.selectOption('#actionLayer','0');
  await p.selectOption('#advancedKey','0');
  assert.equal(await p.inputValue('#patternKey3'),'41');
  await p.selectOption('#actionMode','27');
  await p.selectOption('#actionCode','1');
  assert.equal(await p.inputValue('#actionCode'),'1');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo script memory.sayobak',
    mimeType:'application/octet-stream',buffer:memoryBackupFile});
  await p.locator('#sayoLeftBinding option').filter({hasText:'Script 1'}).waitFor({state:'attached'});
  await p.selectOption('#sayoLeftBinding','0');
  await p.selectOption('#sayoBindingLayer','0');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'4');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot','0');
  assert.equal(await p.inputValue('#sequenceText'),memoryPreview);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:13,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.20.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_MEMORY_UPDATE');
  const memoryDownload=p.waitForEvent('download');
  await click('#save');
  const memoryProfile=fs.readFileSync(await (await memoryDownload).path());
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Script memory.json',mimeType:'application/json',buffer:memoryProfile});
  await contains('#toast','Profile loaded');
  await click('[data-tab=sequences]');
  assert.equal(await p.inputValue('#sequenceText'),memoryPreview);
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo timed script.sayobak',mimeType:'application/octet-stream',buffer:timingBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('compare-less R0 R1'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'4');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot','0');
  assert.equal(await p.inputValue('#sequenceText'),timingPreview);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:14,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.21.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_TIMING_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo register branches.sayobak',mimeType:'application/octet-stream',buffer:addressBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('read-program-counter R1'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot','0');
  assert.equal(await p.inputValue('#sequenceText'),addressPreview);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:15,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.22.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_ADDRESS_UPDATE');
  const addressDownload=p.waitForEvent('download');
  await click('#save');
  const addressProfile=fs.readFileSync(await (await addressDownload).path());
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Register branches.json',mimeType:'application/json',buffer:addressProfile});
  await contains('#toast','Profile loaded');
  await click('[data-tab=sequences]');
  assert.equal(await p.inputValue('#sequenceText'),addressPreview);
  await click('#reset');
  await click('[data-tab=sequences]');
  for(const slot of ['0','1']){
    await p.selectOption('#sequenceSlot',{value:slot});
    await p.fill('#sequenceText','down 29 20');
    await click('#applySequence');
  }
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo script chain.sayobak',mimeType:'application/octet-stream',buffer:transferBackupFile});
  await p.locator('#sayoLeftBinding option').filter({hasText:'Script 7'}).waitFor({state:'attached'});
  await p.selectOption('#sayoLeftBinding','0');
  const beforeChain=await p.evaluate(()=>Array.from(extended.data));
  await click('#applySayoBindings');
  await contains('#toast','needs more free sequence slots');
  assert.deepEqual(await p.evaluate(()=>Array.from(extended.data)),beforeChain);
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'1'});
  await p.fill('#sequenceText','');
  await click('#applySequence');
  await click('[data-tab=profiles]');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'4');
  await click('[data-tab=sequences]');
  const relocatedChain=['down 29 20',transferPreviews[0].replace('jump-sequence 2','jump-sequence 3'),
    transferPreviews[1].replace('jump-sequence 3','jump-sequence 4'),transferPreviews[2]];
  for(const [slot,sequence] of relocatedChain.entries()){
    await p.selectOption('#sequenceSlot',{value:String(slot)});
    assert.equal(await p.inputValue('#sequenceText'),sequence);
  }
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:16,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.23.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_TRANSFER_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'HID reports.sayobak',mimeType:'application/octet-stream',buffer:reportBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('wait-update'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.equal(await p.inputValue('#sequenceText'),reportPreview);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:17,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.24.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_REPORT_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Script data tables.sayobak',mimeType:'application/octet-stream',buffer:romBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('rom-range 512'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  const romRoot=await p.inputValue('#sequenceText');
  assert.match(romRoot,/move R4 SCRIPT_ADDR[\s\S]*jump-sequence 2[\s\S]*rom-range 512\nrom-bytes 0x00 0x04\nrom-bytes 0x05 0x00$/);
  await p.selectOption('#sequenceSlot',{value:'1'});
  assert.match(await p.inputValue('#sequenceText'),/move R4 SCRIPT_ADDR[\s\S]*rom-range 768\nrom-bytes 0x06 0x00$/);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:18,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.25.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_ROM_UPDATE');
  const romDownload=p.waitForEvent('download');
  await click('#save');
  const romProfile=fs.readFileSync(await (await romDownload).path());
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Script data tables.json',mimeType:'application/json',buffer:romProfile});
  await contains('#toast','Profile loaded');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.equal(await p.inputValue('#sequenceText'),romRoot);
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Keyboard registers.sayobak',mimeType:'application/octet-stream',buffer:keyboardBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('SYS_KEY_LAY'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.equal(await p.inputValue('#sequenceText'),layerPreview);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:19,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.26.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_KEYBOARD_UPDATE');
  await p.selectOption('#sequenceSlot',{value:'1'});
  await click('#sequences details:has(#sayoSource) summary');
  await p.locator('#sayoFile').setInputFiles({name:'Keyboard registers.sayobak',mimeType:'application/octet-stream',buffer:keyboardBackupFile});
  await p.locator('#sayoBackupItem option').filter({hasText:'Script 10'}).waitFor({state:'attached'});
  await p.selectOption('#sayoBackupItem',{value:'1'});
  await click('#translateSayo');
  assert.match(await p.inputValue('#sequenceText'),/store-operand SYS_KBLED\nmove R0 SYS_KBLED/);
  await click('#applySequence');
  await click('#sequences details:has(#sayoSource) summary');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Hall depth script.sayobak',mimeType:'application/octet-stream',buffer:hallDepthBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('HE_KEY_LV'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  await p.selectOption('#advancedKey',{value:'0'});
  const setStroke=async value=>{await p.fill('#switchTravel',value);await p.locator('#switchTravel').blur();};
  await setStroke('4');
  await p.selectOption('#advancedKey',{value:'1'});
  await setStroke('3.6');
  await setStroke('9');
  assert.equal(await p.inputValue('#switchTravel'),'3.6');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.match(await p.inputValue('#sequenceText'),/move R0 HE_KEY_LV[\s\S]*store-operand HE_KEY_LV\npop R1/);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:20,wireBytes:TIMED_EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.27.0'},extended.data);}
    catch(error){return error.code;}
  }),'HALL_TRAVEL_UPDATE');
  const hallDownload=p.waitForEvent('download');
  await click('#save');
  const hallProfile=fs.readFileSync(await(await hallDownload).path());
  assert.equal(JSON.parse(hallProfile.toString()).advanced.length,2472*2);
  await click('#reset');
  await p.locator('#file').setInputFiles({name:'Hall depth.json',mimeType:'application/json',buffer:hallProfile});
  await contains('#toast','Profile loaded');
  assert.deepEqual(await p.evaluate(()=>[switchTravelUm(extended.data,0),switchTravelUm(extended.data,1)]),[4000,3600]);
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Register report.sayobak',mimeType:'application/octet-stream',buffer:printBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('print-reg R0'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.equal(await p.inputValue('#sequenceText'),printPreview);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:21,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.28.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_PRINT_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Script lighting.sayobak',mimeType:'application/octet-stream',buffer:lightBackupFile});
  await p.waitForFunction(()=>sayoBindingChoices[0]?.sequence?.includes('store-operand SELECTED_LED_COL'));
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.equal(await p.inputValue('#sequenceText'),lightPreview);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:22,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.29.0'},extended.data);}
    catch(error){return error.code;}
  }),'SCRIPT_LIGHT_UPDATE');
  await click('#reset');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo key backup.sayobak',mimeType:'application/octet-stream',buffer:keyBackupFile});
  await contains('#toast','Choose the bindings to import');
  assert(await p.locator('#sayoOptionRows').isHidden());
  assert(await p.locator('#sayoHallRows').isHidden());
  assert.equal(await p.locator('#sayoLeftBinding option').count(),9);
  const otherBindings=await p.evaluate(()=>sayoBindingChoices.slice(5,8).map(({action,sequence})=>({action,sequence})));
  assert.match(otherBindings[0].sequence,/\n40 0 20$/);
  assert.deepEqual(otherBindings[1].action,[12,0,4,250,3,0,50,0]);
  assert.deepEqual(otherBindings[2].action,[29,1,1,0,0,70,18,0]);
  assert.equal(otherBindings[2].sequence,undefined);
  assert.deepEqual(await p.evaluate(()=>{
    const sample={mode:3,values:[10,255,0,0]},backup={entries:[]};
    const direct=sayoBindingRecipe(sample,backup);
    const legacy=sayoBindingRecipe(sample,backup,false);
    const nested=sayoOutputRecipe(sample,backup);
    return [direct.action,direct.sequence??null,legacy.sequence,nested.source];
  }),[[29,1,255,0,0,70,18,0],null,'mode once\nmedia 1 30\nwait 20\nrepeat 254 from 2',
    'mode once\nmedia 1 30\nwait 20\nrepeat 254 from 2']);
  await p.selectOption('#sayoBindingLayer','1');
  await p.selectOption('#sayoLeftBinding','1');
  await p.selectOption('#sayoRightBinding','4');
  await contains('#sayoBindingPreview','Left Shift + W + X');
  await contains('#sayoBindingPreview','Gamepad button 128');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionLayer'),'1');
  assert.equal(await p.inputValue('#actionMode'),'4');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.equal(await p.inputValue('#sequenceText'),'mode momentary\nmodifiers 2 0\ndown 26 0\ndown 27 0\nwait-key up\nexit');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo Default mode.sayobak',mimeType:'application/octet-stream',buffer:timedShortcutBackupFile});
  await contains('#sayoLeftBinding','Left Ctrl + A · Timed shortcut');
  assert.deepEqual(await p.evaluate(()=>sayoBindingChoices.slice(0,2).map(entry=>entry.action.slice(0,5))),
    [[28,4,1,0,0],[28,0,33,0,0]]);
  await p.selectOption('#sayoBindingLayer','1');
  await p.selectOption('#sayoLeftBinding','0');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'28');
  assert.equal(await p.inputValue('#patternKey0'),'4');
  assert.equal(await p.inputValue('#patternValue1'),'1');
  assert(await p.locator('#patternKey2').isHidden());
  await p.selectOption('#patternKey0','6');
  assert.equal(await p.evaluate(()=>extended.data[mapOffset()+1]),6);
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:23,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.33.0'},extended.data);}
    catch(error){return error.code;}
  }),'TIMED_SHORTCUT_UPDATE');
  await click('#reset');
  await click('[data-tab=keys]');
  assert.equal(await text('#box0'),'Z');
  await click('[data-select-key="1"]');
  assert.equal(await p.getAttribute('[data-select-key="1"]','aria-pressed'),'true');
  assert.equal(await text('#selectedTitle'),'K2 · Right key');
  await click('[data-tab=bindings]');
  assert.equal(await text('#keysTitle'),'Key bindings');
  assert(await p.isHidden('#parameters'));
  await click('[data-tab=test]');
  assert(await p.isVisible('#test-fields'));
  await click('[data-tab=keys]');
  await click('[data-select-key="0"]');
  const route=await p.locator('#pos0').boundingBox();
  await p.locator('#pos0').click({position:{x:route.width/2,y:route.height*.77}});
  assert(+await p.inputValue('#pos0')>650);
  await set('#pos0',0);
  await p.keyboard.down('z');await p.keyboard.down('x');
  assert.equal(await text('#pct0'),'100%');assert.equal(await text('#pct1'),'100%');
  await p.keyboard.up('z');await p.keyboard.up('x');
  await set('#pos0',400); await set('#pos0',321);
  assert.equal(await p.getAttribute('#cap0','aria-pressed'),'true');
  await set('#pos0',320); assert.equal(await p.getAttribute('#cap0','aria-pressed'),'false');
  await set('#pos0',100); await set('#pos0',180);assert.equal(await p.getAttribute('#cap0','aria-pressed'),'true');
  await click('#showCurve');
  assert(await p.locator('#hallCurve').isVisible());
  await p.selectOption('#curveSelect','1');
  await set('#pos0',400);
  await contains('#curveNumbers','Measured 40% · Tuned 64%');
  await shot('curve');
  await p.selectOption('#curveSelect','0');
  await set('#pos0',0);
  await click('#showParams');
  await click('#key1');await set('#actuation',37);await click('#key0');
  assert.equal(await p.inputValue('#actuation'),'25');
  await click('#link');await set('#actuation',41);await click('#key1');
  assert.equal(await p.inputValue('#actuation'),'41');
  await click('#rt');assert(await p.isDisabled('#release'));await click('#rt');
  await click('#edit0');await p.keyboard.press('d');await click('#assign');assert.equal(await text('#box0'),'D');
  await click('#edit1');await p.selectOption('#choices','7');await click('#assign');assert.equal(await text('#box0'),'X');
  await click('[data-case="1"]');await click('[data-tab=profiles]');await click('[data-preset="1"]');
  assert.equal(await text('#box0'),'Space');assert.equal(await text('#model'),'Brutal');
  const dl=p.waitForEvent('download');await click('#save');const file=await dl;
  const payload=JSON.parse(fs.readFileSync(await file.path(),'utf8'));
  assert.deepEqual(payload.settings,[44,20,7,7,82,20,7,7,0,70,0,1]);
  assert.deepEqual(Object.keys(payload),['format','settings']);
  await click('#reset');await click('[data-tab=profiles]');
  await p.setInputFiles('#file',{name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"format":"FriendsPad/1","settings":[]}')});
  await contains('#toast','valid');assert.equal(await text('#box0'),'Z');
  await p.setInputFiles('#file',await file.path()); await contains('#model','Brutal');
  await click('[data-tab=vault]');
  await click('#vaultNew');
  await p.locator('#vaultName').fill('Fixture credential');
  await p.locator('#vaultValue').fill('Fixture-only!54');
  await click('#vaultApply');
  await click('#vaultReveal');
  await contains('#vaultVisible','Fixture-only!54');
  await p.locator('#vaultPass').fill('one fixture passphrase');
  const exportVault=p.waitForEvent('download');await click('#vaultSave');
  const vaultFile=await exportVault;
  const encrypted=fs.readFileSync(await vaultFile.path(),'utf8');
  assert(!encrypted.includes('Fixture-only'));
  assert.equal(JSON.parse(encrypted).cipher,'AES-256-GCM');
  await click('#vaultLock');await contains('#vaultState','Locked');
  await p.locator('#vaultPass').fill('one fixture passphrase');
  await click('#vaultUnlock');await contains('#vaultState','Unlocked');
  await p.selectOption('#vaultEntries',{label:'Fixture credential / Password or private text'});
  await click('#vaultReveal');await contains('#vaultVisible','Fixture-only!54');
  await click('[data-tab=keys]');
  await p.setViewportSize({width:390,height:844});await shot('mobile');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.setViewportSize({width:1440,height:900});
  // Connect the browser's actual reader/writer to the firmware command handler.
  // Split every line at an inconvenient position to exercise streaming.
  await p.exposeFunction('requestFromCpu',peer);
  await p.addInitScript(()=>{
    const serial=new EventTarget();
    window.serialLifecycle=[];
    serial.requestPort=async opts=>{
      if(JSON.stringify(opts.filters)!==JSON.stringify([{usbVendorId:0x2886,usbProductId:0x0049}]))throw Error('USB filter');
      let controller, rate;
      const port={
        connected:true,
        getInfo:()=>({usbVendorId:0x2886,usbProductId:0x0049}),
        open:async({baudRate})=>{
          if(![115200,1200].includes(baudRate))throw Error('baud');
          rate=baudRate;window.serialLifecycle.push(baudRate);
        },
        setSignals:async({dataTerminalReady})=>{
          if(dataTerminalReady!==(rate===115200))throw Error('DTR');
          window.serialLifecycle.push(dataTerminalReady);
          if(rate===1200)port.connected=false;
        },
        readable:new ReadableStream({start(c){controller=c;}}),
        writable:new WritableStream({async write(buffer){
          const cmd=new TextDecoder().decode(buffer).trim();
          const line=await window.requestFromCpu(cmd);
          const bytes=new TextEncoder().encode(line+'\r\n');
          controller.enqueue(bytes.slice(0,3)); controller.enqueue(bytes.slice(3));
        }}),
        close:async()=>{window.closedPort=true;window.serialLifecycle.push('closed '+rate);}
      };
      window.unplug=()=>controller.close();
      return port;
    };
    Object.defineProperty(navigator,'serial',{configurable:true,value:serial});
  });
  await peer('TAPS 37 62');
  await p.reload();await click('#connect');await p.waitForSelector('#wizard[open]');
  await contains('#adcL','8200');await click('#capture');await contains('#step','Hold both');
  await click('#capture');await contains('#warning','left switch');
  await peer('ADC 10200 6100 11000');await contains('#adcL','10200');await shot('cal');
  await click('#capture');await p.waitForSelector('#wizard',{state:'hidden'});
  await peer('ADC 8200 8100 11000');await contains('#pct0','0%');await contains('#pct1','0%');
  await click('[data-case="2"]');
  await set('#release',13);await click('#key1');await set('#repress',11);
  await click('[data-tab=device]');await set('#brightness',45);
  await click('#flip');await click('#reverse');
  await p.selectOption('#screenMode','1');
  await p.locator('#caption').fill('PREVIEW');
  await p.locator('#caption').press('Tab');
  const layout=await p.locator('#screenPreview').boundingBox();
  await p.locator('#screenPreview').click({position:{x:layout.width*.35,y:layout.height*.40}});
  assert(Number(await p.inputValue('[data-ext="6"]'))>35);
  await contains('#addr','3C');
  await peer('ADC 9400 7400 11500');await contains('#pct0','60%');await contains('#pct1','35%');
  await shot('device');
  await click('[data-select-key="1"]');
  assert.equal(await text('#keysTitle'),'Key parameters');
  assert.equal(await p.inputValue('#repress'),'11');
  await click('[data-tab=test]');
  assert(await p.isDisabled('#pos0'));
  await contains('#testDial','30%');
  await peer('LOCKS 5 3');
  await contains('#testLocks','Num Lock on · Caps Lock off · Scroll Lock on');
  await contains('#testLockResult','Host state unavailable');
  await shot('test');
  await click('[data-tab=sequences]');
  const beforeTest=await p.evaluate(()=>[bytesHex(extended.data),bytesHex(extended.staged)]);
  await p.locator('#sequenceText').fill('down 4 0\nsleep 90\nup 4 0\nexit');
  await click('#testSequence');
  await contains('#sequenceTestStatus','Focus the target window');
  await contains('#sequenceTestStatus','Test complete');
  assert.equal(await peer('TEST_REPORTS'),'reports 4 0');
  assert.deepEqual(await p.evaluate(()=>[bytesHex(extended.data),bytesHex(extended.staged)]),beforeTest);
  assert.equal(await peer('RUN_SLOT 0'),'reports');
  await p.locator('#sequenceText').fill('down 5 0\nsleep 12000\nexit');
  await click('#testSequence');
  await contains('#sequenceTestStatus','Running on the pad');
  assert(await p.isDisabled('#save'));
  await click('#stopSequenceTest');
  await contains('#sequenceTestStatus','Test stopped');
  assert.equal(await peer('TEST_REPORTS'),'reports 5 0');
  assert.equal(log.filter(line=>line==='FP1 XTEST 0 0 0').length,2);
  assert(log.includes('FP1 TESTSTOP'));
  await p.locator('#sayoSource').evaluate(el=>{el.closest('details').open=true;});
  await p.locator('#sayoFile').setInputFiles({name:'Parallel child.bin',mimeType:'application/octet-stream',buffer:threadBinary});
  await p.waitForFunction(()=>document.getElementById('sayoSource').value.includes('NEW_THREAD'));
  await click('#translateSayo');
  assert.match(await p.inputValue('#sequenceText'),/load-operand R1\nstart-thread 0 R0/);
  await click('#testSequence');
  await contains('#sequenceTestStatus','Test complete');
  assert.equal(await peer('TEST_REPORTS'),'reports 5 0');
  assert.equal(await p.evaluate(async()=>{
    const bytes=extDefaults();
    writeSequenceBytes(bytes,0,parseSequence($('sequenceText').value,validSequenceKey,mediaNames.length));
    const older={...extended,supported:true,wireVersion:25,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.35.0'},bytes);}
    catch(error){return error.code;}
  }),'SCRIPT_THREAD_UPDATE');
  await p.locator('#sayoFile').setInputFiles({name:'Multilingual backup.sayobak',mimeType:'application/octet-stream',buffer:multilingualBackupFile});
  await contains('#sayoBackupItem','Text 2 · GB18030');
  await p.selectOption('#sayoBackupItem',{label:'Text 2 · GB18030'});
  assert.equal(await p.inputValue('#shortText'),'A中文');
  assert.equal(await p.inputValue('#textEncoding'),'gbk');
  assert.equal(await p.inputValue('#sequenceText'),'gbk 0041\ngbk D6D0\ngbk CEC4');
  await click('#testSequence');
  await p.waitForFunction(()=>document.getElementById('sequenceTestStatus').textContent.includes('Test complete'),null,{timeout:9000});
  assert.match(await peer('TEST_REPORTS'),/93 0 92 0 97 0 97 0 90 0/);
  await p.selectOption('#sayoBackupItem',{label:'Text 4 · UTF-16LE'});
  assert.equal(await p.inputValue('#textEncoding'),'windows');
  assert.equal(await p.inputValue('#sequenceText'),'9 2 20\nunicode 4E2D\nunicode 00E9');
  await p.selectOption('#sayoBackupItem',{label:'Text 3 · UTF-16LE'});
  assert.equal(await p.inputValue('#shortText'),'A中é🙂');
  await contains('#toast','supports BMP characters');
  assert.equal(await p.inputValue('#sequenceText'),'9 2 20\nunicode 4E2D\nunicode 00E9');
  await p.selectOption('#textEncoding','ascii');
  await p.locator('#sayoSource').evaluate(el=>{el.closest('details').open=false;});
  await shot('sequence-test');
  await click('[data-tab=advanced]');
  await p.selectOption('#socd','2');
  await p.selectOption('#actionMode','3');
  await p.selectOption('#extraCode','44');
  await click('[data-tab=sequences]');
  await p.locator('#shortText').fill('Go!');
  await click('#typeText');
  await contains('#toast','Sequence is ready');
  const ascii='10 2 20\n18 0 20\n30 2 20';
  assert.equal(await p.inputValue('#sequenceText'),ascii);
  await p.selectOption('#sequenceSlot',{value:'1'});
  await click('#sequences details:has(#sayoSource) summary');
  const script='PRESS_SK hidkey_L_Ctrl ; hold the modifier\nPRESS_GK hidkey_A\nSLEEP 35\nRELEASE_GK hidkey_A\nRELEASE_SK hidkey_L_Ctrl\nEND';
  await p.locator('#sayoFile').setInputFiles({name:'CopyTest.txt',mimeType:'text/plain',buffer:Buffer.from(script)});
  await p.waitForFunction(expected=>document.getElementById('sayoSource').value===expected,script);
  await click('#translateSayo');
  const translated='mode toggle\nmodifiers 1 0\ndown 4 35\nup 4 0\nmodifiers 0 0';
  assert.equal(await p.inputValue('#sequenceText'),translated);
  await p.locator('#sayoSource').fill('PRESS_GK hidkey_A\nNEW_THREAD 1 0 0');
  await click('#translateSayo');await contains('#toast','Sayo line 2');
  assert.equal(await p.inputValue('#sequenceText'),translated);
  await click('#applySequence');
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.2.0'},extended.data);}
    catch(e){return e.code;}
  }),'SCRIPT_UPDATE');
  await p.selectOption('#sequenceSlot',{value:'2'});
  await click('#sequences details:has(#legacyText) summary');
  await p.locator('#legacyText').setInputFiles({name:'LegacyText.txt',mimeType:'text/plain',buffer:Buffer.from('d6d0cec4','hex')});
  await contains('#toast','Text converted');
  assert.equal(await p.inputValue('#sequenceText'),'unicode 4E2D\nunicode 6587');
  assert(await p.locator('#hexNote').isVisible());
  await click('#applySequence');
  await p.selectOption('#sequenceSlot',{value:'0'});
  assert.equal(await p.inputValue('#sequenceText'),ascii);
  await p.selectOption('#sequenceSlot',{value:'3'});
  await p.locator('#sayoSource').fill('PRESS_GAK 127\nSLEEP 35\nRELEASE_GAK 127');
  await click('#translateSayo');
  const controllerScript='mode toggle\ngamepad-down 128 35\ngamepad-up 128 0';
  assert.equal(await p.inputValue('#sequenceText'),controllerScript);
  await click('#applySequence');
  await p.selectOption('#sequenceSlot',{value:'0'});
  await click('[data-tab=advanced]');
  const originalKey=await p.inputValue('#advancedKey');
  await p.selectOption('#actionLayer',{value:'1'});
  await p.selectOption('#advancedKey',{value:'0'});
  await p.selectOption('#actionMode',{value:'12'});
  await p.locator('[data-mouse-button="16"]').check();
  const yMotion=p.locator('[data-mouse-delta="3"]');
  await yMotion.fill('-16');await yMotion.press('Tab');
  assert.equal(await yMotion.inputValue(),'-16');
  await p.selectOption('#advancedKey',{value:'1'});
  await p.selectOption('#actionMode',{value:'13'});
  await p.selectOption('#actionCode',{value:'5'});
  await p.selectOption('#axisAlign',{value:'2'});
  await p.selectOption('#actionCode',{value:'7'});
  assert.equal(await p.inputValue('#axisAlign'),'1');
  assert(await p.locator('#travelMouseRows').isVisible());
  await p.selectOption('#actionCode',{value:'5'});
  await p.selectOption('#axisAlign',{value:'2'});
  assert(await p.locator('#travelMouseRows').isHidden());
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.3.0'},extended.data);}
    catch(e){return e.code;}
  }),'HID_UPDATE');
  await p.selectOption('#actionLayer',{value:'0'});
  await p.selectOption('#advancedKey',{value:originalKey});
  const lockKey=String(1-Number(originalKey));
  await p.selectOption('#advancedKey',{value:lockKey});
  await p.selectOption('#actionMode',{value:'16'});
  await p.getByLabel('Caps Lock before shortcut').selectOption({value:'2'});
  await p.getByLabel('Caps Lock after shortcut').selectOption({value:'3'});
  await p.getByLabel('Num Lock before shortcut').selectOption({value:'3'});
  await p.selectOption('#actionCode',{value:'6'});
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.4.0'},extended.data);}
    catch(e){return e.code;}
  }),'LOCK_UPDATE');
  await p.selectOption('#advancedKey',{value:originalKey});
  await click('[data-tab=lighting]');
  await p.selectOption('#lightMode','3');
  await contains('#usbActive','Gamepad');
  await p.selectOption('#legacyTravelAxes',{value:'1'});
  await p.getByRole('checkbox',{name:'Gamepad',exact:true}).uncheck();
  await p.getByRole('checkbox',{name:'Media controls',exact:true}).uncheck();
  await p.locator('#usbStartupDelay').check();
  await contains('#usbFeatureStatus','USB changes are unsaved');
  assert.equal(await p.inputValue('#legacyTravelAxes'),'1');
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.5.0'},extended.data);}
    catch(e){return e.code;}
  }),'USB_FEATURE_UPDATE');
  await p.getByRole('checkbox',{name:'Windows Dial',exact:true}).check();
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.6.0'},extended.data);}
    catch(e){return e.code;}
  }),'DIAL_UPDATE');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot',{value:'3'});
  const priorSequence=await p.inputValue('#sequenceText');
  await p.locator('#sayoFile').setInputFiles({name:'Call twice.json',mimeType:'application/json',buffer:Buffer.from(scriptJson)});
  await contains('#toast','Script opened');
  const importedSource=await p.inputValue('#sayoSource');
  assert.match(importedSource,/CALL \.byte_000c/);
  assert.equal(await p.inputValue('#sequenceText'),priorSequence);
  await click('#translateSayo');
  assert.equal(await p.inputValue('#sequenceText'),scriptPreview);
  await contains('#toast','Translated 15 of 96 steps');
  await click('#applySequence');
  assert.equal(await p.inputValue('#sequenceLabel'),'Call twice');
  await p.locator('#sayoFile').setInputFiles({name:'Truncated.bin',mimeType:'application/octet-stream',buffer:Buffer.from([113,5,6])});
  await contains('#toast','missing operand bytes for MOV32');
  assert.equal(await p.inputValue('#sayoSource'),importedSource);
  assert.equal(await p.inputValue('#sequenceText'),scriptPreview);
  await p.locator('#sayoFile').setInputFiles({name:'Pointer and Dial.bin',mimeType:'application/octet-stream',buffer:hidBinary});
  await contains('#toast','Script opened');
  await click('#translateSayo');
  assert.equal(await p.inputValue('#sequenceText'),hidPreview);
  await click('#applySequence');
  assert.deepEqual(await p.evaluate(async()=>{
    const older={...extended,staged:extDefaults()};
    const gate=async data=>{
      try{await older.prepare({version:'1.10.0'},data);}
      catch(e){return e.code;}
    };
    const current=extended.data;
    const legacy=current.slice();
    for(let index=0;index<sequenceLength;++index){
      const offset=sequenceOffset(3,index);
      if(legacy[offset]===flowCodes['pointer-literal']&&legacy[offset+1]===1)legacy[offset+1]=0;
    }
    return [await gate(current),await gate(legacy)];
  }),['SCREEN_AREA_UPDATE','SCRIPT_HID_UPDATE']);
  await p.locator('#sayoFile').setInputFiles({name:'Sayo backup.sayobak',mimeType:'application/octet-stream',buffer:backupFile});
  await contains('#toast','Backup opened');
  assert.equal(await p.inputValue('#sequenceText'),hidPreview);
  const backupSelect=p.locator('#sayoBackupItem');
  await backupSelect.selectOption({label:'Text 2'});
  assert.equal(await p.inputValue('#shortText'),'Hi\tSayo!');
  assert.match(await p.inputValue('#sequenceText'),/\n43 0 20\n/);
  const frenchBackup=Buffer.concat([backupFile,azertyOptionsBackupFile.subarray(65)]);
  await p.locator('#sayoFile').setInputFiles({name:'French Sayo backup.sayobak',mimeType:'application/octet-stream',buffer:frenchBackup});
  await p.waitForFunction(()=>sayoTextLayout===true);
  await backupSelect.selectOption({label:'Text 2'});
  await contains('#toast','Text converted for French (Legacy, AZERTY)');
  assert.equal(await p.inputValue('#sequenceText'),'11 2 20\n12 0 20\n43 0 20\n22 2 20\n20 0 20\n28 0 20\n18 0 20\n56 0 20');
  await backupSelect.selectOption({label:'Script 4 · Second transfer'});
  assert.match(await p.inputValue('#sayoSource'),/CALL \.byte_0005/);
  await click('#translateSayo');
  assert.equal(await p.inputValue('#sequenceText'),backupScriptPreview);
  const flowScript=['MODE_JOG','WAIT_IF_PRESS','MOV16 A 8','.window:', 'SLEEP 1','JZ KEY_IO second_press',
    'DJNZ A window','CALL choose_key','PRESS_GK_VAL R3','SLEEP 20','RELEASE_GK_VAL R3','EXIT','.second_press:',
    ...Array.from({length:14},()=>['PRESS_GK hidkey_B','SLEEP 20','RELEASE_GK hidkey_B','SLEEP 10']).flat(),'EXIT',
    '.choose_key:','MOV32 R3 0x12340100','AND16 R3 255','OR8 R3 4','PUSH R3','CLR R3','POP R3','RET'].join('\n');
  await p.locator('#sayoSource').fill(flowScript);
  await click('#translateSayo');
  const flowPreview=await p.inputValue('#sequenceText');
  assert.match(flowPreview,/wait-key up\nmov-low R6 8\nsleep 1\njz KEY_IO \d+\ndjnz R6 \d+/);
  assert.match(flowPreview,/call \d+\ndown-reg R3\nsleep 20\nup-reg R3/);
  assert.match(flowPreview,/literal-low 255\nand-literal R3\nor-immediate R3 4\npush R3\nmov-low R3 0\npop R3\nret$/);
  assert(flowPreview.split('\n').length>24);
  await click('#applySequence');
  assert.equal(await p.inputValue('#sequenceLabel'),'Second transfer');
  await p.locator('#sequenceLabel').fill('ゲーム loop');
  await p.locator('#sequenceLabel').press('Tab');
  assert.equal(await p.locator('#seqRow option[value="3"]').textContent(),'4 · ゲーム loop');
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.7.0'},extended.data);}
    catch(e){return e.code;}
  }),'FLOW_UPDATE');
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.8.0'},extended.data);}
    catch(e){return e.code;}
  }),'SCRIPT_MATH_UPDATE');
  await p.selectOption('#sequenceSlot',{value:'0'});
  await click('[data-tab=advanced]');
  await p.evaluate(()=>{window.beforeParameters=extended.data.slice();});
  await p.selectOption('#actionMode',{value:'18'});
  const parameter=p.getByLabel('V0',{exact:true});
  assert(await parameter.isVisible());
  await parameter.fill('255');
  await parameter.press('Tab');
  assert.equal(await parameter.inputValue(),'255');
  assert.equal(await p.evaluate(async()=>{
    try{await extended.prepare({version:'1.9.0'},extended.data);}
    catch(e){return e.code;}
  }),'SCRIPT_REGISTER_UPDATE');
  await p.evaluate(()=>{extended.replace(window.beforeParameters);delete window.beforeParameters;});
  await click('[data-tab=device]');
  await click('#localMenuHelp summary');
  await contains('#localMenuHelp','The OLED guides first-time calibration');
  await click('#localMenuHelp summary');
  assert(await p.locator('#dialMediaActions').isVisible());
  await contains('#totalTaps0','37');await contains('#totalTaps1','62');
  await click('#resetTapCounts');await contains('#qtitle','Clear lifetime tap counts?');
  await p.keyboard.press('Escape');
  await contains('#totalTaps0','37');
  await peer('COUNT FAIL');
  await click('#resetTapCounts');await click('#proceed');
  await contains('#notice','could not be cleared');
  await contains('#totalTaps1','62');
  await peer('COUNT OK');
  await click('#resetTapCounts');await click('#proceed');
  await contains('#totalTaps0','0');await contains('#totalTaps1','0');
  await contains('#toast','Lifetime tap counts cleared');
  await click('[data-tab=lighting]');
  await p.locator('#ledColor').fill('#123abc');
  await click('#paletteAdd');
  assert(await p.locator('#palette button[title="#123abc"]').isVisible());
  await shot('advanced');
  await click('#save');await contains('#state','Saved');
  assert.equal(await peer('RUN_SLOT 3'),'reports 4 0');
  await contains('#usbFeatureStatus','USB changes are saved');
  await contains('#usbActive','Gamepad');
  await click('#connect');await contains('#mode','Simulator');
  await p.waitForFunction(()=>window.closedPort);assert(log.includes('FP1 PLAY'));
  await peer('BOOT');await click('#connect');await contains('#mode','Test mode');
  await click('[data-tab=device]');
  await contains('#totalTaps0','0');await contains('#totalTaps1','0');
  await click('[data-tab=keys]');
  await contains('#model','Vector');assert.equal(await p.inputValue('#release'),'13');
  await click('#key1');assert.equal(await p.inputValue('#repress'),'11');
  await click('[data-tab=advanced]');assert.equal(await p.inputValue('#socd'),'2');
  assert.equal(await p.inputValue('#actionMode'),'3');
  await p.selectOption('#actionLayer',{value:'1'});
  await p.selectOption('#advancedKey',{value:'0'});
  assert.equal(await p.inputValue('#actionMode'),'12');
  assert.equal(await yMotion.inputValue(),'-16');
  assert(await p.locator('[data-mouse-button="16"]').isChecked());
  await p.selectOption('#advancedKey',{value:'1'});
  assert.equal(await p.inputValue('#actionMode'),'13');
  assert.equal(await p.inputValue('#actionCode'),'5');
  assert.equal(await p.inputValue('#axisAlign'),'2');
  await p.selectOption('#actionLayer',{value:'0'});
  await p.selectOption('#advancedKey',{value:lockKey});
  assert.equal(await p.inputValue('#actionMode'),'16');
  assert.equal(await p.inputValue('#actionCode'),'6');
  assert.equal(await p.getByLabel('Caps Lock before shortcut').inputValue(),'2');
  assert.equal(await p.getByLabel('Caps Lock after shortcut').inputValue(),'3');
  assert.equal(await p.getByLabel('Num Lock before shortcut').inputValue(),'3');
  await p.selectOption('#advancedKey',{value:originalKey});
  await click('[data-tab=sequences]');assert.equal(await p.inputValue('#sequenceText'),ascii);
  await p.selectOption('#sequenceSlot',{value:'1'});assert.equal(await p.inputValue('#sequenceText'),translated);
  await p.selectOption('#sequenceSlot',{value:'2'});assert.equal(await p.inputValue('#sequenceText'),'unicode 4E2D\nunicode 6587');
  await p.selectOption('#sequenceSlot',{value:'3'});assert.equal(await p.inputValue('#sequenceText'),flowPreview);
  assert.equal(await p.inputValue('#sequenceLabel'),'ゲーム loop');
  await click('[data-tab=lighting]');assert.equal(await p.inputValue('#lightMode'),'3');
  await contains('#usbFeatureStatus','The selected USB functions are active');
  assert.equal(await text('#usbActive'),'Active on this connection · Relative mouse, Absolute pointer, Windows Dial, 500 ms startup delay');
  assert(await p.locator('#usbStartupDelay').isChecked());
  assert.equal(await p.inputValue('#legacyTravelAxes'),'1');
  assert(!await p.getByRole('checkbox',{name:'Gamepad',exact:true}).isChecked());
  await click('[data-tab=device]');assert.equal(await p.inputValue('#brightness'),'45');
  await contains('#dialHelp','relative rotation to Windows');
  assert(await p.locator('#dialMediaActions').isHidden());
  assert(await p.isChecked('#flip'));assert(await p.isChecked('#reverse'));
  await click('[data-tab=profiles]');await click('[data-preset="2"]');
  await click('#reset');await contains('#state','Saved');assert(await p.isChecked('#rt'));
  await click('#cal');await click('#capture');await contains('#step','Hold both');await click('#cancel');
  await click('[data-tab=keys]');await set('#release',17);
  await click('#connect');await click('#proceed');await contains('#mode','Simulator');
  await click('#connect');await contains('#mode','Test mode');
  await peer('SLEEP');await contains('#notice','session ended');await contains('#mode','Simulator');
  await click('#connect');await contains('#mode','Test mode');
  await click('[data-tab=vault]');
  await click('#vaultNew');
  await p.locator('#vaultName').fill('Temporary fixture');
  await p.locator('#vaultValue').fill('Ab!');
  await click('#vaultApply');await click('#vaultArm');
  await contains('#vaultStatus','Queued for');
  assert(log.includes('FP1 VPUT 0 040205001e02'));
  await click('#vaultClearShot');
  await contains('#vaultStatus','pending input was cleared');
  assert(log.includes('FP1 VCLEAR'));
  await p.selectOption('#vaultTextLayout','1');
  await p.locator('#vaultValue').fill('A1@>~');
  await click('#vaultApply');await click('#vaultArm');
  await contains('#vaultStatus','Queued for');
  assert(log.includes('FP1 VBEGIN 0 6 45 1'));
  assert(log.includes('FP1 VPUT 0 14021e02274064021f402c00'));
  await click('#vaultClearShot');
  await contains('#vaultStatus','pending input was cleared');
  await p.selectOption('#vaultTextLayout','0');
  await p.selectOption('#vaultEntries','');
  await p.locator('#vaultName').fill('Example link');
  await p.selectOption('#vaultType','url');
  await p.locator('#vaultValue').fill('https://example.test/?a=1&b=2');
  await click('#vaultApply');
  await p.selectOption('#vaultUrlTarget','windows');
  await click('#vaultArm');
  await contains('#vaultStatus','Choose Focused browser');
  assert(!log.some(command=>command.startsWith('FP1 VWEB ')));
  const address='https://example.test/path?x=1#q';
  await p.locator('#vaultValue').fill(address);
  await click('#vaultApply');
  assert.equal(await p.inputValue('#vaultUrlTarget'),'browser');
  await click('#vaultArm');
  await contains('#vaultStatus','focus a browser window');
  assert(log.includes(`FP1 VBEGIN 0 ${address.length+2} 45`));
  assert(log.some(command=>command.startsWith('FP1 VPUT 0 0f01')));
  await click('#vaultClearShot');await contains('#vaultStatus','pending input was cleared');
  await p.selectOption('#vaultUrlTarget','windows');
  await click('#vaultArm');await contains('#vaultStatus','press the selected key once on Windows');
  assert(log.includes(`FP1 VWEB 0 ${address.length} 45`));
  assert(log.includes(`FP1 VPUT 0 ${Buffer.from(address).toString('hex')}`));
  await click('#vaultClearShot');await contains('#vaultStatus','pending input was cleared');
  await click('[data-tab=keys]');await set('#release',16);
  await click('[data-tab=firmware]');await click('#restartDfu');
  await contains('#qtitle','Restart with unsaved settings');
  await p.locator('#confirm [data-close]').click();
  assert.deepEqual((await p.evaluate(()=>window.serialLifecycle)).slice(-2),[115200,true]);
  await click('#restartDfu');await click('#proceed');
  await contains('#flashStatus','serial port disconnected');
  assert.deepEqual((await p.evaluate(()=>window.serialLifecycle)).slice(-4),['closed 115200',1200,false,'closed 1200']);
  await contains('#mode','Simulator');
  await peer('BOOT');await click('#connect');await contains('#qtitle','Load settings from the pad');
  await click('#proceed');await contains('#mode','Test mode');
  assert.equal(await p.inputValue('#release'),'13');
  assert.equal(log.filter(x=>x.startsWith('FP1 SAVE NAMES ')).length,1);
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot','0');
  await p.locator('#sequences details:has(#sayoSource)').evaluate(el=>{el.open=true;});
  await p.locator('#sayoFile').setInputFiles({name:'Start and stop.bin',mimeType:'application/octet-stream',buffer:keyControlBinary});
  await p.waitForFunction(()=>document.querySelector('#sayoSource').value.includes('START 0x02'));
  await click('#translateSayo');
  assert.equal(await p.inputValue('#sequenceText'),keyControlPreview);
  await click('#applySequence');
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:28,wireBytes:EXT_BYTES,staged:extDefaults()};
    try{await older.prepare({version:'1.38.0'},extended.data);}
    catch(e){return e.code;}
  }),'SCRIPT_KEY_CONTROL_UPDATE');
  await p.selectOption('#sequenceSlot','1');
  await p.locator('#sequenceText').fill('mode toggle\ndown 5 100\nexit');
  await click('#applySequence');
  await p.locator('#sequenceCommands').evaluate(el=>{el.open=true;});
  await p.selectOption('#sequenceCommandType','stop-key-script');
  assert.equal(await p.getByLabel('Target keys').locator('option[value="2"]').textContent(),'Right key');
  await click('[data-tab=advanced]');
  await p.selectOption('#actionLayer','0');
  await p.selectOption('#advancedKey','1');
  await p.selectOption('#actionMode','4');
  await p.selectOption('#seqRow select','1');
  await click('#save');await contains('#state','Saved');
  assert.equal(await peer('RUN_USB_SLOT 0'),'reports 5 0');
  assert(log.includes('FP1 XINFO 39'));
  await p.selectOption('#advancedKey','0');
  await p.selectOption('#actionMode','29');
  await p.selectOption('#actionCode','3');
  await p.fill('#mediaRepeatCount','255');await p.locator('#mediaRepeatCount').blur();
  assert(await p.locator('#seqRow').isHidden());
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:35,staged:extDefaults()};
    try{await older.prepare({version:'1.48.0'},extended.data);}
    catch(error){return error.code;}
  }),'MEDIA_REPEAT_UPDATE');
  assert.deepEqual(await p.evaluate(()=>{
    const backup={entries:[]};
    const binding=sayoBindingRecipe({mode:3,values:[5,3,0,0]},backup);
    const tapHold=sayoBindingRecipe({mode:5,values:[3,23,0,0]},backup);
    const nested=sayoOutputRecipe({mode:3,values:[19,1,0,0]},backup);
    const shapes=[
      data=>{data[4]=33;},
      data=>data.set([5,33,0,0,0,70,18,0],PICK_OFFSET),
      data=>data.set([MEDIA_REPEAT,31,3,0,0,70,18,0],PICK_OFFSET),
      data=>{data[DKS_OUTPUT_OFFSET+15]=DKS_MEDIA;data[MATCH_EXT_BYTES+3*DKS_BYTES+4+3*5]=30;},
      data=>data.set([DKS_MEDIA,29,0,0,0],TIMED_OFFSET),
      ...[sequenceOps.media,sequenceOps.consumer,flowCodes['media-down'],flowCodes['media-up']].map(code=>
        data=>data.set([code,33,1],sequenceOffset(3,95)))
    ];
    const checked=shapes.every(write=>{
      const data=extDefaults();write(data);return validateExtension(data)&&usesExpandedMedia(data);
    });
    return [binding.name,binding.action.slice(0,3),[tapHold.timed[1],tapHold.timed[6]],nested.values,checked];
  }),['Save recent game clip × 3',[29,25,3],[23,33],[32,0,0,0],true]);
  await p.selectOption('#actionCode',{label:'File Explorer'});
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:37,staged:extDefaults()};
    try{await older.prepare({version:'1.51.0'},extended.data);}
    catch(error){return error.code;}
  }),'MEDIA_COMMAND_UPDATE');
  await click('#save');await contains('#state','Saved');
  await click('#connect');await contains('#mode','Simulator');
  await peer('BOOT');await click('#connect');await contains('#mode','Test mode');
  assert.equal(await p.inputValue('#actionMode'),'29');
  assert.equal(await p.inputValue('#actionCode'),'33');
  assert.equal(await p.inputValue('#mediaRepeatCount'),'255');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot','2');
  await p.locator('#sayoFile').setInputFiles({name:'Runtime jog.bin',mimeType:'application/octet-stream',buffer:jogBinary});
  await p.waitForFunction(()=>document.querySelector('#sayoSource').value.includes('SLEEP 0x64\nMODE_JOG'));
  await click('#translateSayo');
  assert.equal(await p.inputValue('#sequenceText'),jogPreview);
  await click('#testSequence');
  await contains('#sequenceTestStatus','Test complete');
  assert.equal(await peer('TEST_REPORTS'),'reports 4 0');
  await click('#applySequence');
  await contains('#toast','Sequence is ready.');
  assert.equal(await p.evaluate(async source=>{
    const older={...extended,supported:true,wireVersion:36,staged:extDefaults()};
    const draft=extDefaults();
    writeSequenceBytes(draft,2,parseSequence(source,validSequenceKey,mediaNames.length));
    try{await older.prepare({version:'1.49.0'},draft);}
    catch(error){return error.code??error.message;}
    return 'Unexpected upload';
  },jogPreview),'SCRIPT_JOG_UPDATE');
  await p.selectOption('#sequenceSlot','3');
  await p.locator('#sayoFile').setInputFiles({name:'Sayo Game Bar.bin',mimeType:'application/octet-stream',buffer:captureBinary});
  await p.waitForFunction(()=>document.querySelector('#sayoSource').value.includes('PRESS_MU 0x05'));
  await click('#translateSayo');
  assert.equal(await p.inputValue('#sequenceText'),capturePreview);
  await p.locator('#sequenceCommands').evaluate(el=>{el.open=true;});
  await p.selectOption('#sequenceCommandType','media');
  assert.equal(await p.locator('#sequenceOperands option[value="34"]').textContent(),'Open game capture overlay');
  await click('#applySequence');
  await click('[data-tab=profiles]');
  await p.locator('#sayoBindingFile').setInputFiles({name:'Sayo mouse travel.sayobak',mimeType:'application/octet-stream',buffer:sayoMouseAxisBackupFile});
  await contains('#sayoLeftBinding','Mouse X · Move left');
  assert.deepEqual(await p.evaluate(()=>sayoBindingChoices.map(({action})=>action.slice(0,3))),[
    [30,6,0],[30,6,1],[30,6,0],[30,6,1],[30,7,1],[30,7,0],[30,7,1],[30,7,0],
    [30,8,0],[30,8,1],[30,8,0],[30,8,1]
  ]);
  await p.selectOption('#sayoBindingLayer','1');
  await p.selectOption('#sayoLeftBinding','2');
  await p.selectOption('#sayoRightBinding','5');
  await click('#applySayoBindings');
  assert.equal(await p.inputValue('#actionMode'),'30');
  assert.equal(await p.inputValue('#actionCode'),'6');
  assert.equal(await p.inputValue('#axisAlign'),'0');
  assert(await p.locator('#travelMouseRows').isHidden());
  assert.equal(await p.evaluate(async()=>{
    const older={...extended,supported:true,wireVersion:38,staged:extDefaults()};
    try{await older.prepare({version:'1.52.0'},extended.data);}
    catch(error){return error.code??error.message;}
    return 'Unexpected upload';
  }),'SAYO_MOUSE_TRAVEL_UPDATE');
  await click('#save');await contains('#state','Saved');
  await click('#connect');await contains('#mode','Simulator');
  await peer('BOOT');await click('#connect');await contains('#mode','Test mode');
  await click('[data-tab=advanced]');
  await p.selectOption('#actionLayer','1');
  await p.selectOption('#advancedKey','0');
  assert.equal(await p.inputValue('#actionMode'),'30');
  assert.equal(await p.inputValue('#actionCode'),'6');
  assert.equal(await p.inputValue('#axisAlign'),'0');
  await p.selectOption('#advancedKey','1');
  assert.equal(await p.inputValue('#actionMode'),'30');
  assert.equal(await p.inputValue('#actionCode'),'7');
  assert.equal(await p.inputValue('#axisAlign'),'0');
  await click('[data-tab=sequences]');
  await p.selectOption('#sequenceSlot','2');
  assert.equal(await p.inputValue('#sequenceText'),jogPreview);
  await p.selectOption('#sequenceSlot','3');
  assert.equal(await p.inputValue('#sequenceText'),capturePreview);
  await p.evaluate(()=>window.unplug());
  await contains('#mode','Simulator');
  assert.deepEqual(errors,[]);
  console.log('PASS '+channel+' · offline app, key editor, meters, JSON round-trip, calibration, Web Serial mock, save, restart, rollback, timeout and disconnect.');
 }finally{await browser.close();}
}
test().catch(e=>{console.error(e,log.slice(-5));process.exitCode=1;}).finally(()=>child.stdin.end());
