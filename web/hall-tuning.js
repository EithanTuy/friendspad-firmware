// Mirrors FineHall in the firmware. Each packed nibble corrects a legacy percent value.
const hallField={actuation:0,fixed:1,press:2,release:3,rest:4,start:5,end:6};
const hallOffsets=[1,1,2,3,0,2,3];
const fineHallEnabled=1<<28;
const globalRtFlag=0x80;
const rangedRtFlag=0x80;
const hallResponseMask=3,hallSampleLowMask=0x7c,hallSampleHighBit=0x80,maxHallSamples=40;
const analogOffset=key=>8+6*key;
const hallCurveOffset=key=>analogOffset(key)+4;
const hallStartOffset=key=>analogOffset(key)+2;
const rangedRapidTrigger=(bytes,key)=>Boolean(bytes[hallStartOffset(key)]&rangedRtFlag);
const hallMode=(bytes,key)=>globalRapidTrigger(bytes,key)?'global':rangedRapidTrigger(bytes,key)?'sayo-range':'range';
const hallSmoothingOffset=key=>analogOffset(key)+5;
const hallSmoothing=(bytes,key)=>bytes[hallSmoothingOffset(key)]&~hallSampleHighBit;
const hallSamples=(bytes,key)=>((bytes[hallCurveOffset(key)]&hallSampleLowMask)>>2)|
  ((bytes[hallSmoothingOffset(key)]&hallSampleHighBit)>>2);
const usesHallSampling=bytes=>Boolean(hallSamples(bytes,0)||hallSamples(bytes,1));
function setHallSamples(bytes,key,count){
  const curve=hallCurveOffset(key),smooth=hallSmoothingOffset(key);
  bytes[curve]=(bytes[curve]&~hallSampleLowMask)|((count&31)<<2);
  bytes[smooth]=(bytes[smooth]&~hallSampleHighBit)|((count&32)<<2);
}
const globalRapidTrigger=(bytes,key)=>Boolean(bytes[hallCurveOffset(key)]&globalRtFlag);
const usesGlobalRapidTrigger=bytes=>globalRapidTrigger(bytes,0)||globalRapidTrigger(bytes,1);
function setGlobalRapidTrigger(bytes,key,enabled){
  const offset=hallCurveOffset(key);
  bytes[offset]=(bytes[offset]&~globalRtFlag)|(enabled?globalRtFlag:0);
  if(enabled)bytes[hallStartOffset(key)]&=~rangedRtFlag;
}
function setHallMode(bytes,key,mode){
  setGlobalRapidTrigger(bytes,key,mode==='global');
  const offset=hallStartOffset(key);
  bytes[offset]=(bytes[offset]&~rangedRtFlag)|(mode==='sayo-range'?rangedRtFlag:0);
}
function usesExtendedRtRange(bytes){
  return [0,1].some(key=>{
    const offset=analogOffset(key),start=bytes[offset+2]&~rangedRtFlag;
    return rangedRapidTrigger(bytes,key)||start<bytes[offset]||start>40||bytes[offset+3]<60;
  });
}
function setHallCurve(bytes,key,value){
  const offset=hallCurveOffset(key);
  bytes[offset]=(bytes[offset]&~hallResponseMask)|value;
}
const basicHallField=field=>field===hallField.actuation||field===hallField.press||field===hallField.release;
const hallDataView=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
const fineHallWord=(bytes,key)=>hallDataView(bytes).getUint32(HALL_TRAVEL_EXT_BYTES+4*key,true);
const millimeterTuning=(bytes,key)=>Boolean(fineHallWord(bytes,key)&fineHallEnabled);
const metricHallBytes=14, automaticReleaseUm=65535;
const metricHallOffset=(key,field=0)=>FINE_HALL_EXT_BYTES+metricHallBytes*key+2*field;
const metricHallValue=(bytes,key,field)=>hallDataView(bytes).getUint16(metricHallOffset(key,field),true);
const setMetricHallValue=(bytes,key,field,um)=>hallDataView(bytes).setUint16(metricHallOffset(key,field),um,true);
const metricHall=(bytes,key)=>Boolean(metricHallValue(bytes,key,hallField.actuation));
const usesMetricHallProfile=bytes=>metricHall(bytes,0)||metricHall(bytes,1);
const clearMetricHall=(bytes,key)=>bytes.fill(0,metricHallOffset(key),metricHallOffset(key+1));
const autoHallRelease=(bytes,key)=>metricHall(bytes,key)?metricHallValue(bytes,key,hallField.fixed)===automaticReleaseUm:
  !bytes[analogOffset(key)+hallOffsets[hallField.fixed]];
const legacyHallBounds=[[50,950],[0,940],[20,500],[20,500],[0,120],[0,1000],[0,1000]];
function setFineHallWord(bytes,key,word){
  hallDataView(bytes).setUint32(HALL_TRAVEL_EXT_BYTES+4*key,word,true);
}
function setMillimeterTuning(bytes,key,enabled){
  if(enabled!==millimeterTuning(bytes,key))setFineHallWord(bytes,key,enabled?fineHallEnabled:0);
}
function hallCorrection(bytes,key,field){
  if(!millimeterTuning(bytes,key))return 0;
  const nibble=(fineHallWord(bytes,key)>>(4*field))&15;
  return nibble<8?nibble:nibble-16;
}
function hallPoint(settings,bytes,key,field){
  if(metricHall(bytes,key)){
    const um=metricHallValue(bytes,key,field);
    return um===automaticReleaseUm?0:1000*um/switchTravelUm(bytes,key);
  }
  let base=basicHallField(field)?settings[4*key+hallOffsets[field]]:bytes[analogOffset(key)+hallOffsets[field]];
  if(field===hallField.fixed&&!base)return 0;
  if(field===hallField.start)base&=~rangedRtFlag;
  return 10*base+hallCorrection(bytes,key,field);
}
function setHallPoint(settings,bytes,key,field,permille){
  if(metricHall(bytes,key)){
    const um=Math.round(permille*switchTravelUm(bytes,key)/1000);
    setMetricHallValue(bytes,key,field,um);
    permille=permille===0?0:boundedHallPoint(permille,...legacyHallBounds[field]);
  }
  const percent=Math.round(permille/10);
  if(basicHallField(field))settings[4*key+hallOffsets[field]]=percent;
  else {
    const offset=analogOffset(key)+hallOffsets[field];
    const flags=field===hallField.start?bytes[offset]&rangedRtFlag:0;
    bytes[offset]=flags|percent;
  }
  if(millimeterTuning(bytes,key)){
    const shift=4*field;
    const word=fineHallWord(bytes,key);
    setFineHallWord(bytes,key,(word&~(15<<shift))|(((permille-10*percent)&15)<<shift));
  }
}
function changeHallUnits(settings,bytes,key,unit){
  const precise=metricHall(bytes,key),fine=millimeterTuning(bytes,key);
  if(unit===(precise?'full':fine?'mm':'percent'))return true;
  const travel=switchTravelUm(bytes,key);
  if(unit!=='percent'&&!travel)return false;
  const previousSpan=precise?travel:1000,full=unit==='full',nextSpan=full?travel:unit==='mm'?1000:100;
  const fields=Object.values(hallField);
  const points=fields.map(field=>precise?metricHallValue(bytes,key,field):hallPoint(settings,bytes,key,field));
  const automatic=autoHallRelease(bytes,key);
  const rt=Boolean(precise?points[hallField.press]:settings[4*key+2]);
  const mode=hallMode(bytes,key);
  if(!precise){
    points[hallField.actuation]=boundedHallPoint(points[hallField.actuation],...legacyHallBounds[hallField.actuation]);
    points[hallField.fixed]=boundedHallPoint(points[hallField.fixed],0,points[hallField.actuation]-(fine?1:10));
    for(const field of [hallField.rest,hallField.press,hallField.release])
      points[field]=boundedHallPoint(points[field],...legacyHallBounds[field]);
  }
  const values=points.map(point=>Math.round(boundedHallPoint(point,0,previousSpan)*nextSpan/previousSpan));
  const step=unit==='percent'?1:10;
  values[hallField.actuation]=boundedHallPoint(values[hallField.actuation],full?1:5*step,full?nextSpan:95*step);
  const fixedMax=Math.min(values[hallField.actuation]-1,full?nextSpan:94*step);
  values[hallField.fixed]=automatic?0:boundedHallPoint(values[hallField.fixed],full?0:unit==='mm'?5:1,fixedMax);
  values[hallField.rest]=boundedHallPoint(values[hallField.rest],0,full?nextSpan:12*step);
  values[hallField.end]=boundedHallPoint(values[hallField.end],values[hallField.start],nextSpan);
  for(const field of [hallField.press,hallField.release])
    values[field]=rt?boundedHallPoint(values[field],full?1:2*step,full?nextSpan:50*step):0;
  if(rt&&mode!=='range')values[hallField.release]=Math.max(values[hallField.release],values[hallField.press]);
  clearMetricHall(bytes,key);
  setMillimeterTuning(bytes,key,unit==='mm');
  if(full)setMetricHallValue(bytes,key,hallField.actuation,values[hallField.actuation]);
  for(const [field,value] of values.entries())setHallPoint(settings,bytes,key,field,1000*value/nextSpan);
  if(full&&automatic)setMetricHallValue(bytes,key,hallField.fixed,automaticReleaseUm);
  return true;
}
function changeSwitchTravel(settings,bytes,key,travel){
  if(!validSwitchTravelUm(travel))return false;
  const previous=switchTravelUm(bytes,key);
  if(travel===previous)return true;
  if(!travel){
    changeHallUnits(settings,bytes,key,'percent');
    setSwitchTravelUm(bytes,key,0);
    return true;
  }
  if(metricHall(bytes,key)){
    const values=Object.values(hallField).map(field=>metricHallValue(bytes,key,field));
    if(values[hallField.end]===previous)values[hallField.end]=travel;
    if(values.some(value=>value!==automaticReleaseUm&&value>travel))return false;
    setSwitchTravelUm(bytes,key,travel);
    for(const [field,value] of values.entries())
      if(value!==automaticReleaseUm)setHallPoint(settings,bytes,key,field,1000*value/travel);
    return true;
  }
  setSwitchTravelUm(bytes,key,travel);
  return true;
}
function validMetricHall(bytes,key){
  const [act,fixed,press,release,rest,start,end]=Object.values(hallField).map(field=>metricHallValue(bytes,key,field));
  if(!act)return !(fixed||press||release||rest||start||end);
  const travel=switchTravelUm(bytes,key);
  return !millimeterTuning(bytes,key)&&act<=travel&&(fixed===automaticReleaseUm||fixed<act)&&
    Boolean(press)===Boolean(release)&&press<=travel&&release<=travel&&rest<=travel&&start<=end&&end<=travel;
}
function validFineHall(bytes,key){
  const word=fineHallWord(bytes,key);
  if(!word)return true;
  if(!(word&fineHallEnabled)||(word&0xe0000000)||!switchTravelUm(bytes,key))return false;
  return Object.values(hallField).every(field=>{
    const correction=hallCorrection(bytes,key,field);
    return correction>=-5&&correction<=4;
  });
}
const usesFineHallProfile=bytes=>Boolean(fineHallWord(bytes,0)||fineHallWord(bytes,1));
const hallMm=(travel,permille)=>travel*permille/1000000;
const hallPermille=(travel,mm)=>Math.round(mm*1000000/travel);
const hallCurveForKey=(bytes,key)=>millimeterTuning(bytes,key)||metricHall(bytes,key)?0:bytes[hallCurveOffset(key)]&hallResponseMask;
const boundedHallPoint=(value,min,max)=>Math.min(max,Math.max(min,value));
const millimeterValue=(travel,point)=>+hallMm(travel,point).toFixed(3);
const currentHallPoint=(key,field)=>hallPoint(cfg,extended.data,key,field);
const putHallPoint=(key,field,value)=>setHallPoint(cfg,extended.data,key,field,value);
function hallTriggers(settings,bytes,key){
  const metric=metricHall(bytes,key),span=metric?switchTravelUm(bytes,key):1000;
  const point=field=>metric?metricHallValue(bytes,key,field):hallPoint(settings,bytes,key,field);
  const act=metric?point(hallField.actuation):boundedHallPoint(point(hallField.actuation),50,950);
  const rest=metric?point(hallField.rest):boundedHallPoint(point(hallField.rest),0,120);
  const fixed=point(hallField.fixed);
  const rt=Boolean(metric?point(hallField.press):settings[4*key+2]);
  const global=rt&&globalRapidTrigger(bytes,key),ranged=rt&&rangedRapidTrigger(bytes,key);
  const press=metric?point(hallField.press):boundedHallPoint(point(hallField.press),20,500);
  const start=boundedHallPoint(point(hallField.start),ranged?0:rest,span);
  return {
    act,rest,global,ranged,press,start,span,rt,
    fixed:autoHallRelease(bytes,key)?act-Math.round(4*span/100):
      metric?fixed:boundedHallPoint(fixed,0,act-(millimeterTuning(bytes,key)?1:10)),
    end:boundedHallPoint(point(hallField.end),start,span),
    release:boundedHallPoint(point(hallField.release),global||ranged?press:metric?1:20,metric?span:500)
  };
}
const hasFixedRangeActuation=({act,start,end})=>act<start||act>end||start===end;
const fixedRangeTrigger=({act,rest,fixed})=>Math.max(act,rest+1,fixed+1);
const hallRangeTop=({start,end,fixed,rest})=>boundedHallPoint(Math.max(fixed,rest),start,end);
function firstHallTrigger(points){
  if(!points.ranged){
    const trigger=Math.max(points.act,points.rest+1,points.global?points.fixed+1:0);
    return trigger<=points.span?trigger:Infinity;
  }
  const relative=hallRangeTop(points)+points.press;
  return Math.min(relative<=points.end?relative:Infinity,hasFixedRangeActuation(points)?fixedRangeTrigger(points):Infinity);
}
