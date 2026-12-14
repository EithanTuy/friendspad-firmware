const {WASI}=require('node:wasi');
const fs=require('node:fs');
const wasi=new WASI({version:'preview1',args:process.argv.slice(2),returnOnExit:true});
const mod=new WebAssembly.Module(fs.readFileSync(process.argv[2]));
const vm=new WebAssembly.Instance(mod,wasi.getImportObject());
process.exitCode=wasi.start(vm);
