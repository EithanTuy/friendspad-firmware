const sayoSocdModes=[7,4,5,2,1];
let sayoSocdChoices=[];
function makeSayoSocdPair(backup,pair,keys){
  if(keys.length!==2||keys[0].key===keys[1].key||(keys[0].key^keys[1].key)!==pair.keyXor)
    throw Error('The backup is missing the two matching source keys.');
  const mode=sayoSocdModes[pair.mode];
  if(mode===undefined||pair.bottom>1)throw Error('This pair uses an unknown SOCD policy.');
  const recipes=pair.rows.map((row,index)=>{
    if(row.mode===31)throw Error('This pair contains a nested advanced binding.');
    const recipe=sayoBindingRecipe({...row,key:keys[index].key},backup);
    if([DKS,DEVICE_CONTROL].includes(recipe.action[0]))throw Error('Both pair bindings need outputs that use SOCD.');
    if(recipe.sequence)parseSequence(recipe.sequence,key=>bindings.has(key),mediaNames.length);
    return recipe;
  });
  const travels=keys.map(key=>backup.hallSettings.find(row=>row.key===key.key)?.travel||0);
  const bands=travels.map(travel=>travel?Math.ceil(50000/travel)-1:20);
  return {mode,bottom:pair.bottom,bands,travels,recipes};
}
function showSayoSocdPairs(backup){
  sayoSocdChoices=[];
  const groups=new Map();
  for(const binding of backup.keyBindings){
    const slot=binding.values[0];
    if(binding.mode!==31||!backup.socd.has(slot))continue;
    const groupKey=slot+':'+binding.layer;
    if(!groups.has(groupKey))groups.set(groupKey,{slot,layer:binding.layer,keys:[]});
    groups.get(groupKey).keys.push(binding);
  }
  const select=$('sayoSocdPair');
  select.replaceChildren(new Option('Choose a pair',''));
  for(const {slot,layer,keys} of groups.values()){
    const title='Sayo keys '+keys.map(row=>row.key+1).join(' + ')+' · Layer '+layer;
    try{
      const recipe=makeSayoSocdPair(backup,backup.socd.get(slot),keys);
      select.add(new Option(title+' · '+socdNames[recipe.mode],String(sayoSocdChoices.length)));
      sayoSocdChoices.push(recipe);
    }catch(e){
      const option=new Option(title+' · '+e.message,'');
      option.disabled=true;select.add(option);
    }
  }
  $('sayoSocdRows').hidden=!groups.size;
  $('sayoSocdSwap').checked=false;
  updateSayoSocdPreview();
}
function updateSayoSocdPreview(){
  const value=$('sayoSocdPair').value;
  const recipe=value===''?null:sayoSocdChoices[Number(value)];
  $('applySayoSocd').disabled=!recipe;
  if(!recipe){$('sayoSocdPreview').textContent='Choose a pair to preview both switch actions.';return null;}
  const swap=$('sayoSocdSwap').checked;
  const mode=swap&&[4,5].includes(recipe.mode)?9-recipe.mode:recipe.mode;
  const order=swap?[1,0]:[0,1];
  const recipes=order.map(side=>recipe.recipes[side]),bands=order.map(side=>recipe.bands[side]);
  const limit=recipes.map((action,index)=>(index?'Right':'Left')+' · '+action.name).join(' / ');
  const bottom=recipe.bottom?' · Both keys can register in the last '+bands.map(band=>band/10+'%').join(' / ')+
    ' of travel'+(recipe.travels.every(Boolean)?'':' (2% default where source travel is missing)'):'';
  $('sayoSocdPreview').textContent=limit+' · '+socdNames[mode]+bottom;
  return {mode,bottom:recipe.bottom,bands,recipes};
}
$('sayoSocdPair').onchange=updateSayoSocdPreview;
$('sayoSocdSwap').onchange=updateSayoSocdPreview;
$('applySayoSocd').onclick=()=>{
  try{
    const pair=updateSayoSocdPreview();
    if(!pair)return;
    const layer=Number($('sayoSocdLayer').value);
    const names=sequenceLabels.slice();
    const draft=planSayoBindings(extended.data,layer,pair.recipes,names);
    writeSocdPair(draft,layer,pair);
    $('actionLayer').value=String(layer);
    $('advancedKey').value='0';
    extended.replace(draft);
    replaceSequenceLabels(names);
    state();tab('advanced');
    toast('SOCD pair applied to the profile. Review it before saving to the pad.');
  }catch(e){toast(e.message);}
};
