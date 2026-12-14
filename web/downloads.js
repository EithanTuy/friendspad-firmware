document.getElementById('fwhash').textContent=firmwareFiles.sha256;
document.getElementById('firmwareVersion').textContent='v'+buildVersion;
function downloadFirmware(data,name,type) {
 const bytes=Uint8Array.from(atob(data),ch=>ch.charCodeAt(0));
 const url=URL.createObjectURL(new Blob([bytes],{type}));
 const link=document.createElement('a');
 link.download=name;
 link.href=url;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),4000);
}
const kitButton=document.getElementById('dlkit');
kitButton.hidden=!firmwareFiles.kit;
kitButton.onclick=()=>downloadFirmware(firmwareFiles.kit,'FriendsPad-Windows-Flash.zip','application/zip');
document.getElementById('dlbin').onclick=()=>downloadFirmware(firmwareFiles.bin,'FriendsPad-RA4M1.bin','application/octet-stream');
