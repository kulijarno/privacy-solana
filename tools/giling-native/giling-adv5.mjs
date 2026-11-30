import * as L from './giling-lib.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,SystemProgram,PublicKey} from '@solana/web3.js';
import fs from 'fs';
const SF='giling-adv5-state.json';const N=Number(process.env.N||90),NW=5,F=L.FEE,G=10000000n,D=G+2n*F;const memo=Buffer.alloc(L.MEMO_LEN);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rf=async(u,o)=>{for(let a=0;a<40;a++){const r=await fetch(u,o);if(r.status!==429)return r;await sleep(Math.min(1000*(a+1),15000))}return fetch(u,o)};
const conn=new Connection('https://api.devnet.solana.com',{commitment:'confirmed',fetch:rf,disableRetryOnRateLimit:true});
const ROOTS=['devnet-wallet.json','giling-root2.json','giling-root3.json'].map(f=>Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f)))));
const KP=k=>Keypair.fromSecretKey(Uint8Array.from(k));

const pk=k=>KP(k).publicKey;

const mk=()=>Array.from(Keypair.generate().secretKey);
let S;try{S=JSON.parse(fs.readFileSync(SF))}catch(e){S=null}
if(!S){S={actors:[],rels:[],sched:null,t0:null,shifted:0};for(let j=0;j<6;j++)S.rels.push({kp:mk(),mid:mk(),root:j%3});
 for(let i=0;i<N;i++)S.actors.push({i,whale:i<NW,kp:mk(),rel:mk(),m1:mk(),m2:mk(),rc:mk(),stage:'new',done:{}})}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S));save();
async function R(fn){for(let a=0;a<40;a++){try{return await fn()}catch(e){await sleep(Math.min(1500*(a+1),15000))}}throw new Error('R fail')}
async function send(ixs,signers){const t=new Transaction().add(...ixs);t.feePayer=signers[0].publicKey;
 t.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;t.sign(...signers);
 const sig=await R(()=>conn.sendRawTransaction(t.serialize()));
 for(let a=0;a<60;a++){const st=await R(()=>conn.getSignatureStatuses([sig]));const v=st.value[0];if(v&&v.err)throw new Error('tx err '+JSON.stringify(v.err));if(v&&(v.confirmationStatus==='confirmed'||v.confirmationStatus==='finalized'))return sig;await sleep(1200)}
 throw new Error('confirm timeout '+sig)}
const cu=ComputeBudgetProgram.setComputeUnitLimit({units:600000});


// funding in 2-hop chains: funder0 -> m1 -> m2 -> (kp, rel). distinct chain per actor
const NR=6;const T2=Number(D)-Number(F)+3000000+3000000+5000, T1=T2+5000; // m2 pays kp(D-F... see below)
for(const r of S.rels){const f0=ROOTS[r.root];
 if(!r.f1){const b=await R(()=>conn.getBalance(pk(r.mid)));if(b>0)r.f1=true}
 if(!r.f1){await send([SystemProgram.transfer({fromPubkey:f0.publicKey,toPubkey:pk(r.mid),lamports:300000000+5000})],[f0]);r.f1=true;save()}
 if(!r.f2){const b=await R(()=>conn.getBalance(pk(r.kp)));if(b>0)r.f2=true}
 if(!r.f2){await send([SystemProgram.transfer({fromPubkey:pk(r.mid),toPubkey:pk(r.kp),lamports:300000000})],[KP(r.mid)]);r.f2=true;save()}}
for(const a of S.actors){const funder0=ROOTS[a.i%3];
 if(!a.f1){const b=await R(()=>conn.getBalance(pk(a.m1)));if(b>0)a.f1=true}
 if(!a.f1){a.f1sig=await send([SystemProgram.transfer({fromPubkey:funder0.publicKey,toPubkey:pk(a.m1),lamports:Number(D)+7000000+10000})],[funder0]);a.f1=true;save();await sleep(200)}
 if(!a.f2){const b=await R(()=>conn.getBalance(pk(a.m2)));if(b>0)a.f2=true}
 if(!a.f2){a.f2sig=await send([SystemProgram.transfer({fromPubkey:pk(a.m1),toPubkey:pk(a.m2),lamports:Number(D)+7000000+5000})],[KP(a.m1)]);a.f2=true;save();await sleep(200)}
 if(!a.f3){const b=await R(()=>conn.getBalance(pk(a.kp)));if(b>0)a.f3=true}
 if(!a.f3){a.f3sig=await send([SystemProgram.transfer({fromPubkey:pk(a.m2),toPubkey:pk(a.kp),lamports:Number(D)+3000000})],[KP(a.m2)]);a.f3=true;save();await sleep(200)}}
console.log('funded',N);
const nt=n=>({amt:BigInt(n[0]),secret:BigInt(n[1]),nul:BigInt(n[2])});const ns=n=>[String(n.amt),String(n.secret),String(n.nul)];
let {tree,evs}=await L.syncTree(conn);console.log('synced',tree.leaves.length);
const bySig=new Map(evs.map(e=>[e.idx,e.sig]));
async function task(a,kind){
 if(a.done[kind])return;
 {const sg0=await R(()=>conn.getSignaturesForAddress(L.POOL,{limit:1}));if(!global.lastSig||sg0[0].signature!==global.lastSig){({tree,evs}=await L.syncTree(conn));for(const e of evs)bySig.set(e.idx,e.sig)}}
 const pend=a.pend&&a.pend[kind];
 if(pend&&tree.leaves[pend.idx]!==undefined&&tree.leaves[pend.idx]===BigInt(pend.oc0)){a.done[kind]={sig:bySig.get(pend.idx),ts:Date.now()/1000};save();return}
 const dummy=Keypair.generate().publicKey;let rcp=dummy,ins=[],outs,pubIn=0n,pubOut=0n,rel;
 const idx=tree.leaves.length;
 if(kind==='dep'){const c=L.note(D-F),Z=L.note(0);outs=[c,Z];pubIn=D;rel=KP(a.kp);a.note=ns(c);a.idx=idx}
 else{const c=nt(a.note);pubOut=G;outs=[L.note(0),L.note(0)];ins=[{note:c,idx:a.idx}];if(a.ri===undefined)a.ri=Math.floor(Math.random()*NR);rel=KP(S.rels[a.ri].kp);rcp=pk(a.rc)}
 const rh=L.rhash(rcp);a.pend=a.pend||{};a.pend[kind]={idx,oc0:String(L.commit(outs[0]))};save();
 const p=L.prove({tree,ins,outs,pubIn,pubOut,rh});
 const sig=await send([cu,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn,pubOut,rh,proof:p.proof,memo,recipient:rcp,relayer:rel.publicKey})],[rel]);
 global.lastSig=sig;tree.add(L.commit(outs[0]));tree.add(L.commit(outs[1]));a.done[kind]={sig,ts:Date.now()/1000};save();console.log(kind,a.i,sig.slice(0,10));}
if(!S.sched){const t0=Date.now()/1000;S.t0=t0;S.sched=[];for(const a of S.actors){const dt=t0+Math.random()*1200;S.sched.push({i:a.i,kind:'dep',at:dt});S.sched.push({i:a.i,kind:'exit',at:dt+300+Math.random()*1500})}S.sched.sort((x,y)=>x.at-y.at);save()}
// shift overdue tasks (after a sandbox restart) and count them
{const now=Date.now()/1000;for(const e of S.sched){if(!S.actors[e.i].done[e.kind]&&e.at<now-120){e.at=now+Math.random()*300;S.shifted++}}S.sched.sort((x,y)=>x.at-y.at);save()}
for(const e of S.sched){const a=S.actors[e.i];if(a.done[e.kind])continue;const w=process.env.FAST?0:e.at-Date.now()/1000;if(w>0)await sleep(w*1000);
 if(e.kind==='exit'&&!a.done.dep)await task(a,'dep');await task(a,e.kind);await sleep(200)}
const ev=[];
for(const a of S.actors){const f=pk(a.m2).toBase58(),k=pk(a.kp).toBase58(),r=pk(S.rels[a.ri].kp).toBase58(),rf=pk(S.rels[a.ri].mid).toBase58();
 ev.push({root:a.i%3,type:'deposit',ts:a.done.dep.ts,tx:a.done.dep.sig,signer:k,funder:f,recipient:null,fee_payer:k,amount_lamports:Number(D),relayer:null});
 ev.push({type:'exit',hidden:false,ts:a.done.exit.ts,tx:a.done.exit.sig,signer:r,funder:rf,recipient:pk(a.rc).toBase58(),fee_payer:r,amount_lamports:Number(G),relayer:r})}
ev.sort((x,y)=>x.ts-y.ts);fs.writeFileSync('giling-adv5-events.json',JSON.stringify(ev,null,1));
const W=S.actors.filter(a=>a.whale);fs.writeFileSync('giling-adv5-gt.json',JSON.stringify([{whale_deposit_txs:W.map(a=>a.done.dep.sig),whale_exit_txs:W.map(a=>a.done.exit.sig)}]));
console.log('DONE shifted',S.shifted);
