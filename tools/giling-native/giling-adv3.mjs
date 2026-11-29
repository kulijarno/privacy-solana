import * as L from './giling-lib.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,SystemProgram,PublicKey} from '@solana/web3.js';
import fs from 'fs';
const SF='giling-adv3-state.json';const N=30,F=L.FEE,G=10000000n;const memo=Buffer.alloc(L.MEMO_LEN);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rf=async(u,o)=>{for(let a=0;a<40;a++){const r=await fetch(u,o);if(r.status!==429)return r;await sleep(Math.min(1000*(a+1),15000))}return fetch(u,o)};
const conn=new Connection('https://api.devnet.solana.com',{commitment:'confirmed',fetch:rf,disableRetryOnRateLimit:true});
const funder0=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const KP=k=>Keypair.fromSecretKey(Uint8Array.from(k));

const pk=k=>KP(k).publicKey;
let S;try{S=JSON.parse(fs.readFileSync(SF))}catch(e){S=null}
const mids0=JSON.parse(fs.readFileSync('giling-adv-mids.json'));
if(!S){S={mids:mids0,actors:[],t0:null,exitSched:null};const mk=()=>Array.from(Keypair.generate().secretKey);
 for(let i=0;i<N;i++){const k=i==0?5:1;S.actors.push({i,k,dep:String(BigInt(k)*(G+2n*F)),kp:mk(),rels:[...Array(k+1)].map(mk),mid:i%6,stage:'new',notes:{},done:{}})}}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S));save();
async function R(fn){for(let a=0;a<40;a++){try{return await fn()}catch(e){await sleep(Math.min(1500*(a+1),15000))}}throw new Error('R fail')}
async function send(ixs,signers){const t=new Transaction().add(...ixs);t.feePayer=signers[0].publicKey;
 t.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;t.sign(...signers);
 const sig=await R(()=>conn.sendRawTransaction(t.serialize()));
 for(let a=0;a<60;a++){const st=await R(()=>conn.getSignatureStatuses([sig]));const v=st.value[0];if(v&&v.err)throw new Error('tx err '+JSON.stringify(v.err));if(v&&(v.confirmationStatus==='confirmed'||v.confirmationStatus==='finalized'))return sig;await sleep(1200)}
 throw new Error('confirm timeout '+sig)}
const cu=ComputeBudgetProgram.setComputeUnitLimit({units:600000});

const mids=S.mids.map(KP);
for(let m=0;m<6;m++){const mine=S.actors.filter(a=>a.mid===m);const pend=[];for(const a of mine){if(!a.funded){const b=await R(()=>conn.getBalance(pk(a.kp)));if(b>0)a.funded=true;else pend.push(a)}}
 if(!pend.length)continue;const cost=a=>Number(a.dep)+3000000+3000000*a.rels.length;const need2=pend.reduce((s,a)=>s+cost(a),0)+950000;const bal=await R(()=>conn.getBalance(mids[m].publicKey));
 if(bal<need2)await send([SystemProgram.transfer({fromPubkey:funder0.publicKey,toPubkey:mids[m].publicKey,lamports:need2-bal})],[funder0]);
 for(const a of pend){const ixs=[SystemProgram.transfer({fromPubkey:mids[m].publicKey,toPubkey:pk(a.kp),lamports:Number(a.dep)+3000000}),...a.rels.map(r=>SystemProgram.transfer({fromPubkey:mids[m].publicKey,toPubkey:pk(r),lamports:3000000}))];await send(ixs,[mids[m]]);a.funded=true;save();await sleep(300)}}
console.log('funded');
const nt=n=>({amt:BigInt(n[0]),secret:BigInt(n[1]),nul:BigInt(n[2])});const ns=n=>[String(n.amt),String(n.secret),String(n.nul)];
let {tree,evs}=await L.syncTree(conn);console.log('synced',tree.leaves.length);
const bySig=new Map(evs.map(e=>[e.idx,e.sig]));
// task runner
async function task(a,name,kind,fn){ // fn returns {ins,outs,pubIn,pubOut,rel,rc,after}
 if(a.done[name])return;
 const pend=a.pend&&a.pend[name];
 if(pend&&tree.leaves[pend.idx]!==undefined&&tree.leaves[pend.idx]===BigInt(pend.oc0)){a.done[name]={sig:bySig.get(pend.idx),ts:Date.now()/1000,kind,...pend.meta};pend.applied=true;a.notes=pend.notes;save();return}
 const t=fn();const rc=Keypair.generate().publicKey;const rh=L.rhash(rc);const idx=tree.leaves.length;
 a.pend=a.pend||{};a.pend[name]={idx,oc0:String(L.commit(t.outs[0])),notes:t.notes,meta:t.meta||{}};save();
 const p=L.prove({tree,ins:t.ins.map(x=>({note:x.note,idx:x.idx})),outs:t.outs,pubIn:t.pubIn||0n,pubOut:t.pubOut||0n,rh});
 const sig=await send([cu,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:t.pubIn||0n,pubOut:t.pubOut||0n,rh,proof:p.proof,memo,recipient:rc,relayer:t.rel.publicKey})],[t.rel]);
 tree.add(L.commit(t.outs[0]));tree.add(L.commit(t.outs[1]));
 a.notes=t.notes;a.done[name]={sig,ts:Date.now()/1000,kind,...(t.meta||{}),rcp:t.pubOut?rc.toBase58():undefined};save();console.log(kind,a.i,name,sig.slice(0,10));await sleep(300)}
async function phaseA(a){
 // deposit
 await task(a,'dep','deposit',()=>{const D=BigInt(a.dep);const c=L.note(D-F),Z=L.note(0);const idx=tree.leaves.length;
  return{ins:[],outs:[c,Z],pubIn:D,rel:KP(a.kp),notes:{cur:{n:ns(c),idx}}}});
 for(let j=1;j<a.k;j++)await task(a,'split'+j,'send',()=>{const cur=nt(a.notes.cur.n);const gr=L.note(G+F),rem=L.note(cur.amt-G-F-F),idx=tree.leaves.length;
  const notes=JSON.parse(JSON.stringify(a.notes));notes['g'+j]={n:ns(gr),idx};notes.cur={n:ns(rem),idx:idx+1};
  return{ins:[{note:cur,idx:a.notes.cur.idx}],outs:[gr,rem],rel:KP(a.rels[0]),notes}});
}
for(const a of S.actors)await phaseA(a);
if(!S.exitSched){const t0=Date.now()/1000;S.t0=t0;S.exitSched=[];for(const a of S.actors)for(let j=1;j<=a.k;j++)S.exitSched.push({i:a.i,j,at:t0+300+Math.random()*1200});S.exitSched.sort((x,y)=>x.at-y.at);save()}
console.log('phase A done; exits scheduled over',Math.round(S.exitSched[S.exitSched.length-1].at-S.t0),'s');
for(const e of S.exitSched){const a=S.actors[e.i];const name='exit'+e.j;if(a.done[name])continue;const w=e.at-Date.now()/1000;if(w>0)await sleep(w*1000);
 await task(a,name,'exit',()=>{const key=e.j<a.k?'g'+e.j:'cur';const nn=nt(a.notes[key].n);const notes=JSON.parse(JSON.stringify(a.notes));
  return{ins:[{note:nn,idx:a.notes[key].idx}],outs:[L.note(0),L.note(0)],pubOut:G,rel:KP(a.rels[e.j]),notes,meta:{}}})}
const ev=[];const fm=m=>pk(S.mids[m]).toBase58();
for(const a of S.actors){const f=fm(a.mid);const k=pk(a.kp).toBase58();
 ev.push({type:'deposit',ts:a.done.dep.ts,tx:a.done.dep.sig,signer:k,funder:f,recipient:null,fee_payer:k,amount_lamports:Number(a.dep),relayer:null});
 for(let j=1;j<a.k;j++){const d=a.done['split'+j];const r=pk(a.rels[0]).toBase58();ev.push({type:'send',hidden:true,ts:d.ts,tx:d.sig,signer:r,funder:f,recipient:null,fee_payer:r,amount_lamports:null,relayer:r})}
 for(let j=1;j<=a.k;j++){const d=a.done['exit'+j];const r=pk(a.rels[j]).toBase58();ev.push({type:'exit',hidden:false,ts:d.ts,tx:d.sig,signer:r,funder:f,recipient:d.rcp,fee_payer:r,amount_lamports:Number(G),relayer:r})}}
ev.sort((x,y)=>x.ts-y.ts);fs.writeFileSync('giling-adv3-events.json',JSON.stringify(ev,null,1));
const w=S.actors[0];fs.writeFileSync('giling-adv3-gt.json',JSON.stringify([{whale_deposit_txs:[w.done.dep.sig],whale_exit_txs:[1,2,3,4,5].map(j=>w.done['exit'+j].sig)}]));
console.log('DONE');
