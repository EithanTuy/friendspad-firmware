// Seeed Renesas 1.2.0 XIAO RA4M1 bootloader. Interface 0, alternate 0 is
// code flash from 0x4000. Alternate 1 addresses data flash and is never used.
const RA4M1_CDC = {usbVendorId:0x2886,usbProductId:0x0049};
const RA4M1_DFU = {vendorId:0x2886,productId:0x8049};
const APP_START=0x4000;
const APP_END=0x40000;
const DFU_REQ = {detach:0,download:1,upload:2,status:3,abort:6};
const DFU_STATE = {idle:2,downloadSync:3,busy:4,downloadIdle:5,manifestSync:6,manifest:7,uploadIdle:9,error:10};
function milliseconds(ms) {
  return new Promise(resolve=>setTimeout(resolve,ms));
}
async function requestXiaoDfuRestart(port,serial,disconnectMs=1800) {
  const {usbVendorId,usbProductId}=port.getInfo();
  if(usbVendorId!==RA4M1_CDC.usbVendorId||usbProductId!==RA4M1_CDC.usbProductId)
    throw Error('Choose the XIAO RA4M1 serial port.');
  if(port.connected===false)throw Error('The XIAO serial port is disconnected.');
  let disappeared=false, resolveDisconnect, timer;
  const disconnected=new Promise(resolve=>{resolveDisconnect=resolve;});
  const onDisconnect=event=>{
    if(event.target!==port)return;
    disappeared=true;
    resolveDisconnect();
  };
  serial.addEventListener('disconnect',onDisconnect);
  try{
    let opened=false, failure;
    try{
      // The Seeed core checks for 1200 baud with DTR deasserted.
      await port.open({baudRate:1200});
      opened=true;
      if(!disappeared&&port.connected!==false)await port.setSignals({dataTerminalReady:false});
    }catch(error){failure=error;}
    if(opened){
      try{await port.close();}
      catch(error){failure??=error;}
    }
    // The USB interface can vanish during open(), setSignals(), or close().
    if(!disappeared&&port.connected!==false)
      await Promise.race([disconnected,new Promise(resolve=>{timer=setTimeout(resolve,disconnectMs);})]);
    if(disappeared||port.connected===false)return true;
    if(failure)throw failure;
    return false;
  }finally{
    clearTimeout(timer);
    serial.removeEventListener('disconnect',onDisconnect);
  }
}
async function timed(promise,label,timeout=8000) {
  let timer;
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error(label+' timed out. Re-enter DFU mode and try again.')),timeout);
    })]);
  }finally{clearTimeout(timer);}
}
async function validatedFirmware(files=firmwareFiles) {
  const bytes=Uint8Array.from(atob(files.bin),c=>c.charCodeAt(0));
  if(bytes.length<1024||bytes.length>APP_END-APP_START)throw Error('Firmware length is invalid.');
  const vector=new DataView(bytes.buffer), sp=vector.getUint32(0,true), pc=vector.getUint32(4,true);
  if(sp<0x20000000 || sp>0x20008000 || (sp&7) || !(pc&1) ||
     pc<=APP_START || pc>=APP_START+bytes.length)throw Error('Firmware target is invalid.');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const hash=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==files.sha256)throw Error('Firmware checksum mismatch. Open a clean copy of the HTML.');
  return bytes;
}
function parseBootDescriptor(data) {
  if(data.byteLength<9 || data.getUint8(1)!==2 || data.getUint16(2,true)!==data.byteLength) {
    throw Error('Unexpected bootloader USB configuration.');
  }
  let codeInterface=false, descriptor=null;
  for(let start=0;start<data.byteLength;){
    const length=data.getUint8(start);
    if(length<2||start+length>data.byteLength)throw Error('Invalid USB descriptor.');
    const type=data.getUint8(start+1);
    if(type===4 && length>=9 && data.getUint8(start+2)===0 && data.getUint8(start+3)===0){
      codeInterface=[0xfe,1,2].every((value,i)=>data.getUint8(start+5+i)===value);
    }
    if(type===0x21 && length===9){
      descriptor={
        attributes:data.getUint8(start+2),
        transferSize:data.getUint16(start+5,true),
        version:data.getUint16(start+7,true)
      };
    }
    start+=length;
  }
  if(!codeInterface||!descriptor||descriptor.transferSize!==64||
     descriptor.attributes!==7||descriptor.version!==0x0101) {
    throw Error('This DFU device differs from the supported XIAO RA4M1 bootloader.');
  }
  return descriptor;
}
class XiaoDfu {
  constructor(device) {this.device=device;this.claimed=false;}
  async open() {
    const d=this.device;
    if(d.vendorId!==RA4M1_DFU.vendorId||d.productId!==RA4M1_DFU.productId)
      throw Error('Choose the XIAO RA4M1 DFU device.');
    await timed(d.open(),'Opening USB');
    if(d.configuration?.configurationValue!==1)await timed(d.selectConfiguration(1),'Selecting USB configuration');
    const intf=d.configuration.interfaces.find(i=>i.interfaceNumber===0);
    const expected=intf?.alternates.find(a=>a.alternateSetting===0 && a.interfaceClass===0xfe && a.interfaceSubclass===1 && a.interfaceProtocol===2);
    if(!expected)throw Error('Could not find the XIAO code-flash interface.');
    await timed(d.claimInterface(0),'Claiming DFU');
    this.claimed=true;
    if(intf.alternate.alternateSetting!==0)await timed(d.selectAlternateInterface(0,0),'Selecting code flash');
    const req={requestType:'standard', recipient:'device',request:6,value:0x0200,index:0};
    const prefix=await timed(d.controlTransferIn(req,9),'Reading the USB configuration');
    if(prefix.status!=='ok'||prefix.data?.byteLength!==9)throw Error('Unable to read the DFU descriptor.');
    const size=prefix.data.getUint16(2,true);
    if(size<9||size>512)throw Error('Unexpected DFU configuration size.');
    const response=await timed(d.controlTransferIn(req,size),'Reading the DFU descriptor');
    if(response.status!=='ok'||!response.data)throw Error('Unable to read the full DFU descriptor.');
    return parseBootDescriptor(response.data);
  }
  setup(request,value=0) {
    return {requestType:'class',recipient:'interface',request,value,index:0};
  }
  async input(req,length,block=0) {
    const answer=await timed(this.device.controlTransferIn(this.setup(req,block),length),'Reading DFU');
    if(answer.status!=='ok'||answer.data?.byteLength!==length)throw Error('Incomplete read from the DFU bootloader.');
    return answer.data;
  }
  async output(req,value,data=new Uint8Array()) {
    const answer=await timed(this.device.controlTransferOut(this.setup(req,value),data),'Writing DFU');
    if(answer.status!=='ok'||answer.bytesWritten!==data.byteLength)throw Error('Incomplete write to the DFU bootloader.');
  }
  async status() {
    const info=await this.input(DFU_REQ.status,6);
    return {
      code:info.getUint8(0), wait:info.getUint16(1,true)+65536*info.getUint8(3),
      state:info.getUint8(4)
    };
  }
  async until(final, interim, phase) {
    const end=Date.now()+9000;
    do {
      const s=await this.status();
      if(s.code || s.state===DFU_STATE.error){
        throw Error(phase+' failed with DFU status 0x'+s.code.toString(16).padStart(2,'0')+'.');
      }
      if(s.state===final)return;
      if(!interim.includes(s.state))throw Error(phase+' stopped in unexpected DFU state '+s.state+'.');
      if(s.wait>10000)throw Error(phase+' returned an invalid DFU poll interval.');
      await milliseconds(Math.max(s.wait,1));
    }while(Date.now()<end);
    throw Error(phase+' did not finish on time.');
  }
  async write(bytes,progress) {
    const {transferSize:size}=await this.open();
    const start=await this.status();
    // A cancelled write can leave stale buffered bytes in the bootloader.
    // A hardware re-entry starts with a fresh flash write buffer.
    if(start.code || start.state!==DFU_STATE.idle)throw Error('Re-enter DFU mode before starting a new write.');
    await this.until(DFU_STATE.idle,[],'Starting DFU');
    const count=Math.ceil(bytes.length/size);
    for(let block=0;block<count;block++){
      const chunk=bytes.subarray(block*size,(block+1)*size);
      await this.output(DFU_REQ.download,block,chunk);
      await this.until(DFU_STATE.downloadIdle,[DFU_STATE.downloadSync,DFU_STATE.busy],'Programming block '+(block+1));
      progress('Writing',block+1,count);
    }
    await this.output(DFU_REQ.download,count);
    await this.until(DFU_STATE.idle,[DFU_STATE.manifestSync,DFU_STATE.manifest],'Finalizing the image');
    for(let block=0;block<count;block++){
      // Keep the read size constant. The vendor callback calculates the flash
      // address as block number times requested size, even on the final block.
      const result=await this.input(DFU_REQ.upload,size,block);
      const chunk=bytes.subarray(block*size,(block+1)*size);
      for(let i=0;i<chunk.length;i++){
        if(result.getUint8(i)!==chunk[i])throw Error('Readback failed at firmware byte '+(block*size+i)+'.');
      }
      progress('Verifying',block+1,count);
    }
    // The stock XIAO bootloader resets after acknowledging DFU_DETACH.
    // A failed restart request does not invalidate the application readback.
    progress('Restarting',count,count);
    try{
      await this.output(DFU_REQ.abort,0);
      await this.until(DFU_STATE.idle,[],'Leaving DFU upload mode');
      await this.output(DFU_REQ.detach,1000);
      return true;
    }catch{return false;}
  }
  async close() {
    try{if(this.claimed)await timed(this.device.releaseInterface(0),'Releasing DFU',1000);}catch{}
    try{if(this.device.opened)await timed(this.device.close(),'Closing USB',1000);}catch{}
  }
}
