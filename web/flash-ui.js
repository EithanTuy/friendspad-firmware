const browserCanFlash=Boolean(isSecureContext&&navigator.usb);
const companionCanFlash=Boolean(localDfuToken);
const canFlash=browserCanFlash||companionCanFlash;
let flashSelection=null,choosingDfu=false;
const attempted=new Set();
const dfuIdentity=device=>device.serialNumber||'xiao-ra4m1-dfu';
if(navigator.usb?.addEventListener){
  navigator.usb.addEventListener('disconnect',event=>{
    const device=event.device;
    if(device.vendorId===RA4M1_DFU.vendorId&&device.productId===RA4M1_DFU.productId)attempted.delete(dfuIdentity(device));
  });
}
const progress=$('flashProgress'), flashStatus=$('flashStatus');
const flashButton=$('pickDfu'),restartDfuButton=$('restartDfu');
function drawFirmwareActions(){
  const busy=flashing||restartingDfu||choosingDfu||Boolean(flashSelection);
  flashButton.disabled=!canFlash||busy;
  restartDfuButton.disabled=!canFlash||!isSecureContext||!navigator.serial||busy||connecting||saving||
    Boolean(link&&!link.synced)||sequenceTestActive()||scriptTestPreparing;
}
document.addEventListener('firmware-controls',drawFirmwareActions);
drawFirmwareActions();
$('usbSupport').textContent=companionCanFlash?'Local DFU launcher':browserCanFlash?'WebUSB available':'WebUSB unavailable';
if(!canFlash){
  flashStatus.textContent=firmwareFiles.kit?'Download the Windows flash kit and run Open-FriendsPad-Firefox.cmd to flash in Firefox.':
    'Run Open-FriendsPad-Firefox.cmd from this folder to flash in Firefox.';
}
$('flashDialog').addEventListener('close',async()=>{
  if(flashing||!flashSelection)return;
  const cancelled=flashSelection;
  flashSelection=null;
  if(cancelled.local){
    choosingDfu=true;drawFirmwareActions();
    try{await LocalDfu.cancel();flashStatus.textContent='Firmware write cancelled.';}
    catch(error){flashStatus.textContent=error.message;}
    finally{choosingDfu=false;drawFirmwareActions();}
  }else drawFirmwareActions();
});
async function restartPadIntoDfu(){
  if(restartDfuButton.disabled)return;
  restartingDfu=true;state();
  flashStatus.textContent='Opening the XIAO serial port for restart…';
  progress.hidden=true;
  try{
    const current=link;
    let port;
    if(current){
      current.synced=false;
      await current.chain;
      if(link!==current)throw Error('The pad disconnected before the restart.');
      port=current.port;
      await drop(current,'');
    }else port=await navigator.serial.requestPort({filters:[RA4M1_CDC]});
    const detached=await requestXiaoDfuRestart(port,navigator.serial);
    flashStatus.textContent=detached?'The serial port disconnected. Choose XIAO bootloader to continue.':
      'Restart requested. Choose XIAO bootloader. If it is missing, hold BOOT while reconnecting the USB cable.';
  }catch(error){
    flashStatus.textContent=error.name==='NotFoundError'?'No XIAO serial port selected.':error.name==='NetworkError'?
      'The serial port could not restart. Close other serial apps, or hold BOOT while reconnecting the USB cable.':
      error.message;
  }finally{
    restartingDfu=false;state();
  }
}
restartDfuButton.onclick=()=>{
  if(restartDfuButton.disabled)return;
  if(link&&dirty())confirmAction('Restart with unsaved settings?',
    'The pad will reopen with its saved settings. Cancel and use Save to pad to keep your current settings on the device.',
    'Restart into DFU',restartPadIntoDfu);
  else restartPadIntoDfu();
};
$('cancelFlash').onclick=()=>$('flashDialog').close();
flashButton.onclick=async()=>{
  if(flashButton.disabled)return;
  if(link){
    flashStatus.textContent='Choose Restart into DFU first, or disconnect the pad and use its BOOT button.';
    return;
  }
  choosingDfu=true;drawFirmwareActions();
  flashStatus.textContent=companionCanFlash?'Checking the local DFU connection…':'Choose the XIAO RA4M1 DFU in the USB picker.';
  progress.hidden=true;
  try{
    const device=companionCanFlash?await LocalDfu.select():await navigator.usb.requestDevice({filters:[RA4M1_DFU]});
    if(!companionCanFlash&&attempted.has(dfuIdentity(device))){
      throw Error('Unplug and re-enter DFU mode before writing to this XIAO again.');
    }
    const image=await validatedFirmware();
    flashSelection={device,image,local:companionCanFlash};
    const id=device.serialNumber||device.serial;
    $('flashTarget').textContent=(device.productName||'XIAO RA4M1 DFU')+
      (id?' / '+id:'')+' · '+image.length.toLocaleString()+' bytes';
    flashStatus.textContent='Firmware SHA-256 verified.';
    $('flashDialog').showModal();
  }catch(error){
    flashStatus.textContent=error.name==='NotFoundError'?'No DFU device selected.':error.message;
  }finally{
    choosingDfu=false;drawFirmwareActions();
  }
};
$('writeFirmware').onclick=async()=>{
  if(flashing||!flashSelection)return;
  flashing=true;
  const {device,image,local}=flashSelection;
  if(!local)attempted.add(dfuIdentity(device));
  flashSelection=null;
  $('flashDialog').close();
  state();
  let nextAllowed=0;
  progress.hidden=false;
  progress.value=0;
  flashStatus.textContent='Opening the XIAO code-flash interface…';
  const session=local?new LocalDfu():new XiaoDfu(device);
  try{
    const restartRequested=await session.write(image,(phase,block,total)=>{
      if(block<total&&performance.now()<nextAllowed)return;
      nextAllowed=performance.now()+80;
      progress.value=(phase==='Writing'?0:50)+50*block/total;
      flashStatus.textContent=phase==='Restarting'?'Firmware verified. Requesting application restart…':
        phase+' · '+block+' of '+total+' blocks';
    });
    progress.value=100;
    flashStatus.textContent=restartRequested?
      'Firmware verified. Restart requested. Choose Connect pad when the serial port returns.':
      'Firmware verified. If the pad stays in DFU mode, unplug and reconnect normally, then choose Connect pad.';
  }catch(error){
    flashStatus.textContent=error.name==='NetworkError'?
      'The USB interface could not be opened. Check that WinUSB is attached to PID 8049 and close other flash tools.':
      error.message;
    if(progress.value===0)$('flashHelp').open=true;
  }finally{
    await session.close();
    flashing=false;
    state();
  }
};
