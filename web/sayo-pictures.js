let sayoPictures=[], sayoPictureTimer=null, sayoPictureDraft=null;
const selectedSayoPicture=()=>sayoPictures[Number($('sayoPicture').value)];
function stopSayoPicture(){
  clearTimeout(sayoPictureTimer);
  sayoPictureTimer=null;
  $('toggleSayoPicture').textContent='Play preview';
  $('toggleSayoPicture').setAttribute('aria-pressed','false');
}
function drawSayoPicture(){
  const picture=selectedSayoPicture();
  if(!picture?.frames)return;
  const threshold=Number($('sayoPictureThreshold').value);
  $('sayoPictureThresholdValue').value=threshold;
  const frame=Number($('sayoPictureFrame').value);
  sayoPictureDraft=sayoPictureBitmap(picture,frame,threshold,$('sayoPictureInvert').checked,Number($('sayoPictureSize').value));
  drawOledBitmap($('sayoPicturePreview'),sayoPictureDraft);
}
function selectSayoPicture(){
  stopSayoPicture();
  sayoPictureDraft=null;
  const picture=selectedSayoPicture(),ready=Boolean(picture?.frames);
  $('sayoPictureControls').hidden=!ready;
  $('sayoPictureInfo').textContent=ready?`${picture.width} × ${picture.height} source pixels · ${picture.frames.length} ${picture.frames.length===1?'frame':'frames'}`:
    'No supported pictures in these banks.';
  if(!ready)return;
  const frames=$('sayoPictureFrame');
  frames.replaceChildren();
  const animated=picture.frames.length>1;
  for(const [index,frame] of picture.frames.entries())
    frames.add(new Option(animated?`${index+1} · ${frame.duration} ms`:'1',String(index)));
  $('sayoPictureFrameRow').hidden=!animated;
  $('sayoPictureSizeRow').hidden=!animated;
  $('applySayoAnimation').hidden=!animated;
  $('sayoPictureSize').value='100';
  $('sayoAnimationMessage').textContent='';
  drawSayoPicture();
}
function showSayoPictures(pictures){
  sayoPictures=pictures;
  $('sayoPictureRows').hidden=!pictures.length;
  const select=$('sayoPicture');
  select.replaceChildren();
  for(const [index,picture] of pictures.entries()){
    const suffix=picture.error?' · '+picture.error:'';
    const option=new Option(`Bank ${picture.bank} · Picture ${picture.number}${suffix}`,String(index));
    option.disabled=Boolean(picture.error);
    select.add(option);
  }
  const first=pictures.findIndex(picture=>!picture.error);
  select.selectedIndex=first;
  $('sayoPictureThreshold').value='128';
  $('sayoPictureInvert').checked=false;
  selectSayoPicture();
}
function advanceSayoPicture(){
  const picture=selectedSayoPicture(), select=$('sayoPictureFrame');
  if($('profiles').hidden||!picture?.frames||picture.frames.length<2){stopSayoPicture();return;}
  const delay=Math.max(20,picture.frames[Number(select.value)].duration);
  sayoPictureTimer=setTimeout(()=>{
    if($('profiles').hidden){stopSayoPicture();return;}
    select.value=(Number(select.value)+1)%picture.frames.length;
    drawSayoPicture();
    advanceSayoPicture();
  },delay);
}
$('sayoPicture').onchange=selectSayoPicture;
$('sayoPictureFrame').onchange=()=>{stopSayoPicture();drawSayoPicture();};
$('sayoPictureInvert').onchange=drawSayoPicture;
$('sayoPictureThreshold').oninput=drawSayoPicture;
$('sayoPictureSize').onchange=()=>{
  $('sayoAnimationMessage').textContent='';
  drawSayoPicture();
};
$('toggleSayoPicture').onclick=()=>{
  if(sayoPictureTimer!==null){stopSayoPicture();return;}
  $('toggleSayoPicture').textContent='Pause preview';
  $('toggleSayoPicture').setAttribute('aria-pressed','true');
  advanceSayoPicture();
};
$('applySayoPicture').onclick=()=>{
  if(!sayoPictureDraft)return;
  stopSayoPicture();
  extended.data.set(sayoPictureDraft,IMAGE_OFFSET);
  extended.write(1,OLED_GRAPHIC);
  tab('device');
  toast('Picture added. Save to show it on the OLED.');
};
$('applySayoAnimation').onclick=()=>{
  const picture=selectedSayoPicture();
  if(!picture?.frames||picture.frames.length<2)return;
  stopSayoPicture();
  const threshold=Number($('sayoPictureThreshold').value),size=Number($('sayoPictureSize').value);
  const invert=$('sayoPictureInvert').checked;
  const durations=picture.frames.map(frame=>frame.duration);
  try{
    const clip=packOledAnimation(durations,frame=>sayoPictureBitmap(picture,frame,threshold,invert,size));
    $('sayoAnimationMessage').textContent='';
    extended.data.set(clip,IMAGE_OFFSET);
    extended.write(1,OLED_ANIMATED);
    tab('device');
    toast('Animation added. Save to play it on the OLED.');
  }catch(error){
    $('sayoAnimationMessage').textContent=error.message;
  }
};
