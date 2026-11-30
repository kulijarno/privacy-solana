// Browser client for the v2 pool: keys, notes, witness, in-browser Groth16 proving (noir witness + sunspot wasm), tx building, memo seal/open. Nothing secret is sent to the server.
import {poseidon2,poseidon3} from 'poseidon-lite';
import {keccak_256} from '@noble/hashes/sha3';
const P_FR=21888242871839275222246405745257275088548364400416034343698204186575808495617n,DEPTH=16,FEE=3000000n,MEMO_LEN=160;
const PS={2:poseidon2,3:poseidon3};const H=(...a)=>PS[a.length](a.map(x=>BigInt(x)));
const hex=u=>[...u].map(b=>b.toString(16).padStart(2,'0')).join('');const unhex=h=>Uint8Array.from((h.match(/../g)||[]).map(x=>parseInt(x,16)));
const rnd=()=>{let v=0n;for(const b of crypto.getRandomValues(new Uint8Array(31)))v=(v<<8n)|BigInt(b);return v};
const le=x=>{const b=new Uint8Array(32);let v=BigInt(x);for(let i=0;i<32;i++){b[i]=Number(v&255n);v>>=8n}return b};
const unle=b=>{let v=0n;for(let i=31;i>=0;i--)v=(v<<8n)|BigInt(b[i]);return v};
const rhash=(pkBytes)=>unle(keccak_256(pkBytes))%P_FR;
const zeros=[0n];for(let i=1;i<DEPTH;i++)zeros.push(H(zeros[i-1],zeros[i-1]));
function layers(leaves){let L=[leaves.slice()];for(let l=0;l<DEPTH;l++){const c=L[l],n=[];for(let i=0;i<Math.max(1,Math.ceil(c.length/2));i++)n.push(H(i*2<c.length?c[i*2]:zeros[l],i*2+1<c.length?c[i*2+1]:zeros[l]));L.push(n)}return L}
function pathOf(L,idx){const pe=[],pi=[];let i=idx;for(let l=0;l<DEPTH;l++){const s=i^1;pe.push(s<L[l].length?L[l][s]:zeros[l]);pi.push(!!(i&1));i>>=1}return{pe,pi}}
const keygen=()=>{const sk=rnd();return{sk,pk:H(sk,0)}};
const note=(amt,pk)=>({amt:BigInt(amt),pk:BigInt(pk),blind:rnd()});
const commit=n=>H(n.amt,n.pk,n.blind);
const S=x=>String(x);
// ---- prover (Go-wasm sunspot + noir witness) ----
let ready=null,CIRC=null,PKF=null;const files=new Map(),fds=new Map();let nextfd=10;
function setupFs(){const fsx=globalThis.fs;const enoent=()=>{const e=new Error('enoent');e.code='ENOENT';return e};
 const st=(sz,dir)=>({dev:0,ino:0,mode:dir?0o40755:0o100644,nlink:1,uid:0,gid:0,rdev:0,size:sz,blksize:4096,blocks:0,atimeMs:0,mtimeMs:0,ctimeMs:0,isDirectory:()=>!!dir});const norm=p=>p.replace(/^\.\//,'');
 fsx.open=(p,fl,m,cb)=>{p=norm(p);const creat=(fl&64)!==0;if(!files.has(p)){if(creat||(fl&1)||(fl&2))files.set(p,new Uint8Array(0));else return cb(enoent())}if(creat&&(fl&512))files.set(p,new Uint8Array(0));const fd=nextfd++;fds.set(fd,{p,pos:0});cb(null,fd)};
 fsx.close=(fd,cb)=>{fds.delete(fd);cb(null)};fsx.fstat=(fd,cb)=>{const f=fds.get(fd);cb(null,st(files.get(f.p).length))};
 fsx.stat=fsx.lstat=(p,cb)=>{p=norm(p);if(files.has(p))cb(null,st(files.get(p).length));else if(p==='.'||p==='/'||p==='')cb(null,st(0,1));else cb(enoent())};
 fsx.read=(fd,buf,off,len,pos,cb)=>{const f=fds.get(fd),d=files.get(f.p);const at=pos==null?f.pos:pos;const n=Math.max(0,Math.min(len,d.length-at));buf.set(d.subarray(at,at+n),off);if(pos==null)f.pos+=n;cb(null,n)};
 const ow=fsx.write;fsx.write=(fd,buf,off,len,pos,cb)=>{if(fd<=2)return ow.call(fsx,fd,buf,off,len,pos,cb);const f=fds.get(fd);let d=files.get(f.p);const at=pos==null?f.pos:pos;if(at+len>d.length){const n=new Uint8Array(at+len);n.set(d);d=n;files.set(f.p,d)}d.set(buf.subarray(off,off+len),at);if(pos==null)f.pos+=len;cb(null,len)}}
async function init(base){if(ready)return ready;ready=(async()=>{setupFs();await NoirLib.initACVM(fetch(base+'acvm_js_bg.wasm'));await NoirLib.initNoirC(fetch(base+'noirc_abi_wasm_bg.wasm'));
 CIRC=await (await fetch(base+'giling2.json')).json();for(const f of['giling2.json','giling2.ccs','giling2.pk'])files.set(f,new Uint8Array(await (await fetch(base+f)).arrayBuffer()));
 globalThis.__sunspotMod=await WebAssembly.compileStreaming(fetch(base+'sunspot.wasm'))})();return ready}
async function proveDirect(base,inputs){await init(base);const noir=new NoirLib.Noir(CIRC);const r=await noir.execute(inputs);files.set('giling2.gz',new Uint8Array(r.witness));files.delete('giling2.proof');files.delete('giling2.pw');
 const go=new Go();go.argv=['sunspot','prove','giling2.json','giling2.gz','giling2.ccs','giling2.pk'];const inst=await WebAssembly.instantiate(globalThis.__sunspotMod,go.importObject);await go.run(inst);return files.get('giling2.proof')}
// ins: [{note:{amt,blind},sk,idx}|null]x2 (note.pk derived); outs:[{amt,pk,blind}]x2
async function transact(base,{leaves,ins,outs,pubIn=0n,pubOut=0n,rhBytes}){
 const L=layers(leaves);const root=L[DEPTH][0];const dummy=()=>({note:{amt:0n,blind:rnd()},sk:rnd(),idx:0,dummy:true});const I=[0,1].map(k=>ins[k]||dummy());
 const nfs=I.map(x=>H(x.sk,x.note.blind,x.idx));const ocs=outs.map(commit);const rh=rhash(rhBytes);
 const paths=I.map(x=>x.dummy?{pe:Array(DEPTH).fill(0n),pi:Array(DEPTH).fill(false)}:pathOf(L,x.idx));
 const inputs={root:S(root),nf0:S(nfs[0]),nf1:S(nfs[1]),out_c0:S(ocs[0]),out_c1:S(ocs[1]),public_in:S(pubIn),public_out:S(pubOut),fee:S(FEE),recipient_hash:S(rh),
  in_amt:I.map(x=>S(x.note.amt)),in_sk:I.map(x=>S(x.sk)),in_blind:I.map(x=>S(x.note.blind)),in_pe:paths.map(p=>p.pe.map(S)),in_pi:paths.map(p=>p.pi),
  out_amt:outs.map(o=>S(o.amt)),out_pk:outs.map(o=>S(o.pk)),out_blind:outs.map(o=>S(o.blind))};
 const t0=performance.now();const proof=await prove(base,inputs);return{root:root.toString(),nfs:nfs.map(String),ocs:ocs.map(String),rh:rh.toString(),proof:hex(proof),pubIn:String(pubIn),pubOut:String(pubOut),prove_ms:Math.round(performance.now()-t0)}}
// ---- memo (x25519 + AES-GCM, same format as giling2-memo.mjs) ----
async function aesKey(shared,epk){const pre=new TextEncoder().encode('giling2-memo');const b=new Uint8Array(pre.length+64);b.set(pre);b.set(shared,pre.length);b.set(epk,pre.length+32);return crypto.subtle.importKey('raw',new Uint8Array(await crypto.subtle.digest('SHA-256',b)),'AES-GCM',false,['encrypt','decrypt'])}
async function sealMemo(xpubHex,amt,blind,slot){const e=await crypto.subtle.generateKey({name:'X25519'},true,['deriveBits']);const epk=new Uint8Array(await crypto.subtle.exportKey('raw',e.publicKey));
 const rp=await crypto.subtle.importKey('raw',unhex(xpubHex),{name:'X25519'},false,[]);const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'X25519',public:rp},e.privateKey,256));
 const pt=new Uint8Array(41);new DataView(pt.buffer).setBigUint64(0,BigInt(amt),true);pt.set(le(blind),8);pt[40]=slot;const nonce=crypto.getRandomValues(new Uint8Array(12));
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},await aesKey(shared,epk),pt));const m=new Uint8Array(MEMO_LEN);m.set(epk);m.set(nonce,32);m.set(ct,44);return hex(m)}
async function openMemo(xpriv,memoHex){try{const m=unhex(memoHex),epk=m.slice(0,32),nonce=m.slice(32,44),ct=m.slice(44,101);const priv=await crypto.subtle.importKey('jwk',xpriv,{name:'X25519'},false,['deriveBits']);
 const pub=await crypto.subtle.importKey('raw',epk,{name:'X25519'},false,[]);const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'X25519',public:pub},priv,256));
 const pt=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},await aesKey(shared,epk),ct));return{amt:new DataView(pt.buffer).getBigUint64(0,true).toString(),blind:unle(pt.slice(8,40)).toString(),slot:pt[40]}}catch(e){return null}}
async function newWallet(){const k=keygen();const kp=await crypto.subtle.generateKey({name:'X25519'},true,['deriveBits']);const xpub=hex(new Uint8Array(await crypto.subtle.exportKey('raw',kp.publicKey)));const xpriv=await crypto.subtle.exportKey('jwk',kp.privateKey);
 return{sk:k.sk.toString(),pk:k.pk.toString(),xpub,xpriv,code:'gp1.'+k.pk.toString(16)+'.'+xpub,notes:[],created:Date.now()}}
// ---- tx (deposit only: the depositor wallet is the fee payer/signer) ----
function transactIx(web3,PID,a){const enc=new TextEncoder();const u64=v=>{const b=new Uint8Array(8);new DataView(b.buffer).setBigUint64(0,BigInt(v),true);return b};const vec=b=>{const l=new Uint8Array(4);new DataView(l.buffer).setUint32(0,b.length,true);const o=new Uint8Array(4+b.length);o.set(l);o.set(b,4);return o};
 return crypto.subtle.digest('SHA-256',enc.encode('global:transact')).then(d=>{const disc=new Uint8Array(d).slice(0,8);const parts=[disc,le(a.root),le(a.nfs[0]),le(a.nfs[1]),le(a.ocs[0]),le(a.ocs[1]),u64(a.pubIn),u64(a.pubOut),le(a.rh),vec(unhex(a.proof)),vec(unhex(a.memo))];
  const n=parts.reduce((s,p)=>s+p.length,0),data=new Uint8Array(n);let o=0;for(const p of parts){data.set(p,o);o+=p.length}
  const pda=(seed,x)=>web3.PublicKey.findProgramAddressSync([enc.encode(seed),...(x==null?[]:[le(x)])],PID)[0];
  return new web3.TransactionInstruction({programId:PID,data:Buffer.from(data),keys:[{pubkey:pda('pool'),isSigner:false,isWritable:true},{pubkey:pda('nf',a.nfs[0]),isSigner:false,isWritable:true},{pubkey:pda('nf',a.nfs[1]),isSigner:false,isWritable:true},{pubkey:a.recipient,isSigner:false,isWritable:true},{pubkey:a.relayer,isSigner:true,isWritable:true},{pubkey:web3.SystemProgram.programId,isSigner:false,isWritable:false}]})})}
// each proof runs in a fresh iframe: the Go wasm runtime cannot be restarted in one page
async function prove(base,inputs){if(globalThis.__inProverFrame)return proveDirect(base,inputs);
 return new Promise((res,rej)=>{const f=document.createElement('iframe');f.style.display='none';const id=Math.random().toString(36).slice(2);
  const on=e=>{if(e.source!==f.contentWindow||!e.data)return;if(e.data.t==='ready'){f.contentWindow.postMessage({t:'prove',id,base,inputs},'*')}else if(e.data.t==='proof'&&e.data.id===id){cleanup();res(e.data.proof)}else if(e.data.t==='error'&&e.data.id===id){cleanup();rej(new Error(e.data.err))}};
  const cleanup=()=>{removeEventListener('message',on);f.remove()};addEventListener('message',on);f.src=base+'prover.html';document.body.appendChild(f)})}
if(globalThis.__inProverFrame){addEventListener('message',async e=>{const d=e.data;if(d&&d.t==='prove'){try{const pr=await proveDirect(d.base,d.inputs);parent.postMessage({t:'proof',id:d.id,proof:pr},'*')}catch(err){parent.postMessage({t:'error',id:d.id,err:String(err&&err.message||err)},'*')}}});parent.postMessage({t:'ready'},'*')}
globalThis.GP2={H,rnd,keygen,note,commit,layers,pathOf,rhash,hex,unhex,le,init,prove,transact,sealMemo,openMemo,newWallet,transactIx,FEE,DEPTH,MEMO_LEN};
