const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {Bootloader}=require('./dfu.cjs');
const [channel='chrome',out=process.cwd()]=process.argv.slice(2);
const image=fs.readFileSync(path.resolve(__dirname,'../FriendsPad-RA4M1.bin'));
async function test(){
 const browser=await chromium.launch({channel,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1430,height:920}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e));
  let actual=new Bootloader(),picked=0;
  await p.exposeFunction('claimXiao',async()=>{
   actual=new Bootloader();picked++;return actual.configuration;
  });
  await p.exposeFunction('dfuOp',async(method,args)=>{
   if(method==='controlTransferOut')args[1]=Uint8Array.from(args[1]);
   const r=await actual[method](...args);
   if(!r)return null;
   return {status:r.status,bytesWritten:r.bytesWritten,
           data:r.data?Array.from(new Uint8Array(r.data.buffer,r.data.byteOffset,r.data.byteLength)):null};
  });
  await p.addInitScript(()=>{
   const serial=new EventTarget();
   window.restartLog=[];
   serial.requestPort=async({filters})=>{
    if(JSON.stringify(filters)!==JSON.stringify([{usbVendorId:0x2886,usbProductId:0x0049}]))
     throw Error('The serial picker should only show XIAO RA4M1 runtime devices.');
    return {
     connected:true,
     getInfo:()=>({usbVendorId:0x2886,usbProductId:0x0049}),
     async open(options){window.restartLog.push(options.baudRate);},
     async setSignals(options){window.restartLog.push(options.dataTerminalReady);this.connected=false;},
     async close(){window.restartLog.push('closed');}
    };
   };
   Object.defineProperty(navigator,'serial',{value:serial,configurable:true});
   Object.defineProperty(navigator,'usb',{value:{
    async requestDevice({filters}){
     if(JSON.stringify(filters)!==JSON.stringify([{vendorId:0x2886,productId:0x8049}]))
      throw Error('USB selector should only include the bootloader PID');
     const device={
      vendorId:0x2886,productId:0x8049,productName:'XIAO RA4M1 DFU test endpoint',
      serialNumber:'BROWSER-MODEL',configuration:await window.claimXiao(),
      async open(){await window.dfuOp('open',[]);this.opened=true;},
      async close(){await window.dfuOp('close',[]);this.opened=false;},
      async claimInterface(...args){await window.dfuOp('claimInterface',args);},
      async releaseInterface(...args){await window.dfuOp('releaseInterface',args);},
      async selectAlternateInterface(...args){
       await window.dfuOp('selectAlternateInterface',args);
       this.configuration.interfaces[0].alternate=this.configuration.interfaces[0].alternates[0];
      },
      async controlTransferIn(req,len){
       const r=await window.dfuOp('controlTransferIn',[req,len]);
       return {status:r.status,data:new DataView(Uint8Array.from(r.data).buffer)};
      },
      async controlTransferOut(req,bytes){
       return window.dfuOp('controlTransferOut',[req,Array.from(bytes)]);
      },
     };
     return device;
    }
   }});
  });
  const app=path.resolve(__dirname,'../FriendsPad.html');
  await p.goto(pathToFileURL(app).href);
  await p.locator('[data-tab=firmware]').click();
  assert.equal(await p.locator('#firmwareVersion').textContent(),'v1.53.0');
  const downloadEvent=p.waitForEvent('download');
  await p.locator('#dlkit').click();
  const download=await downloadEvent;
  assert.equal(download.suggestedFilename(),'FriendsPad-Windows-Flash.zip');
  const expected=JSON.parse(fs.readFileSync(app,'utf8').match(/const firmwareFiles=(\{[^\n]+\});/)[1]);
  assert.deepEqual(fs.readFileSync(await download.path()),Buffer.from(expected.kit,'base64'));
  await p.locator('#restartDfu').click();
  await p.waitForFunction(()=>document.querySelector('#flashStatus').textContent.includes('serial port disconnected'));
  assert.deepEqual(await p.evaluate(()=>window.restartLog),[1200,false,'closed']);
  assert.equal(picked,0,'requesting restart must leave bootloader selection to the user');
  assert.equal(actual.received.length,0);
  await p.locator('#pickDfu').click();
  await p.locator('#flashDialog').waitFor();
  assert(actual.received.length===0,'selection must not start writing');
  await p.locator('#cancelFlash').click();
  assert(actual.received.length===0,'cancellation must not start writing');
  assert.equal(actual.restartRequests,0);
  await p.locator('#pickDfu').click();
  await p.locator('#writeFirmware').click();
  await p.waitForFunction(()=>document.querySelector('#flashStatus').textContent.includes('Restart requested'),null,{timeout:60000});
  await p.waitForFunction(()=>!document.querySelector('#pickDfu').disabled);
  assert.equal(picked,2);
  assert.deepEqual(Buffer.concat(actual.received),image);
  assert.equal(actual.reads,Math.ceil(image.length/64));
  assert.equal(actual.restartRequests,1);
  assert(actual.closed&&errors.length===0);
  await p.screenshot({path:path.join(out,channel+'-flash.png'),fullPage:true});
  await p.locator('#pickDfu').click();
  await p.waitForFunction(()=>document.querySelector('#flashStatus').textContent.includes('re-enter DFU'));
  assert(await p.locator('#flashDialog').isHidden());
  assert.equal(actual.received.length,0);
  console.log('PASS '+channel+' serial restart, browser USB filter, confirmation, cancellation, application readback, DFU detach and close.');
 }finally{await browser.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
