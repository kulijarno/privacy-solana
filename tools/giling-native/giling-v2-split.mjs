import * as L from './giling-lib.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,SystemProgram} from '@solana/web3.js';
import fs from 'fs';
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const sl=ms=>new Promise(r=>setTimeout(r,ms));const F=L.FEE;
const {tree}=await L.syncTree(conn);const base=tree.leaves.length;const memo=Buffer.alloc(L.MEMO_LEN);
async function send(name,a,payer){
 for(let t=0;t<6;t++){try{
 const tx=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:1000000}),L.ix({...a,memo,relayer:payer.publicKey}));
 tx.feePayer=payer.publicKey;tx.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;tx.sign(payer);
 const sz=tx.serialize().length;const t0=Date.now();const sig=await conn.sendRawTransaction(tx.serialize());await conn.confirmTransaction(sig,'confirmed');
 let tr;for(let k=0;k<20&&!tr;k++){tr=await conn.getTransaction(sig,{maxSupportedTransactionVersion:0});if(!tr)await sl(1500)}
 return {name,sig,sz,cu:tr.meta.computeUnitsConsumed,err:tr.meta.err,confirm_ms:Date.now()-t0}}catch(e){console.log(name,'retry',String(e.message).slice(0,120));await sl(3000)}}
 throw new Error('send failed '+name)}
const grains=[20000000n,20000000n,10000000n,10000000n,10000000n,5000000n,5000000n];
const a0=grains.reduce((x,y)=>x+y,0n)+F*BigInt(grains.length-1), D=a0+F;
const dum=Keypair.generate().publicKey,rh0=L.rhash(dum);const out={steps:[],grains:grains.map(String)};
let A=L.note(a0),Z=L.note(0);
let p=L.prove({tree,ins:[],outs:[A,Z],pubIn:D,pubOut:0n,rh:rh0});let m=await send('deposit',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:D,pubOut:0n,rh:rh0,proof:p.proof,recipient:dum},kp);m.prove_ms=p.ms;out.steps.push(m);console.log(m.name,m.sig,'cu',m.cu,'prove',p.ms);
let idx=tree.add(L.commit(A));tree.add(L.commit(Z));
let cur={note:A,idx};const gnotes=[];let amt=a0;
for(let i=0;i<grains.length-1;i++){
 const g=L.note(grains[i]);amt=amt-grains[i]-F;const ch=L.note(amt);
 p=L.prove({tree,ins:[cur],outs:[g,ch],pubIn:0n,pubOut:0n,rh:rh0});
 m=await send('split'+i,{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:0n,rh:rh0,proof:p.proof,recipient:dum},kp);m.prove_ms=p.ms;out.steps.push(m);console.log(m.name,m.sig,'cu',m.cu,'sz',m.sz,'prove',p.ms);
 const gi=tree.add(L.commit(g));const ci=tree.add(L.commit(ch));gnotes.push({note:g,idx:gi});cur={note:ch,idx:ci};}
if(cur.note.amt!==grains[grains.length-1])throw new Error('final change mismatch');
gnotes.push(cur);
// withdraw each grain: distinct relayer + distinct fresh recipient
out.withdraws=[];
for(let i=0;i<gnotes.length;i++){
 const rel=Keypair.generate(),rcp=Keypair.generate().publicKey,rhh=L.rhash(rcp);
 const ft=new Transaction().add(SystemProgram.transfer({fromPubkey:kp.publicKey,toPubkey:rel.publicKey,lamports:5000000}));ft.feePayer=kp.publicKey;ft.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;ft.sign(kp);
 const fs_=await conn.sendRawTransaction(ft.serialize());await conn.confirmTransaction(fs_,'confirmed');
 const z0=L.note(0),z1=L.note(0);const W=grains[i]-F;p=L.prove({tree,ins:[gnotes[i]],outs:[z0,z1],pubIn:0n,pubOut:W,rh:rhh});
 m=await send('exit'+i,{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:W,rh:rhh,proof:p.proof,recipient:rcp},rel);m.prove_ms=p.ms;
 tree.add(L.commit(z0));tree.add(L.commit(z1));
 let bal;for(let k=0;k<10;k++){bal=await conn.getBalance(rcp,'confirmed');if(bal)break;await sl(1000)}
 out.withdraws.push({i,grain:String(grains[i]),net_expected:String(W),recipient_balance:bal,cu:m.cu,sig:m.sig,prove_ms:p.ms});console.log('exit',i,'bal',bal,'expected',String(W),'cu',m.cu);
}
fs.writeFileSync('/downloads/giling/v2-split-result.json',JSON.stringify(out,null,1));
