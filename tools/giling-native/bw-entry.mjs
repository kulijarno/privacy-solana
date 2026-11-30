import {poseidon1,poseidon2,poseidon3,poseidon4} from 'poseidon-lite';
const PS={1:poseidon1,2:poseidon2,3:poseidon3,4:poseidon4};
const H=(...a)=>PS[a.length](a.map(x=>BigInt(x)));
const hex=(u8)=>[...u8].map(b=>b.toString(16).padStart(2,'0')).join('');
window.GP={H,
 async newWallet(){const b=crypto.getRandomValues(new Uint8Array(31));let sk=0n;for(const x of b)sk=(sk<<8n)|BigInt(x);
  const kp=await crypto.subtle.generateKey({name:'X25519'},true,['deriveBits']);
  const xpub=new Uint8Array(await crypto.subtle.exportKey('raw',kp.publicKey));const xpriv=await crypto.subtle.exportKey('jwk',kp.privateKey);
  const pk=H(sk,0);return{sk:sk.toString(),pk:pk.toString(),xpub:hex(xpub),xpriv,code:'gp1.'+pk.toString(16)+'.'+hex(xpub)}},
 async openMemo(xpriv,memoHex){try{const m=Uint8Array.from(memoHex.match(/../g).map(h=>parseInt(h,16)));const epk=m.slice(0,32),nonce=m.slice(32,44),ct=m.slice(44,101);
  const priv=await crypto.subtle.importKey('jwk',xpriv,{name:'X25519'},false,['deriveBits']);const pub=await crypto.subtle.importKey('raw',epk,{name:'X25519'},false,[]);
  const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'X25519',public:pub},priv,256));
  const pre=new TextEncoder().encode('giling2-memo');const buf=new Uint8Array(pre.length+32+32);buf.set(pre);buf.set(shared,pre.length);buf.set(epk,pre.length+32);
  const k=await crypto.subtle.importKey('raw',new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),'AES-GCM',false,['decrypt']);
  const pt=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},k,ct));
  let amt=0n;for(let i=7;i>=0;i--)amt=(amt<<8n)|BigInt(pt[i]);let blind=0n;for(let i=31;i>=0;i--)blind=(blind<<8n)|BigInt(pt[8+i]);return{amt:amt.toString(),blind:blind.toString(),slot:pt[40]}}catch(e){return null}}};
