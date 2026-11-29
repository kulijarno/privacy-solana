// In-browser client for privacy-solana (devnet). Secrets never leave this page.
import {Noir} from '@noir-lang/noir_js'; import initNoirC from '@noir-lang/noirc_abi'; import initACVM from '@noir-lang/acvm_js';
import {buildPoseidon} from 'circomlibjs';
import {Connection,Keypair,PublicKey,Transaction,TransactionInstruction,SystemProgram,ComputeBudgetProgram} from '@solana/web3.js';
let P,F; const hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join(''); const unhex=h=>Uint8Array.from(h.match(/../g).map(x=>parseInt(x,16)));
const leToFr=b=>F.toObject(F.e(BigInt('0x'+hex([...b].reverse())))); const frToLe=f=>unhex(F.toObject(F.e(f)).toString(16).padStart(64,'0')).reverse();
const hash2=(a,b)=>frToLe(P([leToFr(a),leToFr(b)])); const dec=b=>leToFr(b).toString();
async function init(){ if(!P){P=await buildPoseidon();F=P.F} }
// --- encrypted local storage (AES-GCM, key from passphrase via PBKDF2) ---
async function key(pass,salt){const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function seal(pass,obj){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(pass,salt),new TextEncoder().encode(JSON.stringify(obj))));return {salt:hex(salt),iv:hex(iv),ct:hex(ct)}}
async function open(pass,box){const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(box.iv)},await key(pass,unhex(box.salt)),unhex(box.ct));return JSON.parse(new TextDecoder().decode(pt))}
async function newNote(){await init();const s=new Uint8Array(32),n=new Uint8Array(32);crypto.getRandomValues(s.subarray(0,31));crypto.getRandomValues(n.subarray(0,31));return {secret:hex(s),nullifier:hex(n),commitment:hex(hash2(s,n))}}
async function saveNote(pass,note){const box=await seal(pass,note);const L=JSON.parse(localStorage.getItem('spc_notes')||'[]');L.push(box);localStorage.setItem('spc_notes',JSON.stringify(L));return L.length-1}
async function loadNote(pass,i){return open(pass,JSON.parse(localStorage.getItem('spc_notes'))[i])}
// --- deposit: signer is a wallet provider (window.solana) or a given Keypair for tests ---
const disc=async n=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('global:'+n))).slice(0,8);
async function deposit(conn,prog,signer,commitmentHex){const PROG=new PublicKey(prog);const [POOL]=PublicKey.findProgramAddressSync([new TextEncoder().encode('pool')],PROG);
 const data=new Uint8Array([...await disc('deposit'),...unhex(commitmentHex)]);
 const ix=new TransactionInstruction({programId:PROG,data:Buffer.from(data),keys:[{pubkey:POOL,isSigner:false,isWritable:true},{pubkey:signer.publicKey,isSigner:true,isWritable:true},{pubkey:SystemProgram.programId,isSigner:false,isWritable:false}]});
 const tx=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:400000}),ix);tx.feePayer=signer.publicKey;tx.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;
 if(signer.secretKey){tx.sign(signer)}else{await signer.signTransaction(tx)}
 const sig=await conn.sendRawTransaction(tx.serialize());await conn.confirmTransaction(sig,'confirmed');return sig}
// --- Merkle path from public leaves ---
async function merklePath(leavesHex,commitmentHex){await init();const leaves=leavesHex.map(unhex);const LEAF=leavesHex.indexOf(commitmentHex);if(LEAF<0)throw new Error('commitment not in pool');
 const H=16,zeros=[new Uint8Array(32)];for(let k=1;k<H;k++)zeros.push(hash2(zeros[k-1],zeros[k-1]));
 let layers=[leaves];for(let k=0;k<H;k++){const prev=layers[k],next=[];for(let i=0;i<Math.max(2,prev.length+(prev.length%2));i+=2)next.push(hash2(prev[i]||zeros[k],prev[i+1]||zeros[k]));layers.push(next)}
 const root=layers[H][0];const pe=[],pi=[];let idx=LEAF;for(let k=0;k<H;k++){const sib=idx%2===0?idx+1:idx-1;pe.push(layers[k][sib]||zeros[k]);pi.push(idx%2);idx>>=1}return {LEAF,root,pe,pi}}
// recipient hash = keccak256(pubkey) reduced to field (same as program)
async function keccak(b){const {keccak_256}=await import('@noble/hashes/sha3.js');return keccak_256(b)}
async function witnessInputs(note,leavesHex,recipient,fee){await init();const m=await merklePath(leavesHex,note.commitment);
 const s=unhex(note.secret),n=unhex(note.nullifier);const u64=v=>{const b=new Uint8Array(32);new DataView(b.buffer).setBigUint64(0,BigInt(v),true);return b};
 const nh=hash2(n,u64(m.LEAF));const rh=frToLe(leToFr(await keccak(new PublicKey(recipient).toBytes())));
 return {inputs:{secret:dec(s),nullifier:dec(n),root:dec(m.root),nullifier_hash:dec(nh),recipient_hash:dec(rh),fee:String(fee),path_elements:m.pe.map(dec),path_indices:m.pi},pub:{root:hex(m.root),nullifier_hash:hex(nh),recipient,recipient_hash:hex(rh),fee}}}
async function witness(circuit,inputs,acvmUrl,abiUrl){await initACVM(fetch(acvmUrl));await initNoirC(fetch(abiUrl));const r=await new Noir(circuit).execute(inputs);return r.witness}
const b64u=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); const unb64u=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function rkGen(){const k=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const pub=new Uint8Array(await crypto.subtle.exportKey('raw',k.publicKey));const priv=await crypto.subtle.exportKey('jwk',k.privateKey);return {priv,code:'spc1'+b64u(pub)}}
const codePub=code=>{if(!/^spc1[A-Za-z0-9_-]+$/.test(code))throw new Error('not a receive code');return unb64u(code.slice(4))};
async function mailboxId(code){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',codePub(code)))).slice(0,32)}
async function aesFrom(priv,pubRaw){const bits=await crypto.subtle.deriveBits({name:'ECDH',public:await crypto.subtle.importKey('raw',pubRaw,{name:'ECDH',namedCurve:'P-256'},false,[])},priv,256);const hk=await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(0),info:new TextEncoder().encode('spc-note-v1')},hk,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encryptTo(code,obj){const e=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const epk=new Uint8Array(await crypto.subtle.exportKey('raw',e.publicKey));const key=await aesFrom(e.privateKey,codePub(code));const iv=crypto.getRandomValues(new Uint8Array(12));const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(obj))));return {epk:hex(epk),iv:hex(iv),ct:hex(ct)}}
async function decryptWith(privJwk,box){const priv=await crypto.subtle.importKey('jwk',privJwk,{name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);const key=await aesFrom(priv,unhex(box.epk));const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(box.iv)},key,unhex(box.ct));return JSON.parse(new TextDecoder().decode(pt))}
async function exitKey(privJwk,i){const d=unb64u(privJwk.d);const k=await crypto.subtle.importKey('raw',d,'HKDF',false,['deriveBits']);const seed=new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('spc-exit-v1'),info:new TextEncoder().encode('exit-'+i)},k,256));return Keypair.fromSeed(seed)}
window.SPC={exitKey,rkGen,mailboxId,encryptTo,decryptWith,seal,openBox:open,init,newNote,saveNote,loadNote,deposit,witnessInputs,witness,Connection,Keypair,PublicKey,SystemProgram,Transaction,hex,unhex};
