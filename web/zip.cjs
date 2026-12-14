// Small ZIP writer for the embedded firmware download. Every input is a local,
// finite, named buffer. Archives use deflate, UTF-8 names, and ZIP32 directories.
const {deflateRawSync}=require('node:zlib');
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let bit=0;bit<8;bit++) n=(n>>>1)^((n&1)?0xedb88320:0);
  return n>>>0;
});
function crc32(data) {
  let crc=0xffffffff;
  for(const byte of data)crc=(crc>>>8)^crcTable[(crc^byte)&255];
  return (~crc)>>>0;
}
function pack(files){
  const entries=[],directory=[];
  let offset=0,size=0;
  for(const [name,data] of files){
    const path=Buffer.from(name);
    const compressed=deflateRawSync(data);
    const crc=crc32(data);
    const local=Buffer.alloc(30);
    const central=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50,0);
    central.writeUInt32LE(0x02014b50,0);
    central.writeUInt16LE(20,4);
    const fillHeader=(header,start)=>{
      header.writeUInt16LE(20,start);
      header.writeUInt16LE(0x0800,start+2);
      header.writeUInt16LE(8,start+4);
      header.writeUInt16LE(0x5d8d,start+8); // December 13, 2026
      header.writeUInt32LE(crc,start+10);
      header.writeUInt32LE(compressed.length,start+14);
      header.writeUInt32LE(data.length,start+18);
      header.writeUInt16LE(path.length,start+22);
    };
    fillHeader(local,4);fillHeader(central,6);
    central.writeUInt32LE(offset,42);
    entries.push(local,path,compressed);
    directory.push(central,path);
    offset+=local.length+path.length+compressed.length;
    size+=central.length+path.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);
  end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...entries,...directory,end]);
}
module.exports={pack};
