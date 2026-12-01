// devnet only: one real deposit from a fresh wallet, to watch the live feed react to a chain event
import * as L from './giling2-lib.mjs';import fs from 'fs';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,SystemProgram} from '@solana/web3.js';
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const root3=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));
const K=Keypair.generate();const t0=Date.now();
const send=async(ixs,signers)=>{const t=new Transaction().add(...ixs);t.feePayer=signers[0].publicKey;t.recentBlockhash=(await conn.getLatestBlockhash()).blockhash;t.sign(...signers);const s=await conn.sendRawTransaction(t.serialize());await conn.confirmTransaction(s,'confirmed');return s};
await send([SystemProgram.transfer({fromPubkey:root3.publicKey,toPubkey:K.publicKey,lamports:20000000})],[root3]);
const lv=await (await fetch('http://localhost:3778/api/leaves',{headers:{cookie:'demo=REDACTED-DEMO-CODE'}})).json();
const tree=new L.Tree();tree.leaves=lv.leaves.map(x=>BigInt(x));
const dummy=Keypair.generate().publicKey;const rh=L.rhash(dummy);
const kp=L.keygen();const n0=L.note(7000000n,kp.pk),Z=L.note(0,0);
const p=L.prove({tree,ins:[],outs:[n0,Z],pubIn:10000000n,pubOut:0n,rh});
console.log('proved',p.ms,'ms; sending at',new Date().toISOString());
const sig=await send([ComputeBudgetProgram.setComputeUnitLimit({units:600000}),L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:10000000n,pubOut:0n,rh,proof:p.proof,memo:Buffer.alloc(L.MEMO_LEN),recipient:dummy,relayer:K.publicKey})],[K]);
console.log('DEPOSIT_CONFIRMED',sig,new Date().toISOString());
