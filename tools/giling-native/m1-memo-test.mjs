import * as L from './giling2-lib.mjs';import {recvKeygen,sealMemo,openMemo} from './giling2-memo.mjs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram} from '@solana/web3.js';import fs from 'fs';
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const A=L.keygen(),B=L.keygen(),RB=recvKeygen(),other=recvKeygen();
let {tree}=await L.syncTree(conn);const F=L.FEE,D=40000000n;const dum=Keypair.generate().publicKey,rh=L.rhash(dum);
async function send(a,memo){const tx=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:600000}),L.ix({...a,memo}));tx.feePayer=kp.publicKey;tx.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;tx.sign(kp);const sig=await conn.sendRawTransaction(tx.serialize());await conn.confirmTransaction(sig,'confirmed');return sig}
const nA=L.note(D-F,A.pk),z=L.note(0,A.pk);const idx=tree.leaves.length;let p=L.prove({tree,ins:[],outs:[nA,z],pubIn:D,pubOut:0n,rh});
await send({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:D,pubOut:0n,rh,proof:p.proof,recipient:dum,relayer:kp.publicKey},Buffer.alloc(L.MEMO_LEN));({tree}=await L.syncTree(conn));
const pay=15000000n,toB=L.note(pay,B.pk),chg=L.note(D-F-pay-F,A.pk);const memo=sealMemo(RB.pub,pay,toB.blind,0);
p=L.prove({tree,ins:[{note:nA,sk:A.sk,idx}],outs:[toB,chg],pubIn:0n,pubOut:0n,rh});const sig=await send({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:0n,pubOut:0n,rh,proof:p.proof,recipient:dum,relayer:kp.publicKey},memo);
// B scans: read the tx instruction data, decode memo, try decrypt
const t=await conn.getTransaction(sig,{maxSupportedTransactionVersion:0});const k=t.transaction.message.staticAccountKeys;const ixn=t.transaction.message.compiledInstructions.find(i=>k[i.programIdIndex].equals(L.PID));
const d=Buffer.from(ixn.data);const plen=d.readUInt32LE(8+32*5+16+32);const off=8+32*5+16+32+4+plen;const ml=d.readUInt32LE(off);const mem=d.subarray(off+4,off+4+ml);
const got=openMemo(RB.priv,mem),no=openMemo(other.priv,mem);
console.log('recipient decrypts:',!!got,'amt ok',got&&got.amt===pay,'blind ok',got&&got.blind===toB.blind,'| other key decrypts:',!!no);
const rebuilt=L.commit({amt:got.amt,pk:B.pk,blind:got.blind});console.log('commitment rebuilt equals on-chain output:',rebuilt===L.commit(toB));
