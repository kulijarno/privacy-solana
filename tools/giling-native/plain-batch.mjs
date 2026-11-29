import {Connection,Keypair,Transaction,SystemProgram} from '@solana/web3.js';import fs from 'fs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rf=async(u,o)=>{for(let a=0;a<40;a++){const r=await fetch(u,o);if(r.status!==429)return r;await sleep(Math.min(1000*(a+1),15000))}return fetch(u,o)};
const conn=new Connection('https://api.devnet.solana.com',{commitment:'confirmed',fetch:rf,disableRetryOnRateLimit:true});
const f=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
async function R(fn){for(let a=0;a<30;a++){try{return await fn()}catch(e){await sleep(Math.min(1500*(a+1),15000))}}throw new Error('R')}
async function sendTx(ixs,signer){const t=new Transaction().add(...ixs);t.feePayer=signer.publicKey;t.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;t.sign(signer);
 const sig=await R(()=>conn.sendRawTransaction(t.serialize()));for(let a=0;a<60;a++){const v=(await R(()=>conn.getSignatureStatuses([sig]))).value[0];if(v&&v.err)throw new Error('err');if(v&&v.confirmationStatus)return sig;await sleep(1200)}throw new Error('timeout')}
const senders=[...Array(20)].map(()=>Keypair.generate()),recips=[...Array(20)].map(()=>Keypair.generate());
fs.writeFileSync('plain-batch-keys.json',JSON.stringify({senders:senders.map(k=>Array.from(k.secretKey)),recips:recips.map(k=>Array.from(k.secretKey))}));
// fund: one tx from funder to 20 senders, 0.01 each
const fundSig=await sendTx(senders.map(s=>SystemProgram.transfer({fromPubkey:f.publicKey,toPubkey:s.publicKey,lamports:10000000})),f);console.log('funded',fundSig.slice(0,10));
const AMT=9000000;const out=[];
const one=async(i,tag)=>{const sig=await sendTx([SystemProgram.transfer({fromPubkey:senders[i].publicKey,toPubkey:recips[i].publicKey,lamports:AMT})],senders[i]);const t=await R(()=>conn.getTransaction(sig,{maxSupportedTransactionVersion:0}));out.push({i,tag,sig,slot:t.slot,ts:t.blockTime,from:senders[i].publicKey.toBase58(),to:recips[i].publicKey.toBase58(),amount:AMT});};
// arm S: senders 0..9 simultaneous; recips order shuffled vs senders irrelevant (pairs fixed)
await Promise.all([...Array(10).keys()].map(i=>one(i,'simultaneous')));console.log('simul done');
// arm T: senders 10..19 staggered random 0..180 s, shuffled order
const order=[...Array(10).keys()].map(i=>i+10).sort(()=>Math.random()-.5);
await Promise.all(order.map(async i=>{await sleep(Math.random()*180000);await one(i,'staggered')}));
fs.writeFileSync('plain-batch-result.json',JSON.stringify({fundSig,transfers:out},null,1));console.log('DONE');
