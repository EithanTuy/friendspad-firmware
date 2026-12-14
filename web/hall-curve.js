let curveVisible=false, curveFrame=0;
const curveInput=[0,0];
const curveCanvas=$('hallCurve');

function renderCurve(){
  const rapid=activeTab==='keys';
  $('curveMenu').hidden=!rapid;
  $('parameters').hidden=!rapid||curveVisible;
  $('curvePanel').hidden=!rapid||!curveVisible;
  $('showCurve').setAttribute('aria-pressed',rapid&&curveVisible);
  $('showParams').setAttribute('aria-pressed',rapid&&!curveVisible);
  if(rapid&&curveVisible){
    $('curveSelect').value=hallCurveForKey(extended.data,selected);
    $('curveSelect').disabled=metricKey(selected);
    requestCurve();
  }
}
function requestCurve(){
  if($('curvePanel').hidden||curveFrame)return;
  curveFrame=requestAnimationFrame(paintCurve);
}
function curveOutput(input,which){
  if(which===1)return input*(2000-input)/1000;
  if(which===2)return input*input/1000;
  return input;
}
function paintCurve(){
  curveFrame=0;
  const {width,height}=curveCanvas.getBoundingClientRect();
  if(width<1||height<1)return;
  const ratio=Math.min(devicePixelRatio,2);
  const px=Math.round(width*ratio),py=Math.round(height*ratio);
  if(curveCanvas.width!==px||curveCanvas.height!==py){curveCanvas.width=px;curveCanvas.height=py;}
  const ctx=curveCanvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,width,height);
  const x=35,y=16,w=width-x-12,h=height-y-30;
  const theme=getComputedStyle(document.body);
  const accent=theme.getPropertyValue('--accent').trim();
  const muted=theme.getPropertyValue('--muted').trim();
  const path=theme.getPropertyValue('--border').trim();
  const value=hallCurveForKey(extended.data,selected),input=curveInput[selected];
  const points=hallTriggers(cfg,extended.data,selected);
  const limit=firstHallTrigger(points)*1000/points.span;
  const out=curveOutput(input,value);
  ctx.font='10px "Cascadia Mono", monospace';
  ctx.lineWidth=1;
  ctx.strokeStyle=path;
  ctx.fillStyle=muted;
  ctx.textBaseline='middle';
  for(let n=0;n<=4;n++){
    const gx=x+n*w/4,gy=y+h-n*h/4;
    ctx.beginPath();ctx.moveTo(x,gy);ctx.lineTo(x+w,gy);
    ctx.moveTo(gx,y);ctx.lineTo(gx,y+h);ctx.stroke();
    if(n%2===0){
      ctx.textAlign='right';ctx.fillText(n*25+'%',x-5,gy);
      ctx.textAlign='center';ctx.fillText(n*25+'%',gx,y+h+12);
    }
  }
  ctx.lineWidth=1;
  ctx.strokeStyle='#8e9aaa';
  ctx.setLineDash([3,4]);
  ctx.beginPath();ctx.moveTo(x,y+h);ctx.lineTo(x+w,y);ctx.stroke();
  if(Number.isFinite(limit)){
    const actY=y+h*(1-limit/1000);
    ctx.strokeStyle=accent;
    ctx.beginPath();ctx.moveTo(x,actY);ctx.lineTo(x+w,actY);ctx.stroke();
  }
  ctx.strokeStyle=accent;
  ctx.setLineDash([]);
  ctx.lineWidth=2;
  ctx.beginPath();
  for(let i=0;i<=50;i++){
    const horizontal=x+w*i/50, vertical=y+h*(1-curveOutput(i*20,value)/1000);
    if(i===0)ctx.moveTo(horizontal,vertical);else ctx.lineTo(horizontal,vertical);
  }
  ctx.stroke();
  ctx.fillStyle=accent;
  ctx.beginPath();ctx.arc(x+w*input/1000,y+h*(1-out/1000),4,0,2*Math.PI);
  ctx.fill();
  ctx.lineWidth=1.5;ctx.strokeStyle='white';ctx.stroke();
  $('curveNumbers').textContent='Measured '+Math.round(input/10)+'% · Tuned '+Math.round(out/10)+'%';
}
$('showParams').onclick=()=>{curveVisible=false;renderCurve();};
$('showCurve').onclick=()=>{curveVisible=true;renderCurve();};
$('curveSelect').onchange=()=>{
  setHallCurve(extended.data,selected,+$('curveSelect').value);
  extended.draw();releaseSim();render();
};
document.addEventListener('hall-sample',event=>{
  const {i,unshaped}=event.detail;
  curveInput[i]=unshaped;
  if(i===selected)requestCurve();
});
document.addEventListener('oled-settings',requestCurve);
new ResizeObserver(requestCurve).observe(curveCanvas);
