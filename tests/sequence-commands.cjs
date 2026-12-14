const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {addressPreview,scriptPreview,transferPreviews,lightPreview}=require('./sayo-files.cjs');

const context=vm.createContext({});
for(const name of ['sequence.js','sayo-files.js','sequence-commands.js']){
  const file=path.join(__dirname,'../web',name);
  vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
}
const {sequenceCommandRows,sequenceCommandLines,applySequenceCommandChanges,
  createSequenceCommands,copySequenceCommands,moveSequenceCommands,
  readSequenceCommand,writeSequenceCommand,sequenceCommandFields,parseSequence}=context;
const valid=()=>true;
const open=text=>sequenceCommandRows(text,valid,23);
const save=rows=>applySequenceCommandChanges(rows,valid,23);
const program='mode once\nmov-low R0 2\ncall 6\ndjnz R0 3\nexit\ndown 4 20\nup 4 0\nret';
const rows=open(program);
assert.equal(save(rows),program);
const insert=createSequenceCommands(rows,2,0,['sleep 25'],valid,23);
assert.equal(save(insert.draft),'mode once\nmov-low R0 2\nsleep 25\ncall 7\ndjnz R0 4\nexit\ndown 4 20\nup 4 0\nret');
const move=moveSequenceCommands(rows,new Set(rows.slice(5,7).map(row=>row.id)),1);
assert.match(save(move),/call 7\ndjnz R0 3\nexit\nret\ndown 4 20\nup 4 0$/);
assert.throws(()=>save(rows.filter((_,index)=>index!==5)),/Row 3 jumps to a command outside/);
const update=createSequenceCommands(rows,5,1,['down 5 30'],valid,23);
assert.equal(update.draft[5].id,rows[5].id);
assert.match(save(update.draft),/call 6[\s\S]*down 5 30/);

const loop=open('down 4 10\nup 4 0\nrepeat 2 from 1');
const copied=copySequenceCommands(loop);
assert.notEqual(copied[0].id,loop[0].id);
assert.equal(save([...loop,...copied]),
  'down 4 10\nup 4 0\nrepeat 2 from 1\ndown 4 10\nup 4 0\nrepeat 2 from 4');
const copiedBranch=copySequenceCommands([loop[2]]);
assert.equal(save([...loop,...copiedBranch]),'down 4 10\nup 4 0\nrepeat 2 from 1\nrepeat 2 from 1');
assert.throws(()=>save(copiedBranch),/outside this selection/);
const endBranch=open('if-released goto 3\ndown 4 20');
const addedAfter=createSequenceCommands(endBranch,2,0,['up 4 0'],valid,23);
assert.equal(save(addedAfter.draft),'if-released goto 4\ndown 4 20\nup 4 0');
assert.throws(()=>save(moveSequenceCommands(loop,new Set([loop[0].id]),1).reverse()),/Check sequence row/);

const jogProgram='mode toggle\njz R0 4\nsleep 10\nmode-jog\nsleep 20\nexit';
const jogRows=open(jogProgram);
const movedJog=moveSequenceCommands(jogRows,new Set([jogRows[3].id]),1);
assert.equal(save(movedJog),'mode toggle\njz R0 5\nsleep 10\nsleep 20\nmode-jog\nexit');
assert.equal(movedJog[1].target,jogRows[3].id);
const samples=[program,scriptPreview,addressPreview,lightPreview,jogProgram,...transferPreviews,
  '0 3 40\n224 0 40\nunicode 00E9\nupdate\nwait-update\nsleep-random-register R1 8\n'+
  'compare-greater-unsigned R1 R2\njump-compared 9\nexit',
  'rom-range 0\nrom-bytes 0xE1 0xD2', 'gbk D6D0\ngbk 0041\nunicode 4E2D',
  'source-address 0\nload-operand R1\nstart-thread 3 R0\nexit'
];
const catalog=vm.runInContext('commandGroups.flatMap(([,commands])=>commands.map(([command])=>command))',context);
assert.equal(new Set(catalog).size,catalog.length);
for(const text of samples){
  const source=save(open(text));
  const rebuilt=Array.from(sequenceCommandLines(open(source)),line=>{
    const [name,values]=readSequenceCommand(line);
    assert(catalog.includes(name),name+' missing from command picker');
    assert.equal(sequenceCommandFields(name).length,values.length,line);
    return writeSequenceCommand(name,values)[0];
  }).join('\n');
  assert.deepEqual(parseSequence(rebuilt,valid,23),parseSequence(source,valid,23));
}
assert.throws(()=>save(open(Array(96).fill('sleep 1').join('\n')).concat(open('sleep 1'))),/up to 96 steps/);
assert.throws(()=>save([...open('mode once'),...open('mode toggle')]),/Check sequence row 2/);
assert.deepEqual(Array.from(writeSequenceCommand('press-release',['4','50','25'])),['down 4 50','up 4 25']);
assert.deepEqual(Array.from(writeSequenceCommand('rom-pair',['0','1','2'])),['rom-range 0','rom-bytes 1 2']);
assert.deepEqual(Array.from(writeSequenceCommand('start-thread-with',['2','R0','R1'])),['load-operand R1','start-thread 2 R0']);
console.log('PASS command rows, insert and reorder, branch relocation, copy and paste, and imported script round trips');
