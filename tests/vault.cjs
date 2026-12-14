'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const source=fs.readFileSync(path.resolve(__dirname,'../web/vault-crypto.js'),'utf8');
const sandbox={crypto:crypto.webcrypto,TextEncoder,TextDecoder,Uint8Array,DataView,btoa,atob,URL};
vm.createContext(sandbox);
vm.runInContext(source+'\nthis.api=VaultCrypto;',sandbox);
const api=sandbox.api;

function encodeSecret(bytes){
  const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let word=0,bits=0,text='';
  for(const byte of bytes){
    word=(word<<8)|byte;bits+=8;
    while(bits>=5){bits-=5;text+=letters[(word>>bits)&31];}
    word&=(1<<bits)-1;
  }
  if(bits)text+=letters[word<<(5-bits)];
  return text;
}
async function test(){
  const input=[{
    id:'2'.repeat(32),name:'Test entry',type:'password',value:'Fixture-only!54'
  }];
  const valid=await api.seal(input,'fixture passphrase for AES');
  const next=await api.seal(input,'fixture passphrase for AES');
  assert.notEqual(valid.salt,next.salt);
  assert.notEqual(valid.iv,next.iv);
  assert(!JSON.stringify(valid).includes('Fixture-only'));
  assert.deepEqual(JSON.parse(JSON.stringify(await api.open(valid,'fixture passphrase for AES'))),input);
  await assert.rejects(api.open(valid,'incorrect'),/passphrase/);
  const body=Buffer.from(valid.body,'base64');
  body[9]^=2;
  await assert.rejects(api.open({...valid,body:body.toString('base64')},'fixture passphrase for AES'),/altered/);
  await assert.rejects(api.open({...valid,iterations:1},'fixture passphrase for AES'),/Vault\/1/);
  assert.throws(()=>api.checked([{...input[0],type:'url',value:'https://a:b@example.org'}]),/credentials/);
  const vectors=[
    ['12345678901234567890','SHA-1','94287082','07081804'],
    ['12345678901234567890123456789012','SHA-256','46119246','68084774'],
    ['1234567890123456789012345678901234567890123456789012345678901234','SHA-512','90693936','25091201']
  ];
  for(const [seed,algorithm,a,b] of vectors){
    const value=encodeSecret(Buffer.from(seed));
    const item={type:'totp',value,algorithm,digits:8,period:30};
    assert.equal(await api.code(item,59000),a);
    assert.equal(await api.code(item,1111111109000),b);
  }
  assert.throws(()=>api.base32('MALFORMED809'),/Base32/);
  console.log('PASS vault encryption round trip, wrong passphrase, altered archive, URL validation and RFC 6238 vectors.');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
