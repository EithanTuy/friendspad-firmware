const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {backupFile,scriptJson}=require('./sayo-files.cjs');

const context=vm.createContext({TextEncoder,TextDecoder,atob,btoa,$:()=>({})});
for(const name of ['sequence.js','sequence-labels.js','sayo-picture-format.js','sayo-files.js','oled-animation.js']){
  const file=path.join(__dirname,'../web',name);
  vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
}
const {decodeSequenceLabels,encodeSequenceLabels,validSequenceLabels,importSequenceLabel,
  decodeSayoJson,readSayoBackup,readSayoScriptFile}=context;
const labels=['Sound check','音量 ↓','🙂'.repeat(6),'x'.repeat(24)];
const encoded=encodeSequenceLabels(labels);
assert.equal(encoded.length,128);
assert.deepEqual(Array.from(decodeSequenceLabels(encoded)),labels);
assert(!validSequenceLabels([...labels.slice(0,3),'x'.repeat(25)]));
assert(!validSequenceLabels([...labels.slice(0,3),'\nA']));
assert(!validSequenceLabels([...labels.slice(0,3),'\udc00']));
assert.equal(importSequenceLabel('x'.repeat(23)+'音量'),'x'.repeat(23));
assert.equal(importSequenceLabel('   Press\tRelease  '),'Press Release');
const corrupt=Buffer.from(encoded,'base64');
corrupt.set([0,88],0);
assert.throws(()=>decodeSequenceLabels(corrupt.toString('base64')),/invalid sequence names/);
assert.throws(()=>decodeSequenceLabels('A'.repeat(127)),/invalid sequence names/);
const details={};
assert.equal(readSayoScriptFile(Buffer.from(scriptJson),'Named.JSON',details),decodeSayoJson(scriptJson));
assert.equal(details.title,'Call twice');
assert.deepEqual(Array.from(readSayoBackup(backupFile).entries.slice(0,2),entry=>entry.title),['First key','Second transfer']);
console.log('PASS UTF-8 sequence name encoding, byte bounds, and Sayo backup and JSON title extraction');
