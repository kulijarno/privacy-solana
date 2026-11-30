import {Keypair,Transaction} from '@solana/web3.js';import fs from 'fs';
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));
const H={'content-type':'application/json',cookie:'demo=REDACTED-DEMO-CODE'};const B='http://127.0.0.1:3777';
const j=async(p,b)=>(await fetch(B+p,b?{method:'POST',headers:H,body:JSON.stringify(b)}:{headers:H})).json();
const w=kp.publicKey.toBase58();
const q=await j('/api/quote?sol=0.03&wait=0.25&wallet='+w);console.log('quote',q.status,q.P);
const p=await j('/api/pay',{sid:'walletsim01',recipient:'',sol:0.03,wait:0.25,confirm_p:q.P,wallet:w});console.log('pay',JSON.stringify(p).slice(0,200));
const st=await j('/api/state?sid=walletsim01');console.log('await_sig',st.pay.await_sig);
const d=await j('/api/deposit-tx',{sid:'walletsim01'});if(!d.tx){console.log('deposit-tx',d);process.exit(1)}
const tx=Transaction.from(Buffer.from(d.tx,'base64'));tx.partialSign(kp);
const r=await j('/api/deposit-submit',{sid:'walletsim01',tx:tx.serialize().toString('base64')});console.log('submit',JSON.stringify(r).slice(0,200));
const st2=await j('/api/state?sid=walletsim01');console.log(st2.pay.status,st2.pay.await_sig,st2.pay.next_in_s);
