const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const release=fs.readFileSync(path.resolve(__dirname,'../FriendsPad-RA4M1.bin'));
const source=fs.readFileSync(path.resolve(__dirname,'../web/dfu.js'),'utf8');
const env={Uint8Array,DataView,Date,Promise,setTimeout,clearTimeout,Error,crypto:crypto.webcrypto,atob};
vm.createContext(env);
vm.runInContext(source+'\nthis.exports={XiaoDfu,parseBootDescriptor,validatedFirmware,requestXiaoDfuRestart};',env);
const {XiaoDfu,parseBootDescriptor,validatedFirmware,requestXiaoDfuRestart}=env.exports;
// Captured from the Seeed Renesas 1.2.0 bundled XIAORA4M1 loader hex.
const descriptor=Buffer.from('0902240001010080320904000000fe0102040904000100fe010205092107e80340000101','hex');
const asView=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
async function checkSerialRestart(){
  const serial=new EventTarget(), trace=[];
  const port={
    connected:true,
    getInfo:()=>({usbVendorId:0x2886,usbProductId:0x0049}),
    async open(options){trace.push(options.baudRate);},
    async setSignals(options){trace.push(options.dataTerminalReady);detach(this);},
    async close(){trace.push('closed');}
  };
  function detach(target){
    const event=new Event('disconnect');
    Object.defineProperty(event,'target',{value:target});
    serial.dispatchEvent(event);
  }
  assert.equal(await requestXiaoDfuRestart(port,serial,2),true);
  assert.deepEqual(trace,[1200,false,'closed']);
  trace.length=0;
  const early={...port,async open(options){trace.push(options.baudRate);detach(this);throw Error('Device disappeared');}};
  assert.equal(await requestXiaoDfuRestart(early,serial,2),true);
  assert.deepEqual(trace,[1200]);
  trace.length=0;
  const other={...port,async setSignals(options){trace.push(options.dataTerminalReady);detach(port);}};
  assert.equal(await requestXiaoDfuRestart(other,serial,2),false);
  assert.deepEqual(trace,[1200,false,'closed']);
  const busy={...port,async open(){throw Error('Serial port busy');}};
  await assert.rejects(requestXiaoDfuRestart(busy,serial,2),/Serial port busy/);
  trace.length=0;
  const unsupported={...port,getInfo:()=>({usbVendorId:0x2886,usbProductId:0x8049})};
  await assert.rejects(requestXiaoDfuRestart(unsupported,serial,2),/Choose the XIAO RA4M1 serial port/);
  assert.deepEqual(trace,[]);
  console.log('PASS serial bootloader restart targeting, DTR, early detach and connection failure');
}
class Bootloader {
  constructor(){
    this.vendorId=0x2886;this.productId=0x8049;
    const alt=[{alternateSetting:0,interfaceClass:0xfe,interfaceSubclass:1,interfaceProtocol:2},{alternateSetting:1}];
    this.configuration={configurationValue:1,interfaces:[{interfaceNumber:0,alternates:alt,alternate:alt[1]}]};
    this.state=2;this.mode=null;this.received=[];this.reads=0;this.closed=false;
    this.restartRequests=0;this.stallDetach=false;
    this.faultOffset=-1;this.badWrite=-1;
  }
  async open(){this.opened=true;}
  async claimInterface(i){assert.equal(i,0);}
  async selectAlternateInterface(i,a){
    assert.equal(i,0);assert.equal(a,0);
    this.configuration.interfaces[0].alternate=this.configuration.interfaces[0].alternates[0];
  }
  async releaseInterface(i){assert.equal(i,0);}
  async close(){this.closed=true;this.opened=false;}
  actual(req){
    assert.equal(req.requestType,'class');
    assert.equal(req.recipient,'interface');
    assert.equal(req.index,0);
    assert.equal(this.configuration.interfaces[0].alternate.alternateSetting,0);
  }
  async controlTransferIn(req,len){
    if(req.requestType==='standard'){
      assert.equal(req.request,6);assert.equal(req.value,0x0200);
      return {status:'ok',data:asView((this.customDescriptor||descriptor).subarray(0,len))};
    }
    this.actual(req);
    if(req.request===3){
      assert.equal(len,6);
      if(this.state===4){
        this.state=5;
        return {status:'ok',data:asView(Uint8Array.of(0,1,0,0,4,0))};
      }
      if(this.state===7){
        this.state=2;
        return {status:'ok',data:asView(Uint8Array.of(0,1,0,0,7,0))};
      }
      return {status:'ok',data:asView(Uint8Array.of(this.code||0,0,0,0,this.state,0))};
    }
    assert.equal(req.request,2);assert.equal(len,64);
    assert.equal(req.value,this.reads++);
    this.state=9;
    const answer=new Uint8Array(64).fill(255);
    const previous=this.received[req.value];
    answer.set(previous);
    if(req.value===this.faultOffset)answer[0]^=1;
    return {status:'ok',data:asView(answer)};
  }
  async controlTransferOut(req,bytes){
    this.actual(req);
    if(req.request===1){
      if(req.value===this.badWrite)return {status:'stall',bytesWritten:0};
      assert.equal(req.value,this.received.length);
      if(bytes.length){
        assert(this.state===2||this.state===5);
        this.received.push(new Uint8Array(bytes));
        this.state=req.value%16===0?4:5;
      }else{
        assert.equal(this.state,5);
        this.state=7;
      }
    }else if(req.request===0){
      assert.equal(this.state,2);
      assert.equal(req.value,1000);
      assert.equal(bytes.length,0);
      assert(this.reads>0);
      assert.equal(this.reads,this.received.length);
      this.restartRequests++;
      if(this.stallDetach)return {status:'stall',bytesWritten:0};
    }else if(req.request===6||req.request===4){
      if(req.request===6&&this.stallAbort)return {status:'stall',bytesWritten:0};
      this.state=2;
    }
    else throw Error('Unexpected DFU request');
    return {status:'ok',bytesWritten:bytes.byteLength};
  }
}
module.exports={Bootloader,descriptor};
if(require.main===module)(async()=>{
  const files={bin:release.toString('base64'),sha256:crypto.createHash('sha256').update(release).digest('hex')};
  const firmware=await validatedFirmware(files);
  await assert.rejects(validatedFirmware({...files,sha256:'0'.repeat(64)}),/checksum/);
  assert.equal(parseBootDescriptor(asView(descriptor)).transferSize,64);
  const corrupt=Buffer.from(descriptor);corrupt[14]=0;
  assert.throws(()=>parseBootDescriptor(asView(corrupt)),/differs/);
  const device=new Bootloader(), session=new XiaoDfu(device);
  const progress=[];
  assert.equal(await session.write(firmware,(...p)=>progress.push(p)),true);
  await session.close();
  assert(device.closed);
  assert.deepEqual(Buffer.concat(device.received),release);
  assert.equal(device.reads,Math.ceil(release.length/64));
  assert.equal(device.restartRequests,1);
  assert.equal(progress.at(-2)[0],'Verifying');
  assert.equal(progress.at(-1)[0],'Restarting');
  assert.equal(progress.at(-1)[1],progress.at(-1)[2]);
  const interrupted=new Bootloader();interrupted.badWrite=2;
  await assert.rejects(new XiaoDfu(interrupted).write(firmware.subarray(0,500),()=>{}),/Incomplete write/);
  const wrongRead=new Bootloader();wrongRead.faultOffset=2;
  await assert.rejects(new XiaoDfu(wrongRead).write(firmware.subarray(0,500),()=>{}),/Readback failed/);
  assert.equal(interrupted.restartRequests,0);
  assert.equal(wrongRead.restartRequests,0);
  const detachStall=new Bootloader();detachStall.stallDetach=true;
  const detachSession=new XiaoDfu(detachStall);
  assert.equal(await detachSession.write(firmware.subarray(0,500),()=>{}),false);
  await detachSession.close();
  assert.equal(detachStall.restartRequests,1);
  assert(detachStall.closed);
  const abortStall=new Bootloader();abortStall.stallAbort=true;
  const abortSession=new XiaoDfu(abortStall);
  assert.equal(await abortSession.write(firmware.subarray(0,500),()=>{}),false);
  await abortSession.close();
  assert.equal(abortStall.restartRequests,0);
  assert(abortStall.closed);
  const stale=new Bootloader();stale.state=5;
  await assert.rejects(new XiaoDfu(stale).write(firmware.subarray(0,500),()=>{}),/Re-enter DFU/);
  const wrongDevice=new Bootloader();wrongDevice.productId=0x0049;
  await assert.rejects(new XiaoDfu(wrongDevice).write(firmware,()=>{}),/Choose the XIAO/);
  console.log('PASS stock descriptor, image hash, all DFU blocks, manifest, constant-size readback, detach and failure paths');
  await checkSerialRestart();
})().catch(e=>{console.error(e);process.exitCode=1;});
