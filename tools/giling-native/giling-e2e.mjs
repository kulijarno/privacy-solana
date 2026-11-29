import * as L from './giling-lib.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,sendAndConfirmTransaction,PublicKey} from '@solana/web3.js';
import fs from 'fs';
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const {tree,evs}=await L.syncTree(conn);console.log('synced leaves',tree.leaves.length);const base=tree.leaves.length;const memo=Buffer.alloc(L.MEMO_LEN);
const out={};
async function send(name,a){
 const tx=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:1000000}),L.ix({...a,memo}));
 tx.feePayer=kp.publicKey;tx.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;tx.sign(kp);
 const sz=tx.serialize().length;
 try{const sig=await conn.sendRawTransaction(tx.serialize());await conn.confirmTransaction(sig,'confirmed');
  const t=await conn.getTransaction(sig,{maxSupportedTransactionVersion:0});
  console.log(name,'OK sig',sig,'txbytes',sz,'CU',t.meta.computeUnitsConsumed,'err',JSON.stringify(t.meta.err));out[name]={sig,sz,cu:t.meta.computeUnitsConsumed,err:t.meta.err}}
 catch(e){console.log(name,'FAIL txbytes',sz,String(e.message).slice(0,300),(e.logs||[]).slice(-6).join(' | '));process.exit(1)}}
const DUM=()=>Keypair.generate().publicKey;let dum=DUM();let RH0=L.rhash(dum);const D=50000000n,F=L.FEE;
// 1 deposit
const A=L.note(D-F),Z=L.note(0);
let p=L.prove({tree,ins:[],outs:[A,Z],pubIn:D,pubOut:0n,rh:RH0});console.log('prove deposit ms',p.ms);
await send('deposit',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:D,pubOut:0n,rh:RH0,proof:p.proof,recipient:dum,relayer:kp.publicKey});
tree.add(L.commit(A));tree.add(L.commit(Z));
// 2 shielded transfer: A -> B (20M) + change C
const B=L.note(20000000),C=L.note(D-F-20000000n-F);
p=L.prove({tree,ins:[{note:A,idx:base}],outs:[B,C],pubIn:0n,pubOut:0n,rh:RH0});console.log('prove transfer ms',p.ms);
await send('transfer',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:0n,rh:RH0,proof:p.proof,recipient:dum,relayer:kp.publicKey});
tree.add(L.commit(B));tree.add(L.commit(C));
// 3 withdraw from B to fresh address
const rcp=Keypair.generate().publicKey;const rh=L.rhash(rcp);
const W=20000000n-F, Z2=L.note(0), Z3=L.note(0);
p=L.prove({tree,ins:[{note:B,idx:base+2}],outs:[Z2,Z3],pubIn:0n,pubOut:W,rh});console.log('prove withdraw ms',p.ms);
await send('withdraw',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:W,rh,proof:p.proof,recipient:rcp,relayer:kp.publicKey});
console.log('recipient balance',await conn.getBalance(rcp),'expected',W.toString());
fs.writeFileSync('giling-e2e-result.json',JSON.stringify(out,null,1));
