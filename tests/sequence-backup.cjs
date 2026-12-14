const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const context=vm.createContext({TextEncoder,TextDecoder,atob,btoa,$:()=>({})});
const modules=[
  ['hall-tuning.js'],['sequence.js'],['sequence-labels.js'],['sayo-files.js'],['oled-animation.js'],['advanced.js','const extended='],
  ['sayo-bindings.js','const sayoBindingInputs='],['sequence-backup.js']
];
vm.runInContext('const bindings={has:()=>true};const equal=(a,b)=>a.length===b.length&&a.every((item,index)=>item===b[index]);',context);
for(const [name,end] of modules){
  const source=fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
  const stop=end?source.indexOf(end):source.length;
  assert(stop>=0);
  vm.runInContext(source.slice(0,stop),context,{filename:name});
}
const {extDefaults,readSequenceBytes,writeSequenceBytes,parseSequence,bytesHex,
  makeSequenceBackup,readSequenceBackup,stageSequenceBackup,sequenceBackupName}=context;
const sequence=(source)=>parseSequence(source,()=>true,23);
const write=(profile,slot,source)=>writeSequenceBytes(profile,slot,sequence(source));
const get=(profile,slot)=>bytesHex(readSequenceBytes(profile,slot));
const roundTrip=file=>readSequenceBackup(JSON.stringify(file));
const labels=['Loop','Unrelated','Exit','Retry'];

const profile=extDefaults();
write(profile,0,'down 4 40\nup 4 0\njump-sequence 4');
write(profile,1,'sleep 999\nexit');
write(profile,3,'jump-sequence 1');
const file=makeSequenceBackup(profile,0,labels);
assert.deepEqual(Array.from(file.programs,entry=>[entry.slot,entry.name]),[[0,'Loop'],[3,'Retry']]);
assert.deepEqual(Object.keys(file),['format','root','programs']);
const parsed=roundTrip(file);
assert.equal(parsed.fixed,false);
const target=extDefaults();
write(target,0,'sleep 900\nexit');
const before=bytesHex(target);
const restored=stageSequenceBackup(target,parsed,2);
assert.deepEqual(Array.from(restored.targets),[2,1]);
assert.deepEqual(Array.from(restored.titles),['Loop','Retry']);
assert.equal(get(restored.draft,2),bytesHex(sequence('down 4 40\nup 4 0\njump-sequence 2')));
assert.equal(get(restored.draft,1),bytesHex(sequence('jump-sequence 3')));
assert.equal(get(restored.draft,0),get(target,0));
assert.equal(bytesHex(target),before);
assert.deepEqual(Array.from(stageSequenceBackup(restored.draft,parsed,2).targets),[2,1]);

const broken=structuredClone(file);
broken.programs.pop();
assert.throws(()=>roundTrip(broken),/missing sequence slot 4/);
const duplicates=structuredClone(file);
duplicates.programs.push(duplicates.programs[0]);
assert.throws(()=>roundTrip(duplicates),/invalid or repeated slot/);
const invalid=structuredClone(file);
invalid.programs[0].steps='ff'.repeat(288);
assert.throws(()=>roundTrip(invalid),/sequence names and commands/);
assert.throws(()=>readSequenceBackup('a'.repeat(9000)),/8 KB/);
assert.throws(()=>roundTrip({format:'FriendsPad/1'}),/Choose a FriendsPad sequence backup/);
for(const slot of [1,3])write(target,slot,'sleep 808\nexit');
const full=bytesHex(target);
assert.throws(()=>stageSequenceBackup(target,parsed,2),/more free sequence slots/);
assert.equal(bytesHex(target),full);
assert.equal(sequenceBackupName('音量 / Loop.',0),'FriendsPad-音量 - Loop.fpseq.json');

const rom=extDefaults();
write(rom,1,'move R1 *DPTR\nexit\nrom-range 0\nrom-bytes 1 2');
write(rom,3,'exit\nrom-range 6\nrom-bytes 3 4');
const anchored=roundTrip(makeSequenceBackup(rom,1,labels));
assert.equal(anchored.fixed,true);
assert.deepEqual(Array.from(anchored.slots),[1,3]);
const anchoredDraft=stageSequenceBackup(extDefaults(),anchored,0);
assert.deepEqual(Array.from(anchoredDraft.targets),[1,3]);
assert.equal(get(anchoredDraft.draft,3),get(rom,3));
const occupied=extDefaults();
write(occupied,3,'sleep 47');
assert.throws(()=>stageSequenceBackup(occupied,anchored,0),/original slots for lookup-table addresses/);

write(rom,1,'pointer-pixel-register *DPTR R0\nexit\nrom-range 0\nrom-bytes 1 2');
const pixelBackup=roundTrip(makeSequenceBackup(rom,1,labels));
assert.equal(pixelBackup.fixed,true);
assert.deepEqual(Array.from(pixelBackup.slots),[1,3]);
const pixelDraft=stageSequenceBackup(extDefaults(),pixelBackup,1);
assert.equal(get(pixelDraft.draft,1),get(rom,1));

const emptyLanding=extDefaults();
write(emptyLanding,0,'jump-sequence 4');
const emptyCopy=stageSequenceBackup(extDefaults(),roundTrip(makeSequenceBackup(emptyLanding,0,labels)),1);
assert.deepEqual(Array.from(emptyCopy.targets),[1,0]);
assert.equal(get(emptyCopy.draft,1),bytesHex(sequence('jump-sequence 1')));
assert.equal(get(emptyCopy.draft,0),bytesHex(sequence('')));

// Full program bytes are preserved even where a legacy profile has an unused row.
const sparse=extDefaults(), rows=new Uint8Array(288);
rows.set(sequence('down 4 1').subarray(0,3));
rows.set(sequence('exit').subarray(0,3),6);
writeSequenceBytes(sparse,0,rows);
const sparseCopy=stageSequenceBackup(extDefaults(),roundTrip(makeSequenceBackup(sparse,0,labels)),3);
assert.deepEqual(readSequenceBytes(sparseCopy.draft,3),readSequenceBytes(sparse,0));
console.log('PASS individual sequence backups, cyclic and empty destinations, remaps, ROM addresses and non-destructive validation');
