'use strict';
const {spawn}=require('node:child_process');
const {mkdtemp, readFile, unlink, rmdir, writeFile}=require('node:fs/promises');
const path=require('node:path');
const {tmpdir}=require('node:os');
const {createHash}=require('node:crypto');

const stockOptions=['--device',',2886:8049','--cfg','1','--intf','0','--alt','0'];
const bootHash='B37F56750291CEE4BAA33C5D03426160D03A67D622561905ADCC4247E2C1A01F';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase();

async function locateTool(home=process.env.LOCALAPPDATA) {
  if(!home)throw Error('The companion needs a Windows local application data folder.');
  const candidates=[
    path.join(home,'FriendsPad','Tools','dfu-util-0.11.0-arduino5','windows_386','dfu-util.exe'),
    path.join(home,'Arduino15','packages','arduino','tools','dfu-util','0.11.0-arduino5','dfu-util.exe')
  ];
  for(const filename of candidates){
    try{if(sha(await readFile(filename))===bootHash)return filename;}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  throw Error('The verified DFU tool is missing. Use the launcher’s Download option.');
}
function runTool(file,args,{timeout=15000,onOutput=()=>{}}={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(file,args,{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output='',timedOut=false;
    const timer=setTimeout(()=>{timedOut=true;child.kill();},timeout);
    function consume(data){
      const str=data.toString('utf8');
      output=(output+str).slice(-32_768);
      onOutput(str);
    }
    child.stdout.on('data',consume);
    child.stderr.on('data',consume);
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('close',code=>{
      clearTimeout(timer);
      if(timedOut)reject(Error('The DFU tool timed out. Reconnect the keypad in DFU mode before retrying.'));
      else if(code!==0)reject(Error('The DFU tool stopped. '+output.trim().split(/\r?\n/).slice(-3).join(' ').slice(0,375)));
      else resolve(output);
    });
  });
}
function getDevices(output) {
  const devices=[];
  for(const line of output.split(/\r?\n/)){
    if(!/^Found DFU:\s+\[2886:8049\]/i.test(line))continue;
    const field=name=>line.match(new RegExp('\\b'+name+'=([^, ]+)','i'))?.[1];
    const raw=name=>line.match(new RegExp('\\b'+name+'="([^"]*)"','i'))?.[1];
    const devnum=field('devnum'),usbPath=raw('path'),serial=raw('serial'),label=raw('name');
    if(field('intf')!=='0'||field('alt')!=='0'||field('cfg')!=='1')continue;
    if(!/^[0-9]{1,6}$/.test(devnum||'')||!/^[0-9.-]{1,64}$/.test(usbPath||'')||
       !/^@CodeFlash(?:\s|$)/.test(label||'')) {
      throw Error('A XIAO bootloader was found, but its code-flash interface could not be verified.');
    }
    const safeSerial=/^[0-9A-Za-z._-]{1,72}$/.test(serial||'')?serial:null;
    devices.push({devnum,path:usbPath,serial:safeSerial,label});
  }
  return devices;
}
function identity(device){
  return JSON.stringify([device.devnum,device.path,device.serial,device.label]);
}
function reportProgress(onProgress,phase,part){
  const match=Array.from(part.matchAll(/\b(\d{1,3})%/g)).at(-1);
  if(match)onProgress(phase,Math.min(100,Number(match[1])));
}
function updater({run,image,prepareTemp=mkdtemp}){
  const attempted=new Set();
  const list=async()=>getDevices(await run([...stockOptions,'--list']));
  async function probe(){
    const devices=await list();
    if(!devices.length){attempted.clear();throw Error('No XIAO RA4M1 DFU bootloader found. Check BOOT, the data cable, and WinUSB on PID 8049.');}
    if(devices.length!==1)throw Error('Connect exactly one XIAO RA4M1 bootloader before programming.');
    if(attempted.has(identity(devices[0])))throw Error('Re-enter DFU mode by unplugging and reconnecting this XIAO before another write.');
    return devices[0];
  }
  async function restartApplication(current,flags){
    try{
      const devices=await list();
      if(devices.length!==1||identity(devices[0])!==identity(current))return false;
      const reply=await run([...flags,'--detach'],{timeout:5000});
      // dfu-util can exit successfully after reporting that DFU_DETACH failed.
      return !/can(?:'t|not) detach|error detaching/i.test(reply);
    }catch{return false;}
  }
  async function write(selected,onProgress){
    const current=await probe();
    if(identity(selected)!==identity(current))throw Error('The selected XIAO changed. Select the bootloader again.');
    const flags=[...stockOptions,'--devnum',current.devnum,'--path',current.path,'--transfer-size','64'];
    if(current.serial)flags.push('--serial',','+current.serial);
    const folder=await prepareTemp(path.join(tmpdir(),'FriendsPad DFU '));
    const appPath=path.join(folder,'application.bin');
    const readPath=path.join(folder,'readback.bin');
    try{
      await writeFile(appPath,image,{flag:'wx'});
      attempted.add(identity(current));
      onProgress('Writing',0);
      await run([...flags,'--download',appPath],{timeout:150000,onOutput:p=>reportProgress(onProgress,'Writing',p)});
      onProgress('Verifying',0);
      const readSize=Math.ceil(image.length/64)*64;
      await run([...flags,'--upload-size',String(readSize),'--upload',readPath],
                {timeout:90000,onOutput:p=>reportProgress(onProgress,'Verifying',p)});
      const observed=await readFile(readPath);
      if(observed.length!==readSize||!observed.subarray(0,image.length).equals(image)){
        throw Error('Firmware readback differed from the written image. Reconnect in DFU before retrying.');
      }
      onProgress('Restarting',100);
      const restartRequested=await restartApplication(current,flags);
      onProgress('Verified',100);
      return restartRequested;
    }finally{
      await Promise.allSettled([unlink(appPath),unlink(readPath)]);
      await rmdir(folder).catch(()=>{});
    }
  }
  return {probe,write};
}
function validateImage(bytes,expected) {
  if(!/^[\da-f]{64}$/i.test(expected)||sha(bytes)!==expected.toUpperCase())throw Error('The bundled firmware checksum does not match.');
  const appStart=0x4000;
  if(bytes.length<1024||bytes.length>0x40000-appStart)throw Error('Firmware size is outside the RA4M1 application region.');
  const stack=bytes.readUInt32LE(0), entry=bytes.readUInt32LE(4);
  if(stack<0x20000000||stack>0x20008000||(stack&7)||entry<=appStart||
     entry>=appStart+bytes.length||!(entry&1))throw Error('The firmware has an unexpected RA4M1 vector table.');
}
module.exports={locateTool,runTool,getDevices,identity,updater,validateImage,sha};
