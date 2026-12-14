const sayoPictureRecord=0x20, sayoPictureHeader=12;
const sayoRgb565=2, sayoIndexed565=6;
const oledWidth=128, oledHeight=64;

function scanSayoIndexed(view,start,palette,colors,pixels,visit){
  let offset=start, written=0;
  const next=()=>view.getUint8(offset++);
  while(offset<view.byteLength){
    let index=next(),length=1;
    const literal=index===254;
    if(index===255){
      length=next();
      if(length===0||length===2||length===3){
        if(written!==pixels)throw Error('The frame ended before all pixels were saved.');
        return {end:offset,marker:length};
      }
      index=next();
    }
    if(written+length>pixels)throw Error('The frame contains more pixels than its dimensions.');
    let color;
    if(literal){
      color=view.getUint16(offset,true);
      offset+=2;
    }else{
      if(index>=colors)throw Error('An indexed color is missing from the picture palette.');
      color=view.getUint16(palette+2*index,true);
    }
    if(visit)visit(color,written+length);
    written+=length;
  }
  throw Error('The indexed frame has no end marker.');
}

function readSayoPictureFrames(view,type,count,colors,pixels){
  const animated=count>1, frames=[];
  let offset=0;
  if(type===sayoRgb565){
    for(let index=0;index<count;++index){
      const start=offset;
      offset+=pixels*2;
      const duration=animated?view.getUint16(offset,true):0;
      frames.push({start,duration});
      if(animated)offset+=2;
    }
  }else{
    if(colors>254)throw Error('The picture palette has more than 254 colors.');
    offset=colors*2;
    for(let index=0;index<count;++index){
      let frameColors=colors,palette=0;
      if(animated&&!colors){
        // Each local palette has a one-byte count followed by aligned RGB565 entries.
        if(offset%2===0)++offset;
        frameColors=view.getUint8(offset++);
        if(frameColors>254)throw Error('The frame palette has more than 254 colors.');
        palette=offset;
        offset+=frameColors*2;
      }
      const start=offset;
      const {end,marker}=scanSayoIndexed(view,start,palette,frameColors,pixels);
      const expected=animated?(index+1===count?3:2):0;
      if(marker!==expected)throw Error('The picture frame sequence is incomplete.');
      offset=end;
      const duration=animated?view.getUint16(offset,true):0;
      frames.push({start,duration,palette,colors:frameColors});
      if(animated)offset+=2;
    }
  }
  // The exporter aligns the picture body to a four-byte boundary.
  if(offset>view.byteLength||view.byteLength-offset>3)throw Error('The picture body length is invalid.');
  return frames;
}

function readSayoPictureBank(bytes,bank){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),pictures=[];
  for(let offset=0;offset<bytes.length;){
    const picture={bank,number:pictures.length+1};
    pictures.push(picture);
    if(bytes.length-offset<sayoPictureHeader){
      picture.error='Incomplete picture header';
      break;
    }
    const type=view.getUint8(offset),count=view.getUint8(offset+1),colors=view.getUint16(offset+2,true);
    const width=view.getUint16(offset+4,true),height=view.getUint16(offset+6,true);
    const start=offset+sayoPictureHeader,size=view.getUint32(offset+8,true);
    offset=start+size;
    if(offset>bytes.length){
      picture.error='Incomplete picture data';
      break;
    }
    if(!type&&!count&&!width&&!height&&!size){
      pictures.pop();
      continue;
    }
    if(type!==sayoRgb565&&type!==sayoIndexed565){
      picture.error='Unsupported picture encoding '+type;
      continue;
    }
    if(!width||!height||!count){
      picture.error='Invalid picture dimensions or frame count';
      continue;
    }
    const body=new DataView(bytes.buffer,bytes.byteOffset+start,size);
    try{
      const frames=readSayoPictureFrames(body,type,count,colors,width*height);
      Object.assign(picture,{type,width,height,frames,body});
    }catch(error){
      picture.error=error instanceof RangeError?'Incomplete picture data':error.message;
    }
  }
  return pictures;
}

function sayoPictureBitmap(picture,frameIndex,threshold,invert,size=100){
  const {type,width,height,frames,body}=picture;
  const frame=frames[frameIndex];
  const bitmap=new Uint8Array(oledWidth*oledHeight/8);
  const scale=Math.min(oledWidth/width,oledHeight/height)*size/100;
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
  const left=Math.floor((oledWidth-w)/2),top=Math.floor((oledHeight-h)/2);
  const samples=[];
  for(let y=0;y<h;++y){
    const row=Math.floor((y+.5)*height/h)*width;
    for(let x=0;x<w;++x){
      const pixel=row+Math.floor((x+.5)*width/w);
      samples.push({pixel,x:x+left,y:y+top});
    }
  }
  const mark=(sample,color)=>{
    const red=(color>>11)*255/31,green=((color>>5)&63)*255/63,blue=(color&31)*255/31;
    const luminance=.22*red+.71*green+.07*blue;
    if((luminance>=threshold)!==invert)bitmap[sample.x+(sample.y>>3)*oledWidth]|=1<<(sample.y&7);
  };
  if(type===sayoRgb565){
    for(const sample of samples)mark(sample,body.getUint16(frame.start+sample.pixel*2,true));
  }else{
    // Sample only OLED pixels. Indexed runs can stand for a much larger image.
    samples.sort((a,b)=>a.pixel-b.pixel);
    let next=0;
    scanSayoIndexed(body,frame.start,frame.palette,frame.colors,width*height,(color,end)=>{
      while(next<samples.length&&samples[next].pixel<end)mark(samples[next++],color);
    });
  }
  return bitmap;
}
