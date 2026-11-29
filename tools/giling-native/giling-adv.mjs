import * as L from './giling-lib.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,SystemProgram,PublicKey} from '@solana/web3.js';
import fs from 'fs';
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const funder0=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const N=30,F=L.FEE;const memo=Buffer.alloc(L.MEMO_LEN);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function tx(ixs,signers){const t=new Transaction().add(...ixs);t.feePayer=signers[0].publicKey;
 for(let a=0;a<4;a++){try{t.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;t.sign(...signers);const sig=await conn.sendRawTransaction(t.serialize());await conn.confirmTransaction(sig,'confirmed');return sig}catch(e){if(a==3)throw e;await sleep(1500)}}}
const {tree}=await L.syncTree(conn);let base=tree.leaves.length;
// 6 intermediate funders (separate funding sources), each funded from funder0
const mids=JSON.parse(fs.readFileSync('giling-adv-mids.json')).map(k=>Keypair.fromSecretKey(Uint8Array.from(k)));
const actors=[];const events=[];
for(let i=0;i<N;i++){const kp=Keypair.generate(),rel1=Keypair.generate(),rel2=Keypair.generate();const mid=mids[i%6];
 const dep=i==0?30000000n:BigInt(10000000+Math.floor(Math.random()*2)*1000000);
 actors.push({i,kp,rel1,rel2,mid,dep,whale:i==0});}
const need=mids.map(m=>actors.filter(a=>a.mid===m).reduce((s,a)=>s+Number(a.dep)+9000000,0)+950000);
const bal=await Promise.all(mids.map(m=>conn.getBalance(m.publicKey)));
const top=need.map((n,k)=>Math.max(0,n-bal[k]));console.log('bal',bal.join(','),'top',top.join(','));
if(top.some(x=>x>0))await tx(mids.map((m,k)=>SystemProgram.transfer({fromPubkey:funder0.publicKey,toPubkey:m.publicKey,lamports:top[k]})),[funder0]);
console.log('mids funded',need.join(','));
for(const m of mids){const mine=actors.filter(a=>a.mid===m);const ixs=[];for(const a of mine){ixs.push(SystemProgram.transfer({fromPubkey:m.publicKey,toPubkey:a.kp.publicKey,lamports:Number(a.dep)+3000000}),SystemProgram.transfer({fromPubkey:m.publicKey,toPubkey:a.rel1.publicKey,lamports:3000000}),SystemProgram.transfer({fromPubkey:m.publicKey,toPubkey:a.rel2.publicKey,lamports:3000000}));}
 for(let k=0;k<ixs.length;k+=9)await tx(ixs.slice(k,k+9),[m]);}
console.log('actors funded');
const cu=ComputeBudgetProgram.setComputeUnitLimit({units:600000});
async function ts(sig){const t=await conn.getTransaction(sig,{maxSupportedTransactionVersion:0});return t.blockTime}
// phase 1 deposits
for(const a of actors){const dummy=Keypair.generate().publicKey;const rh=L.rhash(dummy);
 a.n0=L.note(a.dep-F);const Z=L.note(0);
 const p=L.prove({tree,ins:[],outs:[a.n0,Z],pubIn:a.dep,pubOut:0n,rh});
 a.depSig=await tx([cu,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:a.dep,pubOut:0n,rh,proof:p.proof,memo,recipient:dummy,relayer:a.kp.publicKey})],[a.kp]);
 a.idx0=tree.leaves.length;tree.add(L.commit(a.n0));tree.add(L.commit(Z));
 events.push({type:'deposit',ts:await ts(a.depSig),tx:a.depSig,signer:a.kp.publicKey.toBase58(),funder:a.mid.publicKey.toBase58(),recipient:null,fee_payer:a.kp.publicKey.toBase58(),amount_lamports:Number(a.dep),relayer:null});
 console.log('dep',a.i,a.depSig.slice(0,12));}
fs.writeFileSync('giling-adv-state.json',JSON.stringify(actors.map(a=>({i:a.i,dep:a.dep.toString(),n0:[a.n0.amt,a.n0.secret,a.n0.nul].map(String),idx0:a.idx0,depSig:a.depSig,kp:Array.from(a.kp.secretKey),rel1:Array.from(a.rel1.secretKey),rel2:Array.from(a.rel2.secretKey),mid:a.mid.publicKey.toBase58()}))));
// phase 2 shielded sends (shuffled)
const order=[...actors].sort(()=>Math.random()-.5);
for(const a of order){const dummy=Keypair.generate().publicKey;const rh=L.rhash(dummy);
 const keep=a.n0.amt-F;a.n1=L.note(keep);const o2=L.note(0);
 const p=L.prove({tree,ins:[{note:a.n0,idx:a.idx0}],outs:[a.n1,o2],pubIn:0n,pubOut:0n,rh});
 a.sendSig=await tx([cu,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:0n,rh,proof:p.proof,memo,recipient:dummy,relayer:a.rel1.publicKey})],[a.rel1]);
 a.idx1=tree.leaves.length;tree.add(L.commit(a.n1));tree.add(L.commit(o2));
 events.push({type:'send',hidden:true,ts:await ts(a.sendSig),tx:a.sendSig,signer:a.rel1.publicKey.toBase58(),funder:a.mid.publicKey.toBase58(),recipient:null,fee_payer:a.rel1.publicKey.toBase58(),amount_lamports:null,relayer:a.rel1.publicKey.toBase58()});
 console.log('send',a.i);}
// phase 3 exits (shuffled)
for(const a of [...actors].sort(()=>Math.random()-.5)){const rcp=Keypair.generate().publicKey;const rh=L.rhash(rcp);
 const out=a.n1.amt-F;const z1=L.note(0),z2=L.note(0);
 const p=L.prove({tree,ins:[{note:a.n1,idx:a.idx1}],outs:[z1,z2],pubIn:0n,pubOut:out,rh});
 a.exitSig=await tx([cu,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:out,rh,proof:p.proof,memo,recipient:rcp,relayer:a.rel2.publicKey})],[a.rel2]);
 tree.add(L.commit(z1));tree.add(L.commit(z2));a.out=out;a.rcp=rcp.toBase58();
 events.push({type:'exit',hidden:false,ts:await ts(a.exitSig),tx:a.exitSig,signer:a.rel2.publicKey.toBase58(),funder:a.mid.publicKey.toBase58(),recipient:rcp.toBase58(),fee_payer:a.rel2.publicKey.toBase58(),amount_lamports:Number(out),relayer:a.rel2.publicKey.toBase58()});
 console.log('exit',a.i);}
events.sort((x,y)=>x.ts-y.ts);
fs.writeFileSync('giling-adv-events.json',JSON.stringify(events,null,1));
const w=actors[0];fs.writeFileSync('giling-adv-gt.json',JSON.stringify([{whale_deposit_txs:[w.depSig],whale_exit_txs:[w.exitSig]}]));
fs.writeFileSync('giling-adv-actors.json',JSON.stringify(actors.map(a=>({i:a.i,dep:a.dep.toString(),out:a.out.toString(),dsig:a.depSig,ssig:a.sendSig,esig:a.exitSig,rcp:a.rcp,mid:a.mid.publicKey.toBase58()}))));
console.log('DONE');
