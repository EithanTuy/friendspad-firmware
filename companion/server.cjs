'use strict';
const {createServer}=require('node:http');
const {randomBytes,timingSafeEqual}=require('node:crypto');

function matchesToken(a,b){
  if(typeof a!=='string'||!/^[a-f0-9]{64}$/.test(a))return false;
  return timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
function startServer({html,firmwareHash,updater,port=0}){
  const token=randomBytes(32).toString('hex');
  let endpoint='', selection=null, probing=false, job=null;
  const write=(res,status,value)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(value));
  };
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'");
    if(req.headers.host!==new URL(endpoint).host)return write(res,403,{error:'Unexpected Host'});
    if(req.method==='GET'&&req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end(html);
    }
    if(!req.url.startsWith('/fp/'))return write(res,404,{error:'Not found'});
    if(!matchesToken(req.headers['x-friendspad-session'],token)||
       (req.headers.origin && req.headers.origin!==endpoint)||
       (req.method==='POST'&&req.headers.origin!==endpoint)) {
      req.resume();
      return write(res,403,{error:'Unauthorized local session. Use the link printed by the launcher.'});
    }
    if(req.headers['transfer-encoding'] || Number(req.headers['content-length'])>0){
      req.resume();
      return write(res,400,{error:'This local service does not accept uploaded files or command arguments.'});
    }
    try{
      if(req.method==='GET'&&req.url==='/fp/job')return write(res,200,{job,sha256:firmwareHash});
      if(req.method==='POST'&&req.url==='/fp/probe'){
        if(probing || job?.running)return write(res,409,{error:'A USB operation is already running.'});
        probing=true;
        selection=null;
        try{
          const device=await updater.probe();
          if(res.destroyed)return;
          selection={device,expires:Date.now()+45000};
          return write(res,200,{device,sha256:firmwareHash});
        }finally{probing=false;}
      }
      if(req.method==='POST'&&req.url==='/fp/write'){
        if(probing||job?.running)return write(res,409,{error:'A USB operation is already running.'});
        if(!selection||Date.now()>selection.expires){
          selection=null;
          return write(res,409,{error:'Select the XIAO bootloader again, then confirm the write.'});
        }
        const {device}=selection;
        selection=null;
        job={running:true,phase:'Checking USB',percent:0,error:''};
        Promise.resolve().then(()=>updater.write(device,(phase,percent)=>{
          job.phase=phase;
          job.percent=percent;
        })).then(restartRequested=>{
          job.running=false;
          job.phase='Verified';
          job.percent=100;
          job.restartRequested=restartRequested===true;
        }).catch(error=>{
          job.running=false;
          job.phase='Stopped';
          job.error=error.message;
        });
        return write(res,202,{job,sha256:firmwareHash});
      }
      if(req.method==='POST'&&req.url==='/fp/cancel'){
        selection=null;
        return write(res,200,{ok:true});
      }
      return write(res,404,{error:'Not found'});
    }catch(error){
      return write(res,400,{error:error.message});
    }
  });
  server.keepAliveTimeout=4000;
  server.headersTimeout=8000;
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',()=>{
      endpoint='http://127.0.0.1:'+server.address().port;
      resolve({server,endpoint,token,url:endpoint+'/#fp='+token});
    });
  });
}
module.exports={startServer};
