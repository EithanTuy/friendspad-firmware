const VaultCrypto=(()=>{
  const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  const format='FriendsPad Vault/1', rounds=600000;
  const header=encoder.encode(format);
  const algorithms=['SHA-1','SHA-256','SHA-512'];
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

  function base32(value){
    if(typeof value!=='string')throw Error('Enter a Base32 TOTP secret.');
    const text=value.toUpperCase().replace(/[\s-]/g,'').replace(/=+$/,'');
    if(!text||text.length>200||!/^[A-Z2-7]+$/.test(text))throw Error('Enter a Base32 TOTP secret.');
    const raw=[];
    let bits=0,acc=0;
    for(const char of text){
      acc=(acc<<5)|alphabet.indexOf(char);
      bits+=5;
      if(bits>=8){
        bits-=8;raw.push((acc>>bits)&255);
        acc&=(1<<bits)-1;
      }
    }
    if(raw.length<10||bits>=5||acc)throw Error('The TOTP secret has invalid Base32 padding or length.');
    return Uint8Array.from(raw);
  }

  function checked(entries){
    if(!Array.isArray(entries)||entries.length>64)throw Error('The vault can contain up to 64 entries.');
    const ids=new Set();
    return entries.map(item=>{
      if(!item||!['password','url','totp'].includes(item.type)||
         typeof item.id!=='string'||!/^[a-f0-9]{32}$/.test(item.id)||ids.has(item.id)||
         typeof item.name!=='string'||!item.name.trim()||item.name.length>64||
         typeof item.value!=='string'||!item.value.length||item.value.length>1000)
        throw Error('The vault contains an invalid entry.');
      const result={id:item.id,type:item.type,name:item.name,value:item.value};
      ids.add(item.id);
      if(item.type==='url'){
        let url;
        try{url=new URL(item.value);}catch{throw Error('Enter a complete HTTPS URL.');}
        if(url.protocol!=='https:'||url.username||url.password)throw Error('Use an HTTPS URL without embedded credentials.');
      }
      if(item.type==='totp'){
        if(!algorithms.includes(item.algorithm)||![6,7,8].includes(item.digits)||
           !Number.isInteger(item.period)||item.period<15||item.period>120)throw Error('Check the TOTP algorithm, digits and period.');
        base32(item.value);
        result.algorithm=item.algorithm;result.digits=item.digits;result.period=item.period;
      }
      return result;
    });
  }
  async function key(pass,salt,usage){
    if(typeof pass!=='string'||!pass||pass.length>1024)throw Error('Enter a vault passphrase.');
    const encoded=encoder.encode(pass);
    try {
      const password=await crypto.subtle.importKey('raw',encoded,'PBKDF2',false,['deriveKey']);
      return await crypto.subtle.deriveKey(
        {name:'PBKDF2',hash:'SHA-256',salt,iterations:rounds},
        password,{name:'AES-GCM',length:256},false,[usage]
      );
    }finally{encoded.fill(0);}
  }
  function encode(bytes){
    let text='';
    for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(text);
  }
  function decode(text,maxLength){
    if(typeof text!=='string'||text.length>4*Math.ceil(maxLength/3)||!/^[a-zA-Z0-9+/]+=*$/.test(text))throw Error('The encrypted vault file is invalid.');
    const bytes=Uint8Array.from(atob(text),x=>x.charCodeAt(0));
    if(bytes.length>maxLength)throw Error('The encrypted vault file is too large.');
    return bytes;
  }
  async function seal(entries,pass){
    const salt=crypto.getRandomValues(new Uint8Array(16));
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const payload=encoder.encode(JSON.stringify(checked(entries)));
    if(payload.length>65536)throw Error('The vault is too large. Remove an entry or use two vault files.');
    try{
      const derived=await key(pass,salt,'encrypt');
      const body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},derived,payload));
      return {format,kdf:'PBKDF2-SHA256',iterations:rounds,cipher:'AES-256-GCM',salt:encode(salt),iv:encode(iv),body:encode(body)};
    }finally{payload.fill(0);}
  }
  async function open(envelope,pass){
    if(!envelope||envelope.format!==format||envelope.kdf!=='PBKDF2-SHA256'||
       envelope.iterations!==rounds||envelope.cipher!=='AES-256-GCM')throw Error('Choose a FriendsPad Vault/1 file.');
    const salt=decode(envelope.salt,16), iv=decode(envelope.iv,12), body=decode(envelope.body,65552);
    if(salt.length!==16||iv.length!==12||body.length<18)throw Error('The encrypted vault file is invalid.');
    const derived=await key(pass,salt,'decrypt');
    let clear;
    try {clear=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:header},derived,body));}
    catch {throw Error('The passphrase is incorrect or the encrypted vault was altered.');}
    try{return checked(JSON.parse(decoder.decode(clear)));}
    finally{clear.fill(0);}
  }
  async function code(entry,ms=Date.now()){
    if(entry.type!=='totp')throw Error('Choose a TOTP entry.');
    const keyData=base32(entry.value);
    const step=BigInt(Math.floor(ms/(entry.period*1000)));
    const message=new Uint8Array(8);
    new DataView(message.buffer).setBigUint64(0,step);
    try{
      const key=await crypto.subtle.importKey('raw',keyData,{name:'HMAC',hash:entry.algorithm},false,['sign']);
      const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,message));
      const offset=mac[mac.length-1]&15;
      const number=(new DataView(mac.buffer).getUint32(offset)&0x7fffffff)%10**entry.digits;
      return String(number).padStart(entry.digits,'0');
    }finally{keyData.fill(0);}
  }
  return {seal,open,code,checked,base32,algorithms};
})();
