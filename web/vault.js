const vault={
  entries:null,envelope:null,edited:false,busy:false,armed:false
};
const typeNames={password:'Password or private text',url:'HTTPS address',totp:'Authenticator code'};
options($('vaultType'),Object.entries(typeNames));
options($('otpAlgorithm'),VaultCrypto.algorithms.map(name=>[name,name]));
const chosenVault=()=>vault.entries?.find(e=>e.id===$('vaultEntries').value);
function vaultNotice(message){$('vaultStatus').textContent=message;}
function vaultReady(){return connected()&&calibrated()&&/^1\.(?:[2-9]|\d{2,})\./.test(link.version);}
function vaultWindowsReady(){return vaultReady()&&Number(link.version.split('.')[1])>=51;}
function vaultDraw() {
  const unlocked=Array.isArray(vault.entries);
  $('vaultEditor').hidden=!unlocked;
  $('vaultState').textContent=unlocked?'Unlocked':'Locked';
  $('vaultUnlock').disabled=!vault.envelope||unlocked||vault.busy;
  $('vaultNew').disabled=vault.busy;
  $('vaultSave').disabled=!unlocked||vault.busy;
  $('vaultLock').disabled=!unlocked||vault.busy;
  const buttons=['vaultArm','vaultReveal','vaultRemove','vaultOpenUrl'];
  const item=chosenVault();
  const address=item?.type==='url';
  const windows=address&&$('vaultUrlTarget').value==='windows';
  const eligible=Boolean(item)&&!vault.busy;
  for(const id of buttons)$(id).disabled=!eligible;
  $('vaultArm').disabled=!eligible||!(windows?vaultWindowsReady():vaultReady())||saving||flashing;
  $('vaultClearShot').disabled=!connected()||vault.busy;
  $('vaultOpenUrl').hidden=!address;
  $('vaultUrlTargetRow').hidden=!address;
  $('vaultArmHelp').textContent=windows?
    (vaultWindowsReady()?'Choose Play & disconnect, then press the selected key once on Windows.':'Connect a calibrated pad with firmware 1.51 or later to open links from Windows Run.'):
    address?'Choose Play & disconnect, focus a browser window, then press the selected key.':
      'Choose Play & disconnect, focus the intended field, then press the selected key.';
  $('vaultOtpFields').hidden=$('vaultType').value!=='totp';
}
function listVault(selected='') {
  $('vaultEntries').replaceChildren(new Option('New entry',''));
  for(const entry of vault.entries||[]){
    $('vaultEntries').add(new Option(entry.name+' / '+typeNames[entry.type],entry.id));
  }
  $('vaultEntries').value=selected;
  const item=chosenVault();
  $('vaultName').value=item?.name||'';
  $('vaultType').value=item?.type||'password';
  $('vaultUrlTarget').value='browser';
  $('vaultValue').value='';
  $('vaultValue').placeholder=item?'Leave empty to keep the existing value':'Enter a value';
  $('otpAlgorithm').value=item?.algorithm||'SHA-1';
  $('otpDigits').value=item?.digits||6;
  $('otpPeriod').value=item?.period||30;
  $('vaultVisible').hidden=true;
  $('vaultVisible').textContent='';
  vaultDraw();
}
function lockVault(){
  if(vault.armed&&connected())link.ask('VCLEAR').catch(()=>{});
  vault.armed=false;
  vault.entries=null;
  vault.edited=false;
  $('vaultPass').value='';
  listVault();
}
function replaceOpenVault(work){
  if(vault.edited){
    confirmAction('Discard the open vault?','Changes since the last encrypted export will be discarded.','Discard changes',work);
  }else work();
}
$('vaultType').onchange=vaultDraw;
$('vaultUrlTarget').onchange=vaultDraw;
$('vaultEntries').onchange=()=>listVault($('vaultEntries').value);
document.querySelector('[data-tab=vault]').addEventListener('click',vaultDraw);
$('vaultNew').onclick=()=>replaceOpenVault(()=>{
  lockVault();vault.entries=[];vault.envelope=null;listVault();
  vaultNotice('Add an entry, then export the encrypted vault with a passphrase.');
});
$('vaultLock').onclick=()=>replaceOpenVault(()=>{
  lockVault();
  vaultNotice(vault.envelope?'Vault locked. Enter the passphrase to unlock the last saved copy.':'Vault locked. Open an encrypted file to unlock it.');
});
$('vaultOpenFile').onclick=()=>$('vaultFile').click();
$('vaultFile').onchange=()=>{
  const file=$('vaultFile').files[0];$('vaultFile').value='';
  if(!file)return;
  replaceOpenVault(async()=>{
    try{
      if(file.size>100000)throw Error('Choose a FriendsPad Vault/1 file under 100 KB.');
      const envelope=JSON.parse(await file.text());
      if(envelope.format!=='FriendsPad Vault/1')throw Error('Choose a FriendsPad Vault/1 encrypted file.');
      lockVault();vault.envelope=envelope;vaultDraw();
      vaultNotice('Enter the passphrase to unlock this file.');
    }catch(error){vaultNotice(error.message);}
  });
};
async function vaultWork(work){
  if(vault.busy)return;
  vault.busy=true;vaultDraw();
  try{await work();}
  catch(error){vaultNotice(error.message);}
  finally{vault.busy=false;vaultDraw();}
}
$('vaultUnlock').onclick=()=>vaultWork(async()=>{
  vault.entries=await VaultCrypto.open(vault.envelope,$('vaultPass').value);
  $('vaultPass').value='';
  vault.edited=false;listVault();
  vaultNotice('Vault unlocked.');
});
$('vaultSave').onclick=()=>vaultWork(async()=>{
  const pass=$('vaultPass').value;
  if(!pass)throw Error('Enter the passphrase to encrypt this export.');
  vault.envelope=await VaultCrypto.seal(vault.entries,pass);
  const blob=new Blob([JSON.stringify(vault.envelope,null,2)+'\n'],{type:'application/json'});
  const a=document.createElement('a');
  const url=URL.createObjectURL(blob);
  a.href=url;a.download='FriendsPad-Vault.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  vault.edited=false;$('vaultPass').value='';
  vaultNotice('Encrypted vault exported. Keep its passphrase separately.');
});
$('vaultApply').onclick=()=>{
  try{
    let id=$('vaultEntries').value;
    const existing=chosenVault();
    if(!id)id=bytesHex(crypto.getRandomValues(new Uint8Array(16)));
    const entry={
      id,type:$('vaultType').value,name:$('vaultName').value.trim(),
      value:$('vaultValue').value || (existing?.type===$('vaultType').value?existing.value:''),
      algorithm:$('otpAlgorithm').value,digits:Number($('otpDigits').value),period:Number($('otpPeriod').value)
    };
    vault.entries=VaultCrypto.checked([...vault.entries.filter(e=>e.id!==id),entry]);vault.edited=true;
    listVault(id);
    vaultNotice('Entry updated in memory. Export a new encrypted copy to keep it.');
  }catch(error){vaultNotice(error.message);}
};
$('vaultRemove').onclick=()=>{
  const item=chosenVault();
  if(!item)return;
  confirmAction('Remove this entry?','The current copy will change. Previous encrypted files remain on disk.','Remove entry',()=>{
    vault.entries=vault.entries.filter(e=>e.id!==item.id);vault.edited=true;listVault();
    vaultNotice('Entry removed from this vault session.');
  });
};
let hideTimer;
$('vaultReveal').onclick=()=>vaultWork(async()=>{
  const item=chosenVault();
  if(!item)return;
  const out=$('vaultVisible');
  out.textContent=item.type==='totp'?await VaultCrypto.code(item):item.value;
  out.hidden=false;
  clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{out.textContent='';out.hidden=true;},4000);
});
$('vaultOpenUrl').onclick=()=>{
  const item=chosenVault();
  if(item?.type==='url')window.open(new URL(item.value).href,'_blank','noopener,noreferrer');
};
function prepareStrokes(value,kind,azerty){
  const chars=Array.from(value).flatMap(ch=>{
    if(ch==='\n'||ch==='\r'||ch==='\t')throw Error('One-shot inputs must fit on one line.');
    return textStrokes(ch,azerty);
  });
  if(kind==='url'){chars.unshift([15,1]);chars.push([40,0]);}
  if(!chars.length||chars.length>96)throw Error('A physical key can type up to 96 keyboard strokes.');
  return Uint8Array.from(chars.flat());
}
function windowsUrlBytes(value){
  const url=new URL(value);
  if(url.username||url.password||!/^https:\/\/[a-z0-9][a-z0-9.-]*(?::\d{1,5})?(?:[/?#][a-z0-9_.:/?#=+-]*)?$/i.test(url.href))
    throw Error('Windows Run needs an HTTPS link with simple URL characters. Choose Focused browser for this address.');
  if(url.href.length>96)throw Error('Windows Run links can use up to 96 characters.');
  return new TextEncoder().encode(url.href);
}
$('vaultArm').onclick=()=>vaultWork(async()=>{
  const item=chosenVault(), current=link;
  if(!item||!vaultReady())throw Error('Connect and calibrate a pad running FriendsPad 1.2 or later.');
  if(saving||flashing)throw Error('Wait for the current operation to finish.');
  const time=Date.now();
  const value=item.type==='totp'?await VaultCrypto.code(item,time):item.type==='url'?new URL(item.value).href:item.value;
  const ttl=item.type==='totp'?Math.floor((item.period*1000-time%(item.period*1000)-4500)/1000):45;
  if(ttl<2)throw Error('Wait for the next authenticator code, then arm it.');
  if(current!==link)throw Error('Reconnect the pad and arm the entry again.');
  const azerty=azertyText(extended.data);
  if(azerty&&Number(current.version.split('.')[1])<35)throw Error('Flash FriendsPad 1.35 or later to type with the French layout.');
  const windows=item.type==='url'&&$('vaultUrlTarget').value==='windows';
  if(windows&&!vaultWindowsReady())throw Error('Flash FriendsPad 1.51 or later to open links on Windows.');
  const bytes=windows?windowsUrlBytes(value):prepareStrokes(value,item.type,azerty);
  saving=true;state();
  try{
    await current.chain;
    const mode=windows?'VWEB':'VBEGIN';
    const length=windows?bytes.length:bytes.length/2;
    await current.ask(`${mode} ${$('vaultKey').value} ${length} ${ttl}${azerty?' 1':''}`);
    for(let offset=0;offset<bytes.length;offset+=48){
      await current.ask('VPUT '+offset+' '+bytesHex(bytes.subarray(offset,offset+48)));
    }
    await current.ask('VEND');
    vault.armed=true;
    const instruction=windows?'Choose Play & disconnect, then press the selected key once on Windows.':
      item.type==='url'?'Choose Play & disconnect, focus a browser window, then press the selected key once.':
        'Choose Play & disconnect, focus the intended field, then press the selected key once.';
    vaultNotice(`Queued for ${ttl} seconds. ${instruction}`);
  }catch(error){
    if(link===current&&!current.broken)await current.ask('VCLEAR').catch(()=>{});
    throw error;
  }finally{bytes.fill(0);saving=false;state();}
});
$('vaultClearShot').onclick=()=>vaultWork(async()=>{
  if(!connected()){vaultNotice('Reconnect the pad or unplug its USB cable to clear any pending input.');return;}
  await link.ask('VCLEAR');
  vault.armed=false;
  vaultNotice('The pending input was cleared. Reconnecting a pad also clears queued input.');
});
window.addEventListener('pagehide',()=>{
  vault.entries=null;$('vaultValue').value='';$('vaultPass').value='';$('vaultVisible').textContent='';
});
vaultDraw();
