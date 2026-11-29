import fs from 'fs'; import puppeteer from 'puppeteer-core';
import {Connection,Keypair,SystemProgram,Transaction,sendAndConfirmTransaction} from '@solana/web3.js';
const conn=new Connection('https://api.devnet.solana.com','confirmed');
const funder=Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync('/downloads/privacy-solana-work/devnet-wallet.json'))));
let dep; if(fs.existsSync("/tmp/dep-key.json")) dep=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync("/tmp/dep-key.json")))); else { dep=Keypair.generate(); fs.writeFileSync("/tmp/dep-key.json",JSON.stringify(Array.from(dep.secretKey)),{mode:0o600}); }
let fsig="reuse"; if((await conn.getBalance(dep.publicKey))<10_950_000){fsig=await sendAndConfirmTransaction(conn,new Transaction().add(SystemProgram.transfer({fromPubkey:funder.publicKey,toPubkey:dep.publicKey,lamports:11_000_000})),[funder]);}
console.log('funded depositor',dep.publicKey.toBase58(),fsig);
const BASE='https://commissioner-calibration-exam-bids.trycloudflare.com/vendor/client/index.html?code=REDACTED-DEMO-CODE';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const p=await b.newPage(); const reqs=[]; p.on('request',r=>{const u=new URL(r.url()); reqs.push(u.host+u.pathname)}); p.on('pageerror',e=>console.log('pageerr',e.message.slice(0,300)));
await p.goto(BASE,{waitUntil:'load'}); const t=Date.now();
const res=await p.evaluate((s,pw)=>window.e2e(s,pw),Array.from(dep.secretKey),'test-passphrase');
console.log(JSON.stringify(res)); console.log('total_s',Math.round((Date.now()-t)/1000));
const hosts=[...new Set(reqs.map(x=>x.split('/')[0]))]; console.log('hosts contacted',JSON.stringify(hosts));
const posted=reqs.filter(x=>/api\//.test(x)); console.log('api calls',JSON.stringify([...new Set(posted)]));
fs.writeFileSync('/downloads/client-e2e-result.json',JSON.stringify({res,hosts,posted,funded:fsig}));
await b.close();
