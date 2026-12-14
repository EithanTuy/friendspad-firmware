const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
const {pack}=require('./zip.cjs');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const version=read('../FriendsPad/PadCore.h').match(/#define FP_FIRMWARE_VERSION "(\d+\.\d+\.\d+)"/);
if(!version)throw Error('The firmware version is missing.');
const configuratorVersion='1.56.0';
const images=['Spiral','Brutal','Vector'].map((model,index)=>{
  const file=path.join(__dirname,'../../slim/models',model,'views/Front.png');
  if(fs.existsSync(file)) return 'data:image/png;base64,'+fs.readFileSync(file).toString('base64');
  // Release kits contain the original PNGs inline in the standalone app.
  const packed=read('../FriendsPad.html').match(/const images=(\[.*?\]);/);
  if(!packed)throw Error('Restore the original FriendsPad.html before rebuilding.');
  const image=JSON.parse(packed[1])[index];
  if(!/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(image))throw Error('Invalid case image');
  return image;
});
const firmwareDir=path.resolve(__dirname,'..');
const bin=fs.readFileSync(path.join(firmwareDir,'FriendsPad-RA4M1.bin'));
const sha256=createHash('sha256').update(bin).digest('hex');
if(sha256!==read('../FriendsPad-RA4M1.bin.sha256').trim().toLowerCase())throw Error('Firmware checksum mismatch.');
const names=['FriendsPad-RA4M1.bin','FriendsPad-RA4M1.bin.sha256','Flash-FriendsPad.cmd','Open-FriendsPad-Firefox.cmd',
  'START-HERE.txt','COMPATIBILITY.md','README.md',
  ...['FriendsPad','companion','profiles','third-party'].flatMap(dir=>fs.readdirSync(path.join(firmwareDir,dir)).sort().map(file=>dir+'/'+file))];
const font=read('../FriendsPad/Display.h').match(/font\[\]\[5\]=\{(.*?)\};/s);
if(!font)throw Error('The OLED font is missing.');
const oledGlyphs=JSON.parse('['+font[1].replaceAll('{','[').replaceAll('}',']')+']');
const script=['dfu.js','serial.js','hall-tuning.js','ui.js','sequence.js','sequence-labels.js','sayo-picture-format.js','sayo-files.js','oled-animation.js','advanced.js','sayo-bindings.js','key-patterns.js','gbk.js','assets.js','sequence-backup.js','sequence-backup-ui.js','sequence-commands.js','sequence-editor.js','sayo-hall.js','sayo-socd.js','sayo-pictures.js','dks.js','timed-actions.js','screen-preview.js','hall-curve.js','vault-crypto.js','vault.js','app.js','downloads.js','local-dfu.js','flash-ui.js'].map(read).join('\n');
const render=kit=>read('index.html')
  .replace('/* PAD_STYLE */',()=>read('pad.css')+'\n'+read('console.css'))
  .replace('/* PAD_SCRIPT */',()=>"'use strict';\nconst configuratorVersion="+JSON.stringify(configuratorVersion)+';\nconst buildVersion='+JSON.stringify(version[1])+';\nconst images='+JSON.stringify(images)+';\nconst firmwareFiles='+
    JSON.stringify({bin:bin.toString('base64'),kit,sha256})+';\nconst oledGlyphs='+JSON.stringify(oledGlyphs)+';\n'+script);
// The downloaded launcher serves the same app without another copy of its own archive.
const files=names.map(name=>[name,fs.readFileSync(path.join(firmwareDir,name))]);
files.push(['FriendsPad.html',Buffer.from(render(''))]);
const html=render(pack(files).toString('base64'));
fs.writeFileSync(path.join(__dirname,'../FriendsPad.html'),html);
console.log('FriendsPad.html · '+Buffer.byteLength(html)+' bytes · all assets inline');
