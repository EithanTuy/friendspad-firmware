const OLED_GRAPHIC=3, OLED_ANIMATED=5, OLED_MIN_FRAME_MS=64, OLED_BITMAP_BYTES=1024;

function packOledPackets(bytes){
  const parts=[];
  const repeatAt=offset=>{
    let length=1;
    while(length<128&&offset+length<bytes.length&&bytes[offset]===bytes[offset+length])++length;
    return length;
  };
  for(let offset=0;offset<bytes.length;){
    const repeat=repeatAt(offset);
    if(repeat>=3){
      parts.push(127+repeat,bytes[offset]);
      offset+=repeat;
    }else{
      const start=offset++;
      while(offset-start<128&&offset<bytes.length&&repeatAt(offset)<3)++offset;
      parts.push(offset-start-1,...bytes.subarray(start,offset));
    }
  }
  return parts;
}
function packOledAnimation(durations,bitmapAt){
  if(durations.length<2||durations.length>255)throw Error('Choose an animation with 2–255 frames.');
  const packed=[durations.length],first=bitmapAt(0);
  for(const [index,ms] of durations.entries()){
    const bitmap=index?bitmapAt(index):first;
    const whole=packOledPackets(bitmap);
    const xor=index?packOledPackets(bitmap.map((byte,i)=>byte^first[i])):null;
    const delta=xor!==null&&xor.length<whole.length;
    const packets=delta?xor:whole;
    const duration=Math.max(OLED_MIN_FRAME_MS,ms);
    const length=packets.length|(delta?32768:0);
    packed.push(duration&255,duration>>8,length&255,length>>8,...packets);
    if(packed.length>OLED_BITMAP_BYTES)
      throw Error('This animation exceeds the 1,024-byte OLED storage. Choose a smaller display size or apply one frame.');
  }
  const result=new Uint8Array(OLED_BITMAP_BYTES);
  result.set(packed);
  return result;
}
function expandOledPackets(bytes,{start,end,delta},target){
  let offset=start,pixel=0;
  while(offset<end){
    const control=bytes[offset++],repeat=control>=128,count=(control&127)+1;
    const size=repeat?1:count;
    if(pixel+count>OLED_BITMAP_BYTES||offset+size>end)return false;
    if(target){
      if(delta){
        for(let i=0;i<count;++i)target[pixel+i]^=bytes[offset+(repeat?0:i)];
      }else if(repeat)target.fill(bytes[offset],pixel,pixel+count);
      else target.set(bytes.subarray(offset,offset+count),pixel);
    }
    pixel+=count;
    offset+=size;
  }
  return pixel===OLED_BITMAP_BYTES;
}
function readOledAnimation(bytes){
  if(bytes.length!==OLED_BITMAP_BYTES||bytes[0]<2)return null;
  let offset=1;
  const frames=[];
  for(let i=0;i<bytes[0];++i){
    if(offset+4>bytes.length)return null;
    const duration=bytes[offset]+256*bytes[offset+1];
    const length=bytes[offset+2]+256*bytes[offset+3];
    const start=offset+4, end=start+(length&32767),delta=Boolean(length&32768);
    const frame={start,end,delta,duration};
    if(duration<OLED_MIN_FRAME_MS||end>bytes.length||(!i&&delta)||!expandOledPackets(bytes,frame))return null;
    frames.push(frame);
    offset=end;
  }
  if(bytes.subarray(offset).some(Boolean))return null;
  return {bytes,frames};
}
function oledAnimationFrame(clip,index){
  const result=new Uint8Array(OLED_BITMAP_BYTES),frame=clip.frames[index];
  if(frame.delta)expandOledPackets(clip.bytes,clip.frames[0],result);
  expandOledPackets(clip.bytes,frame,result);
  return result;
}
