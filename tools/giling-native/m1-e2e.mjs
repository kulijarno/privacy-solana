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
// 2 A -> B inside the pool (sender never sees B's secret key)
const pay=20000000n,toB=L.note(pay,B.pk),chg=L.note(D-F-pay-F,A.pk);let idx2=tree.leaves.length;
p=L.prove({tree,ins:[{note:nA,sk:A.sk,idx}],outs:[toB,chg],pubIn:0n,pubOut:0n,rh});await send('transfer_A_to_B',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:0n,rh,proof:p.proof,recipient:dum,relayer:kp.publicKey});
({tree}=await L.syncTree(conn));if(tree.leaves[idx2]!==L.commit(toB))throw new Error('idx2 mismatch');
// 3 B withdraws to a fresh address
const C=Keypair.generate().publicKey,rhC=L.rhash(C);const wd=pay-F;
p=L.prove({tree,ins:[{note:toB,sk:B.sk,idx:idx2}],outs:[L.note(0,B.pk),L.note(0,B.pk)],pubIn:0n,pubOut:wd,rh:rhC});await send('withdraw_B',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:wd,rh:rhC,proof:p.proof,recipient:C,relayer:kp.publicKey});
const bal=await conn.getBalance(C);console.log('recipient',C.toBase58(),'lamports',bal,'expected',Number(wd));
// unlinkability check: nullifier A could compute for B's note (needs sk_B) vs the real one
const real=L.H(B.sk,toB.blind,idx2),senderGuess=L.H(A.sk,toB.blind,idx2);console.log('sender can compute real nullifier:',real===senderGuess);
// double spend must fail
try{p=L.prove({tree,ins:[{note:toB,sk:B.sk,idx:idx2}],outs:[L.note(0,B.pk),L.note(0,B.pk)],pubIn:0n,pubOut:wd,rh:rhC});await send('double_spend',{root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:wd,rh:rhC,proof:p.proof,recipient:C,relayer:kp.publicKey});console.log('FAIL: double spend accepted')}catch(e){console.log('double spend rejected (good)')}
out.recipient=C.toBase58();out.balance=bal;fs.writeFileSync('/downloads/giling/m1-e2e-result.json',JSON.stringify(out,null,1));
