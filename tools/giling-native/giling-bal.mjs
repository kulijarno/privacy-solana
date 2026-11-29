import {Connection,Keypair} from '@solana/web3.js';import fs from 'fs';
const c=new Connection('https://api.devnet.solana.com','confirmed');
const m=JSON.parse(fs.readFileSync('giling-adv-mids.json')).map(k=>Keypair.fromSecretKey(Uint8Array.from(k)));
const f=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
console.log('funder',await c.getBalance(f.publicKey));for(const k of m)console.log('mid',await c.getBalance(k.publicKey));
const p=await c.getAccountInfo((await import('./giling-lib.mjs')).POOL);console.log('pool',(await c.getBalance((await import('./giling-lib.mjs')).POOL)));
