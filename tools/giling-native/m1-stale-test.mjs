// M1 e2e on devnet (program 6dkhSc98..., owner-keyed notes). Sender A deposits, pays B inside the pool (no exit), B withdraws to a fresh address.
import * as L from './giling2-lib.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram} from '@solana/web3.js';
import fs from 'fs';
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const memo=Buffer.alloc(L.MEMO_LEN);const out={};
async function send(name,a){const tx=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:600000}),L.ix({...a,memo}));
 tx.feePayer=kp.publicKey;tx.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;tx.sign(kp);
 const sig=await conn.sendRawTransaction(tx.serialize());await conn.confirmTransaction(sig,'confirmed');
 const t=await conn.getTransaction(sig,{maxSupportedTransactionVersion:0});if(t.meta.err)throw new Error(name+' err '+JSON.stringify(t.meta.err));
 console.log(name,'OK',sig.slice(0,12),'CU',t.meta.computeUnitsConsumed);out[name]={sig,cu:t.meta.computeUnitsConsumed};return sig}
let {tree}=await L.syncTree(conn);const F=L.FEE,D=50000000n;
const A=L.keygen(),B=L.keygen();const dum=Keypair.generate().publicKey;const rh=L.rhash(dum);
// 1 deposit to A
const nA=L.note(D-F,A.pk),z=L.note(0,A.pk);let idx=tree.leaves.length;
let p=L.prove({tree,ins:[],outs:[nA,z],pubIn:D,pubOut:0n,rh});await send('deposit',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:D,pubOut:0n,rh,proof:p.proof,recipient:dum,relayer:kp.publicKey});
({tree}=await L.syncTree(conn));if(tree.leaves[idx]!==L.commit(nA))throw new Error('idx mismatch');
const oldTree=tree;const oldRoot=oldTree.root?oldTree.root():null;
for(let k=0;k<5;k++){const X=L.keygen();const nX=L.note(D-F,X.pk),zz=L.note(0,X.pk);const cur=(await L.syncTree(conn)).tree;
 const q=L.prove({tree:cur,ins:[],outs:[nX,zz],pubIn:D,pubOut:0n,rh});await send('filler'+k,{root:q.root,nfs:q.nfs,ocs:q.ocs,pubIn:D,pubOut:0n,rh,proof:q.proof,recipient:dum,relayer:kp.publicKey});}
const C=Keypair.generate().publicKey,rhC=L.rhash(C),wd=D-F-F;
const sp=(tr)=>L.prove({tree:tr,ins:[{note:nA,sk:A.sk,idx}],outs:[L.note(0,A.pk),L.note(0,A.pk)],pubIn:0n,pubOut:wd,rh:rhC});
let p2=sp(oldTree);
try{await send('stale_root_spend',{root:p2.root,nfs:p2.nfs,ocs:p2.ocs,pubIn:0n,pubOut:wd,rh:rhC,proof:p2.proof,recipient:C,relayer:kp.publicKey});console.log('RESULT: stale root ACCEPTED (bad)')}catch(e){console.log('RESULT: stale root (5 roots old) rejected (good):',String(e.message).slice(0,100))}
const fresh=(await L.syncTree(conn)).tree;p2=sp(fresh);
try{await send('fresh_root_spend',{root:p2.root,nfs:p2.nfs,ocs:p2.ocs,pubIn:0n,pubOut:wd,rh:rhC,proof:p2.proof,recipient:C,relayer:kp.publicKey});console.log('control: fresh root accepted (good)')}catch(e){console.log('control FAILED',String(e.message).slice(0,100))}
