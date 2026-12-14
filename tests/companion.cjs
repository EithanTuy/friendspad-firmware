'use strict';
const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {startServer}=require('../companion/server.cjs');
const {getDevices,updater,sha,validateImage}=require('../companion/dfu.cjs');

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const root=process.argv[4]?path.resolve(process.argv[4]):path.resolve(__dirname,'..');
const deviceLine=(dev=5,loc='1-2.1')=>'Found DFU: [2886:8049] ver=0100, devnum='+dev+', cfg=1, intf=0, path="'+loc+'", alt=0, name="@CodeFlash /0x00000000/8*2Ka,120*2Kg", serial="TEST-BOOT"';
const stockAlt='Found DFU: [2886:8049] ver=0100, devnum=5, cfg=1, intf=0, path="1-2.1", alt=1, name="@DataFlash", serial="TEST-BOOT"';
function simulatedTool(image){
  const device={calls:[],present:true,devnum:5,corrupt:false,written:false,restarts:0};
  device.run=async(args,options={})=>{
    device.calls.push(args);
    assert.equal(args[args.indexOf('--device')+1],',2886:8049');
    assert.equal(args[args.indexOf('--alt')+1],'0');
    if(args.includes('--list'))return device.present?deviceLine(device.devnum)+'\n'+stockAlt:'';
    assert.equal(args[args.indexOf('--devnum')+1],String(device.devnum));
    assert.equal(args[args.indexOf('--path')+1],'1-2.1');
    if(args.includes('--download')){
      assert.deepEqual(await readFile(args.at(-1)),image);
      device.written=true;
      device.readback=false;
    }else if(args.includes('--upload')){
      const size=Math.ceil(image.length/64)*64;
      assert.equal(Number(args[args.indexOf('--upload-size')+1]),size);
      assert(device.written);
      const output=Buffer.alloc(size,0xff);
      image.copy(output);
      if(device.corrupt)output[405]^=1;
      await writeFile(args.at(-1),output);
      device.readback=true;
      if(device.replaceAfterRead)device.devnum++;
    }else if(args.includes('--detach')){
      assert(device.readback&&!device.corrupt);
      assert.equal(options.timeout,5000);
      device.restarts++;
      if(device.detachWarning)return "dfu-util: can't detach";
    }else throw Error('Unexpected DFU operation');
    options.onOutput?.('100%');
    return '100%';
  };
  return device;
}
async function fixture(){
  const image=await readFile(path.join(root,'FriendsPad-RA4M1.bin'));
  const html=await readFile(path.join(root,'FriendsPad.html'));
  const checksum=sha(image).toLowerCase();
  validateImage(image,checksum);
  const dfu=simulatedTool(image);
  const svc=await startServer({html,firmwareHash:checksum,updater:updater({image,run:dfu.run})});
  return {dfu,svc,checksum,html};
}
function getApi(svc){
  return async (path, method='GET',headers={})=>{
    const r=await fetch(svc.endpoint+path,{method,headers:{'X-FriendsPad-Session':svc.token,Origin:svc.endpoint,...headers}});
    return {code:r.status,data:await r.json()};
  };
}
async function apiTest(){
  const {dfu,svc,checksum,html}=await fixture();
  const call=getApi(svc);
  async function writeAndWait(){
    assert.equal((await call('/fp/write','POST')).code,202);
    const end=Date.now()+5000;
    do{
      const {code,data}=await call('/fp/job');
      assert.equal(code,200);
      if(!data.job.running)return data.job;
      await wait(20);
    }while(Date.now()<end);
    throw Error('Timed out waiting for the simulated DFU operation.');
  }
  try{
    const main=await fetch(svc.endpoint);
    assert((await main.text()).includes('Browser flash')&&html.length>100000);
    assert.equal(main.headers.get('content-security-policy'),"frame-ancestors 'none'");
    assert.equal((await fetch(svc.endpoint+'/fp/job')).status,403);
    assert.equal((await call('/fp/probe','POST',{Origin:'https://other.example'})).code,403);
    assert.equal((await call('/fp/write','POST')).code,409);
    assert.equal(dfu.calls.length,0);
    const probe=await call('/fp/probe','POST');
    assert.equal(probe.data.sha256,checksum);
    assert.equal(probe.data.device.serial,'TEST-BOOT');
    assert.equal((await call('/fp/cancel','POST')).code,200);
    assert.equal((await call('/fp/write','POST')).code,409);
    dfu.present=false;
    assert.match((await call('/fp/probe','POST')).data.error,/No XIAO/);
    dfu.present=true;
    await call('/fp/probe','POST');
    dfu.devnum=6;
    assert.match((await writeAndWait()).error,/changed/);
    assert(!dfu.written);
    await call('/fp/probe','POST');
    const success=await writeAndWait();
    assert.equal(success.phase,'Verified');
    assert.equal(success.restartRequested,true);
    assert.equal(dfu.restarts,1);
    assert.equal((await call('/fp/probe','POST')).code,400);
    dfu.devnum=7;
    dfu.corrupt=true;
    await call('/fp/probe','POST');
    assert.match((await writeAndWait()).error,/readback differed/);
    assert.equal(dfu.restarts,1);
    dfu.devnum=8;
    dfu.corrupt=false;
    dfu.detachWarning=true;
    await call('/fp/probe','POST');
    const warning=await writeAndWait();
    assert.equal(warning.phase,'Verified');
    assert.equal(warning.error,'');
    assert.equal(warning.restartRequested,false);
    assert.equal(dfu.restarts,2);
    dfu.devnum=9;
    dfu.replaceAfterRead=true;
    await call('/fp/probe','POST');
    const replaced=await writeAndWait();
    assert.equal(replaced.phase,'Verified');
    assert.equal(replaced.restartRequested,false);
    assert.equal(dfu.restarts,2);
    assert.equal(getDevices(deviceLine()+'\n'+stockAlt).length,1);
    assert.throws(()=>getDevices(deviceLine().replace('@CodeFlash','@DataFlash')),/verified/);
    console.log('PASS companion token, origin, cancel, one-use device lease, DFU target locks, readback and detach.');
  }finally{svc.server.close();}
}
async function firefoxTest(driver,browser){
  const {dfu,svc}=await fixture();
  const processDriver=spawn(driver,['--port','4443'],{stdio:['ignore','ignore','inherit'],windowsHide:true});
  const webdriver='http://127.0.0.1:4443';
  async function request(method,url,body) {
    const reply=await fetch(webdriver+url,{method,body:body&&JSON.stringify(body),headers:{'content-type':'application/json'}});
    const data=(await reply.json()).value;
    if(data?.error)throw Error(data.message);
    return data;
  }
  let session;
  try{
    for(let i=0;i<50;i++){try{await request('GET','/status');break;}catch{await wait(100);}}
    session=await request('POST','/session',{capabilities:{alwaysMatch:{
      browserName:'firefox','moz:firefoxOptions':{binary:browser,args:['-headless']}
    }}});
    const base='/session/'+session.sessionId;
    const js=(script,...args)=>request('POST',base+'/execute/sync',{script,args});
    const click=sel=>js('document.querySelector(arguments[0]).click()',sel);
    const poll=async expression=>{
      for(let i=0;i<80;i++){
        if(await js('return Boolean('+expression+')'))return;
        await wait(80);
      }
      throw Error('Timed out waiting for '+expression);
    };
    await request('POST',base+'/url',{url:svc.url});
    assert.equal(await js('return location.hash'),'');
    assert.equal(await js('return isSecureContext&&!!navigator.serial'),true);
    await click('[data-tab=firmware]');
    assert.match(await js("return document.querySelector('#usbSupport').textContent"),/Local DFU/);
    if(process.argv[4])assert(await js("return document.getElementById('dlkit').hidden"));
    dfu.present=false;
    await js(`
      const serial=new EventTarget();
      window.restartTrace=[];
      serial.requestPort=async({filters})=>{
        if(filters.length!==1||filters[0].usbVendorId!==0x2886||filters[0].usbProductId!==0x0049)
          throw Error('Wrong XIAO serial filter');
        return {
          connected:true,getInfo:()=>({usbVendorId:0x2886,usbProductId:0x0049}),
          async open(options){window.restartTrace.push(options.baudRate);},
          async setSignals(options){window.restartTrace.push(options.dataTerminalReady);this.connected=false;},
          async close(){window.restartTrace.push('closed');}
        };
      };
      Object.defineProperty(navigator,'serial',{value:serial,configurable:true});
    `);
    await click('#restartDfu');
    await poll("document.getElementById('flashStatus').textContent.includes('serial port disconnected')");
    assert.deepEqual(await js('return window.restartTrace'),[1200,false,'closed']);
    assert(!dfu.written&&dfu.calls.length===0);
    dfu.present=true;
    await click('#pickDfu');
    await poll("document.getElementById('flashDialog').open");
    assert(!dfu.written);
    await click('#cancelFlash');
    await poll("document.getElementById('flashStatus').textContent.includes('cancelled')");
    assert(!dfu.written);
    await click('#pickDfu');
    await poll("document.getElementById('flashDialog').open");
    await click('#writeFirmware');
    await poll("document.getElementById('flashStatus').textContent.includes('Restart requested')");
    assert(dfu.written);
    assert(dfu.calls.some(args=>args.includes('--upload')));
    assert.equal(dfu.restarts,1);
    console.log('PASS real Firefox '+session.capabilities.browserVersion+' serial restart, local DFU approval, cancel, readback and detach with a simulated DFU unit.');
  }finally{
    if(session)await request('DELETE','/session/'+session.sessionId).catch(()=>{});
    processDriver.kill();
    svc.server.close();
  }
}
(async()=>{
  await apiTest();
  if(process.argv[2])await firefoxTest(process.argv[2],process.argv[3]);
})().catch(error=>{console.error(error);process.exitCode=1;});
