const screenView=$('screenPreview');
const screenSamples=[{p:0,down:false,taps:0},{p:0,down:false,taps:0}];
let drawPending=false;
function screenRepaint(){
  if(drawPending||$('device').hidden)return;
  drawPending=true;
  requestAnimationFrame(drawScreen);
}
function drawScreen(){
  drawPending=false;
  if($('device').hidden)return;
  const state=extended.data, ctx=screenView.getContext('2d');
  const caption=$('caption').value;
  const taps=key=>lifetimeTaps?lifetimeTaps[key]:screenSamples[key].taps;
  ctx.resetTransform();
  if(cfg[8]){ctx.translate(128,64);ctx.rotate(Math.PI);}
  ctx.fillStyle='#0d2029';ctx.fillRect(0,0,128,64);
  if(!cfg[9])return;
  const x=state[6], row=state[7], mode=state[1];
  const graphic=mode===OLED_GRAPHIC||mode===OLED_ANIMATED;
  if(graphic)ctx.drawImage($('oledBitmap'),0,0);
  ctx.fillStyle='#c7f8e9';
  const text=(x,row,message,scale=1)=>{
    for(const [index,letter] of [...message.toUpperCase()].entries()){
      let code=letter.charCodeAt(0);
      if(code>=65&&code<=90)code-=55;
      else if(code>=48&&code<=57)code-=48;
      else code=letter==='-'?37:letter==='%'?38:letter==='_'?39:letter==='.'?40:36;
      const start=x+6*index*scale;
      if(start+5*scale>128)break;
      for(const [dx,bits] of oledGlyphs[code].entries())for(let y=0;y<7;++y){
        ctx.fillStyle=bits&(1<<y)?'#c7f8e9':'#0d2029';
        ctx.fillRect(start+dx*scale,row*8+y*scale,scale,scale);
      }
    }
  };
  const bar=(x,row,w,value)=>{
    if(!w)return;
    ctx.fillStyle='#c7f8e9';
    ctx.fillRect(x,row*8,w,7);
    ctx.fillStyle='#0d2029';
    const gap=Math.max(1,Math.ceil(w*value/1000));
    if(gap<w-1)ctx.fillRect(x+gap,row*8+1,w-gap-1,5);
  };
  if(!graphic){
    text(2,0,$('oled-signature').textContent);
    text(80,0,connected()?'TEST':'FRIENDS');
    ctx.fillStyle='#c7f8e9';ctx.fillRect(0,8,128,1);
  }
  if(mode===0){
    for(let i=0;i<2;i++){
      const start=4+65*i, s=screenSamples[i];
      text(start,2,bindings.get(cfg[4*i]),2);
      bar(start,5,55,s.p);
      text(start,7,cfg[4*i+2]?'RT':'FIX');
      text(start+28,7,Math.floor(s.p/10)+'%');
    }
  }
  if(mode===2){
    for(let i=0;i<2;i++){
      text(4+65*i,2,bindings.get(cfg[4*i]));
      text(4+65*i,4,String(taps(i)));
    }
  }
  if(mode===4){
    bar(3,2,122,screenSamples[0].p);bar(3,4,122,screenSamples[1].p);
  }
  if(mode)text(x,row,caption);
  for(let offset=1396;offset<1412;offset+=4){
    const [widget,left,y,event]=state.subarray(offset,offset+4);
    const [l,r]=screenSamples;
    if(!widget||(event===1&&!l.down)||(event===2&&!r.down)||
       (event===3&&!l.down&&!r.down)||(event===4&&(l.down||r.down)))continue;
    if(widget===1)text(left,y,caption);
    if(widget===2||widget===3)bar(left,y,Math.min(128-left,42),screenSamples[widget-2].p);
    if(widget===4||widget===5)text(left,y,String(taps(widget-4)));
    if(widget===6||widget===7)text(left,y,(widget===6?'L':'R')+(screenSamples[widget-6].down?' DOWN':' UP'));
  }
  ctx.resetTransform();
}
document.addEventListener('hall-sample',event=>{
  const {i,p,down,taps}=event.detail;
  screenSamples[i]={p,down,taps};
  screenRepaint();
});
document.addEventListener('oled-settings',screenRepaint);
function locateItem(event){
  const bounds=screenView.getBoundingClientRect();
  let x=Math.max(0,Math.min(127,Math.floor(128*(event.clientX-bounds.left)/bounds.width)));
  let y=Math.max(0,Math.min(7,Math.floor(8*(event.clientY-bounds.top)/bounds.height)));
  if(cfg[8]){x=127-x;y=7-y;}
  const target=$('previewMove').value;
  const offset=target==='caption'?6:1397+4*Number(target);
  extended.data[offset]=x;
  extended.write(offset+1,y);
}
screenView.onpointerdown=event=>{
  screenView.setPointerCapture(event.pointerId);
  locateItem(event);
};
screenView.onpointermove=event=>{
  if(screenView.hasPointerCapture(event.pointerId))locateItem(event);
};

const initialPalette=['#166050','#40b39d','#4f64a8','#e4602e','#e8bb4c','#f0e9d7'];
let swatches=initialPalette.slice();
function validPalette(colors) {
  return Array.isArray(colors)&&colors.length<=16&&new Set(colors).size===colors.length&&colors.every(x=>typeof x==='string'&&/^#[a-f\d]{6}$/.test(x));
}
function drawPalette(){
  const container=$('palette');
  container.replaceChildren();
  for(const color of swatches){
    const button=document.createElement('button');
    button.type='button';
    button.style.setProperty('--swatch',color);
    button.title=color;
    button.setAttribute('aria-label','Set LED color to '+color);
    button.onclick=()=>{
      $('ledColor').value=color;$('ledColor').dispatchEvent(new Event('change'));
    };
    container.append(button);
  }
}
$('paletteAdd').onclick=()=>{
  const color=$('ledColor').value;
  if(swatches.includes(color))return toast('That color is already in the palette.');
  if(swatches.length>=16)return toast('Remove a color before adding more.');
  swatches.push(color);drawPalette();
};
$('paletteRemove').onclick=()=>{
  const count=swatches.length;
  swatches=swatches.filter(color=>color!==$('ledColor').value);
  if(count===swatches.length)toast('Choose a palette color first.');
  else drawPalette();
};
drawPalette();
