'use strict';
const path=require('node:path');
const {readFile,writeFile,mkdir,unlink,access}=require('node:fs/promises');
const {spawn}=require('node:child_process');
const {locateTool,runTool,updater,validateImage,sha}=require('./dfu.cjs');
const {startServer}=require('./server.cjs');
const root=path.resolve(__dirname,'..');
const appName='FriendsPad.html';
const pinnedUrl='https://downloads.arduino.cc/tools/dfu-util-0.11-arduino5-windows_386.tar.gz';
const pinnedSha='6451E16BF77600FE2436C8708AB4B75077C49997CF8BEDF03221D9D6726BB641';

async function installTool(){
  if(process.platform!=='win32')throw Error('The portable DFU download targets Windows.');
  try{console.log('Using '+await locateTool());return;}catch{}
  const folder=path.join(process.env.LOCALAPPDATA,'FriendsPad','Tools','dfu-util-0.11.0-arduino5');
  await mkdir(folder,{recursive:true});
  const archive=path.join(folder,'dfu-'+process.pid+'.tar.gz');
  try{
    console.log('Downloading the pinned Arduino DFU utility…');
    const response=await fetch(pinnedUrl,{signal:AbortSignal.timeout(25000),redirect:'error'});
    if(!response.ok||Number(response.headers.get('content-length'))>571340)throw Error('DFU download failed.');
    const reader=response.body.getReader();
    const pieces=[];
    let length=0;
    for(;;){
      const item=await reader.read();
      if(item.done)break;
      pieces.push(item.value);
      length+=item.value.length;
      if(length>571340){await reader.cancel();throw Error('Unexpected DFU download size.');}
    }
    const bytes=Buffer.concat(pieces);
    if(bytes.length!==571340||sha(bytes)!==pinnedSha)throw Error('DFU download checksum mismatch.');
    await writeFile(archive,bytes,{flag:'wx'});
    await runTool(path.join(process.env.SystemRoot,'System32','tar.exe'),
        ['-xzf',archive,'-C',folder,'windows_386/dfu-util.exe']);
    console.log('DFU utility verified at '+await locateTool());
  }finally{await unlink(archive).catch(()=>{});}
}
async function browser(url) {
  const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA];
  for(const root of roots.filter(Boolean)){
    const exe=path.join(root,'Mozilla Firefox','firefox.exe');
    try{await access(exe);}catch{continue;}
    const process=spawn(exe,[url],{stdio:'ignore',windowsHide:false});
    process.once('error',()=>console.log('Open the local URL above in Firefox.'));
    process.unref();
    return;
  }
  console.log('Open the local URL above in desktop Firefox 151 or later.');
}
async function main(){
  if(process.argv.includes('--fetch-dfu'))return installTool();
  const image=await readFile(path.join(root,'FriendsPad-RA4M1.bin'));
  const hash=(await readFile(path.join(root,'FriendsPad-RA4M1.bin.sha256'),'utf8')).trim();
  validateImage(image,hash);
  const run=async(args,options)=>runTool(await locateTool(),args,options);
  const target=updater({run,image});
  if(process.argv.includes('--check')){
    console.log('Firmware verified '+hash);
    try{console.log(JSON.stringify(await target.probe()));}
    catch(error){console.log(error.message);}
    return;
  }
  const html=await readFile(path.join(root,appName));
  const service=await startServer({html,firmwareHash:hash.toLowerCase(),updater:target});
  console.log('FriendsPad Firefox launcher');
  console.log('Keep this window open while configuring or flashing.');
  console.log(service.url);
  if(!process.argv.includes('--no-open'))await browser(service.url);
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
