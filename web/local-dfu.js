function localSession(){
  if(location.protocol!=='http:'||location.hostname!=='127.0.0.1'||!location.port)return '';
  const stored='friendspad-local-session';
  const fragment=/^#fp=([a-f0-9]{64})$/.exec(location.hash);
  try{
    if(fragment){
      sessionStorage.setItem(stored,fragment[1]);
      history.replaceState(null,'',location.pathname);
    }
    const token=fragment?.[1]||sessionStorage.getItem(stored)||'';
    return /^[a-f0-9]{64}$/.test(token)?token:'';
  }catch{return fragment?.[1]||'';}
}
const localDfuToken=localSession();
async function companionRequest(operation,method){
  const response=await fetch('/fp/'+operation,{
    method,credentials:'same-origin',redirect:'error',cache:'no-store',
    headers:{'X-FriendsPad-Session':localDfuToken},
    signal:AbortSignal.timeout(18000)
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'The Firefox launcher could not complete this request.');
  if(result.sha256&&result.sha256!==firmwareFiles.sha256)
    throw Error('The firmware in the launcher differs from this HTML. Extract the full kit again.');
  return result;
}
class LocalDfu {
  static async select(){
    const {device}=await companionRequest('probe','POST');
    return device;
  }
  static async cancel(){
    await companionRequest('cancel','POST');
  }
  async write(_image,progress){
    let {job}=await companionRequest('write','POST');
    while(job.running){
      progress(job.phase,job.percent,100);
      await milliseconds(260);
      ({job}=await companionRequest('job','GET'));
    }
    if(job.error)throw Error(job.error);
    if(job.phase!=='Verified')throw Error('The launcher did not verify the application.');
    progress(job.phase,100,100);
    return job.restartRequested===true;
  }
  async close(){}
}
