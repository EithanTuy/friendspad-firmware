const sayoHallMode=mode=>!mode?'Fixed reset':mode===1?'Rapid trigger range':'Global rapid trigger';
const sayoMillimeters=microns=>(microns/1000).toFixed(3)+' mm';
function planSayoHall(profile,data,choices,precise=false,supportsGlobal=true,supportsRange=true,fullTravel=false){
  const settings=profile.slice(),draft=data.slice(),preview=[];
  for(const [index,source] of choices.entries()){
    if(!source)continue;
    const limits=[];
    const global=source.mode>1&&supportsGlobal;
    const ranged=source.mode===1&&supportsRange;
    if(precise&&fullTravel){
      const rest=Math.min(source.reset,Math.round(hallPoint(null,draft,index,hallField.rest)*source.travel/1000));
      const distances=[source.actuation,source.reset,source.repress||0,source.release||0,rest,
        ranged?source.start:rest,ranged?source.end:source.travel];
      clearMetricHall(draft,index);
      setMillimeterTuning(draft,index,false);
      setSwitchTravelUm(draft,index,source.travel);
      setMetricHallValue(draft,index,hallField.actuation,source.actuation);
      setHallMode(draft,index,global?'global':ranged?'sayo-range':'range');
      for(const [field,um] of distances.entries())setHallPoint(settings,draft,index,field,1000*um/source.travel);
      const matchUs=global?Math.round(source.mode*62.5):0;
      setRtMatchUs(draft,index,matchUs);
      const labels=['Actuation','Fixed release','RT re-press','RT release','Top deadzone','RT start','RT end'];
      const shown=ranged?[0,1,2,3,5,6]:global?[0,1,2,3]:[0,1];
      const fields=['Total travel '+sayoMillimeters(source.travel),...shown.map(i=>labels[i]+' '+sayoMillimeters(distances[i]))];
      if(global)fields.push('RT Match '+matchUs/1000+' ms');
      const side=index?'Right switch':'Left switch';
      preview.push({heading:side+' · '+sayoHallMode(source.mode),fields,limits});
      continue;
    }
    const scale=precise?1000:100,step=1000/scale;
    const display=value=>precise?millimeterValue(source.travel,value)+' mm':value/10+'%';
    const convert=(field,microns,low,high)=>{
      const normalized=step*Math.round(scale*microns/source.travel);
      const value=boundedHallPoint(normalized,low,high);
      if(value!==normalized)limits.push(field.toLowerCase()+' limited to '+display(value));
      return {value,text:field+' '+sayoMillimeters(microns)+' → '+display(value)};
    };
    changeHallUnits(settings,draft,index,precise&&switchTravelUm(draft,index)?'mm':'percent');
    setSwitchTravelUm(draft,index,source.travel);
    if(!precise)setMillimeterTuning(draft,index,false);
    const act=convert('Actuation',source.actuation,50,950);
    const reset=convert('Fixed release',source.reset,10,Math.min(940,act.value-step));
    let rest=Math.min(hallPoint(null,draft,index,hallField.rest),reset.value);
    let start=hallPoint(null,draft,index,hallField.start),end=hallPoint(null,draft,index,hallField.end);
    const fields=['Total travel '+sayoMillimeters(source.travel),act.text,reset.text];
    let repress=0,release=0;
    let matchUs=0;
    if(source.mode){
      const press=convert('RT re-press',source.repress,20,500);
      const up=convert('RT release',source.release,20,500);
      repress=press.value;release=up.value;
      fields.push(press.text,up.text);
      if(source.mode===1){
        const top=convert('RT start',source.start,0,ranged?1000:400);
        const bottom=convert('RT end',source.end,ranged?0:600,1000);
        start=top.value;end=bottom.value;
        if(!ranged){
          rest=Math.min(rest,start);
          limits.push('Flash FriendsPad 1.42 or later to use Sayo range.');
        }
        fields.push(top.text,bottom.text);
      }else{
        if(!global){
          rest=convert('Top deadzone',source.reset,0,Math.min(120,reset.value)).value;
          limits.push('Flash FriendsPad 1.40 or later to use Global rapid trigger.');
        }
        start=rest;end=1000;
        matchUs=Math.round(source.mode*62.5);
        if(global)fields.push('Global RT ends at '+display(reset.value));
        else fields.push('RT range '+(precise?display(start)+'–'+display(end):start/10+'–100%'));
        fields.push('RT Match '+(matchUs/1000)+' ms');
      }
    }
    setMillimeterTuning(draft,index,precise);
    setHallMode(draft,index,global?'global':ranged?'sayo-range':'range');
    for(const [field,value] of [[hallField.actuation,act.value],[hallField.press,repress],
      [hallField.release,release],[hallField.rest,rest],[hallField.fixed,reset.value],
      [hallField.start,start],[hallField.end,end]])setHallPoint(settings,draft,index,field,value);
    setRtMatchUs(draft,index,matchUs);
    const side=index?'Right switch':'Left switch';
    preview.push({heading:side+' · '+sayoHallMode(source.mode),fields,limits});
  }
  return {settings,draft,preview};
}

const sayoHallInputs=['sayoLeftHall','sayoRightHall'].map($);
let sayoHallChoices=[];
function updateSayoHallPreview(){
  const choices=sayoHallInputs.map(select=>select.value===''?null:sayoHallChoices[Number(select.value)]);
  const precise=$('sayoHallPrecise');
  precise.disabled=connected()&&extended.wireVersion<28;
  const wire=connected()?extended.wireVersion:Infinity;
  const plan=planSayoHall(cfg,extended.data,choices,precise.checked&&!precise.disabled,wire>=30,wire>=32,wire>=33);
  $('applySayoHall').disabled=!plan.preview.length;
  $('sayoHallPreview').replaceChildren(...plan.preview.map(({heading,fields,limits})=>{
    const item=document.createElement('li');
    const title=document.createElement('strong');
    title.textContent=heading;
    const readings=document.createElement('div');
    readings.replaceChildren(...fields.map(text=>{
      const reading=document.createElement('span');
      reading.textContent=text;
      return reading;
    }));
    item.append(title,readings);
    if(limits.length){
      const note=document.createElement('p');
      note.textContent=limits.join(' · ');
      item.append(note);
    }
    return item;
  }));
  return {choices,...plan};
}
function showSayoHallSettings(settings){
  sayoHallChoices=settings;
  for(const select of sayoHallInputs){
    select.replaceChildren(new Option('Keep current tuning',''));
    for(const [index,row] of settings.entries()){
      const label='Sayo key '+(row.key+1)+' · '+sayoMillimeters(row.travel)+' travel · '+sayoHallMode(row.mode);
      select.add(new Option(label,String(index)));
    }
  }
  $('sayoHallRows').hidden=!settings.length;
  updateSayoHallPreview();
}
for(const select of sayoHallInputs)select.onchange=updateSayoHallPreview;
$('sayoHallPrecise').onchange=updateSayoHallPreview;
$('applySayoHall').onclick=()=>{
  const {settings,draft,choices,preview}=updateSayoHallPreview();
  if(!preview.length)return;
  if(!valid(settings)||!validateExtension(draft)){
    toast('Check the selected tuning against the current profile.');
    return;
  }
  for(const [index,source] of choices.entries()){
    if(source?.mode)held[index]=[hallField.press,hallField.release].map(field=>hallPoint(settings,draft,index,field));
  }
  cfg=settings;
  selected=choices[0]?0:1;
  $('link').checked=false;
  extended.replace(draft);
  releaseSim();
  tab('keys');
  render();
  toast('Hall tuning applied to the profile. Try the switches before saving.');
};
