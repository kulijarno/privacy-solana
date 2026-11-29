import * as L from './giling-lib.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,SystemProgram,PublicKey} from '@solana/web3.js';
import fs from 'fs';
const SF='giling-adv2-state.json';const N=30,F=L.FEE;const memo=Buffer.alloc(L.MEMO_LEN);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rf=async(u,o)=>{for(let a=0;a<40;a++){const r=await fetch(u,o);if(r.status!==429)return r;await sleep(Math.min(1000*(a+1),15000))}return fetch(u,o)};
const conn=new Connection('https://api.devnet.solana.com',{commitment:'confirmed',fetch:rf,disableRetryOnRateLimit:true});
const funder0=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const KP=k=>Keypair.fromSecretKey(Uint8Array.from(k));
let S;try{S=JSON.parse(fs.readFileSync(SF))}catch(e){S=null}
const mids0=JSON.parse(fs.readFileSync('giling-adv-mids.json'));
if(!S){S={mids:mids0,actors:[],events:[],sendOrder:null,exitOrder:null};
 const mk=()=>Array.from(Keypair.generate().secretKey);
 for(let i=0;i<N;i++)S.actors.push({i,kp:mk(),rel1:mk(),rel2:mk(),mid:i%6,dep:String(i==0?30000000:10000000+Math.floor(Math.random()*2)*1000000),stage:'new'});}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S));save();
const pk=k=>KP(k).publicKey;
async function R(fn){for(let a=0;a<40;a++){try{return await fn()}catch(e){await sleep(Math.min(1500*(a+1),15000))}}throw new Error('R fail')}
async function send(ixs,signers){const t=new Transaction().add(...ixs);t.feePayer=signers[0].publicKey;
 t.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;t.sign(...signers);
 const sig=await R(()=>conn.sendRawTransaction(t.serialize()));
 for(let a=0;a<60;a++){const st=await R(()=>conn.getSignatureStatuses([sig]));const v=st.value[0];if(v&&v.err)throw new Error('tx err '+JSON.stringify(v.err));if(v&&(v.confirmationStatus==='confirmed'||v.confirmationStatus==='finalized'))return sig;await sleep(1200)}
 throw new Error('confirm timeout '+sig)}
const cu=ComputeBudgetProgram.setComputeUnitLimit({units:600000});
// funding
const mids=S.mids.map(KP);
for(let m=0;m<6;m++){const mine=S.actors.filter(a=>a.mid===m);const need=mine.reduce((s,a)=>s+Number(a.dep)+9000000,0)+950000;
 const bal=await R(()=>conn.getBalance(mids[m].publicKey));const pend=[];for(const a of mine){if(!a.funded){const b=await R(()=>conn.getBalance(pk(a.kp)));if(b>0)a.funded=true;else pend.push(a)}}
 if(!pend.length)continue;const need2=pend.reduce((s,a)=>s+Number(a.dep)+9000000,0)+950000;
 if(bal<need2){await send([SystemProgram.transfer({fromPubkey:funder0.publicKey,toPubkey:mids[m].publicKey,lamports:need2-bal})],[funder0])}
 for(let k=0;k<pend.length;k+=3){const grp=pend.slice(k,k+3);const ixs=[];for(const a of grp)ixs.push(SystemProgram.transfer({fromPubkey:mids[m].publicKey,toPubkey:pk(a.kp),lamports:Number(a.dep)+3000000}),SystemProgram.transfer({fromPubkey:mids[m].publicKey,toPubkey:pk(a.rel1),lamports:3000000}),SystemProgram.transfer({fromPubkey:mids[m].publicKey,toPubkey:pk(a.rel2),lamports:3000000}));
  await send(ixs,[mids[m]]);for(const a of grp)a.funded=true;save();await sleep(300)}}
console.log('funded');
const nt=n=>({amt:BigInt(n[0]),secret:BigInt(n[1]),nul:BigInt(n[2])});const ns=n=>[String(n.amt),String(n.secret),String(n.nul)];
let {tree,evs}=await L.syncTree(conn);console.log('synced',tree.leaves.length);
const bySig=new Map(evs.map(e=>[e.idx,e.sig]));
async function step(a,kind){ // kind: dep|send|exit
 const fields={dep:{pend:'pdep',sig:'depSig',next:'dep'},send:{pend:'psend',sig:'sendSig',next:'sent'},exit:{pend:'pexit',sig:'exitSig',next:'done'}}[kind];
 const doneStage={dep:'dep',send:'sent',exit:'done'}[kind];if(a.stage===doneStage)return;
 // resolve pending if already on chain
 if(a[fields.pend]){const p=a[fields.pend];if(tree.leaves.length>p.idx&&tree.leaves[p.idx]!==undefined&&tree.leaves[p.idx]===BigInt(p.oc0)){a[fields.sig]=bySig.get(p.idx);a.stage=doneStage;a[kind+'ts']=Date.now()/1000;delete a[fields.pend];save();return}}
 const rc=kind==='exit'?Keypair.generate().publicKey:Keypair.generate().publicKey;const rh=L.rhash(rc);
 let ins=[],outs,pubIn=0n,pubOut=0n,rel,keeper;
 if(kind==='dep'){const n0=L.note(BigInt(a.dep)-F),Z=L.note(0);outs=[n0,Z];pubIn=BigInt(a.dep);rel=KP(a.kp);a.n0=ns(n0)}
 if(kind==='send'){const n0=nt(a.n0);const n1=L.note(n0.amt-F),Z=L.note(0);outs=[n1,Z];ins=[{note:n0,idx:a.idx0}];rel=KP(a.rel1);a.n1=ns(n1)}
 if(kind==='exit'){const n1=nt(a.n1);pubOut=n1.amt-F;outs=[L.note(0),L.note(0)];ins=[{note:n1,idx:a.idx1}];rel=KP(a.rel2);a.out=String(pubOut);a.rcp=rc.toBase58()}
 const idx=tree.leaves.length;if(kind==='dep')a.idx0=idx;if(kind==='send')a.idx1=idx;
 a[fields.pend]={idx,oc0:String(L.commit(outs[0]))};save();
 const p=L.prove({tree,ins,outs,pubIn,pubOut,rh});
 const sig=await send([cu,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn,pubOut,rh,proof:p.proof,memo,recipient:rc,relayer:rel.publicKey})],[rel]);
 tree.add(L.commit(outs[0]));tree.add(L.commit(outs[1]));a[fields.sig]=sig;a.stage=doneStage;a[kind+'ts']=Date.now()/1000;delete a[fields.pend];save();console.log(kind,a.i,sig.slice(0,10));await sleep(300)}
for(const a of S.actors)await step(a,'dep');
if(!S.sendOrder){S.sendOrder=S.actors.map(a=>a.i).sort(()=>Math.random()-.5);S.exitOrder=S.actors.map(a=>a.i).sort(()=>Math.random()-.5);save()}
for(const i of S.sendOrder)await step(S.actors[i],'send');
for(const i of S.exitOrder)await step(S.actors[i],'exit');
const ev=[];const mp=m=>pk(S.mids[m]).toBase58();
for(const a of S.actors){const k=pk(a.kp).toBase58(),r1=pk(a.rel1).toBase58(),r2=pk(a.rel2).toBase58(),f=mp(a.mid);
 ev.push({type:'deposit',ts:a.depts,tx:a.depSig,signer:k,funder:f,recipient:null,fee_payer:k,amount_lamports:Number(a.dep),relayer:null});
 ev.push({type:'send',hidden:true,ts:a.sendts,tx:a.sendSig,signer:r1,funder:f,recipient:null,fee_payer:r1,amount_lamports:null,relayer:r1});
 ev.push({type:'exit',hidden:false,ts:a.exitts,tx:a.exitSig,signer:r2,funder:f,recipient:a.rcp,fee_payer:r2,amount_lamports:Number(a.out),relayer:r2})}
ev.sort((x,y)=>x.ts-y.ts);fs.writeFileSync('giling-adv-events.json',JSON.stringify(ev,null,1));
const w=S.actors[0];fs.writeFileSync('giling-adv-gt.json',JSON.stringify([{whale_deposit_txs:[w.depSig],whale_exit_txs:[w.exitSig]}]));
console.log('DONE');
