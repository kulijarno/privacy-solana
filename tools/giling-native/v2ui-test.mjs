import puppeteer from 'puppeteer-core';import {Keypair,Connection,PublicKey} from '@solana/web3.js';import fs from 'fs';
const B='http://127.0.0.1:3778',CK='demo=REDACTED-DEMO-CODE',conn=new Connection('https://api.devnet.solana.com','confirmed');
const sl=ms=>new Promise(r=>setTimeout(r,ms));const out={};
const api=async(p,b)=>(await fetch(B+p,b?{method:'POST',headers:{'content-type':'application/json',cookie:CK},body:JSON.stringify(b)}:{headers:{cookie:CK}})).json();
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const pg=await br.newPage();await pg.setViewport({width:900,height:1500});const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,150)));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,150))});
await pg.goto(B+'/?code=REDACTED-DEMO-CODE',{waitUntil:'networkidle2',timeout:60000});
await pg.evaluate(()=>{document.getElementById('rxBox').open=true});
await pg.click('#rxNew');await sl(1500);const code=await pg.$eval('#rxCode',e=>e.value);out.code_ok=/^gp1\.[0-9a-f]+\.[0-9a-f]{64}$/.test(code);console.log('code ok',out.code_ok);
const sk0=await pg.evaluate(()=>JSON.parse(localStorage.gpwallet).sk);
// A: in-pool pay to browser wallet
const sidA='tsta'+Date.now().toString(36).slice(-4)+'zz';
let r=await api('/api/pay',{sid:sidA,sol:0.03,recipient:code});console.log('pay',JSON.stringify(r));
let st;for(let i=0;i<80;i++){await sl(4000);st=(await api('/api/state?sid='+sidA)).pay;if(st&&(st.status==='done'||st.failed))break}
console.log('A status',st&&st.status);out.A_status=st&&st.status;out.A_txs=st&&st.txs;
await pg.click('#rxScan');await sl(15000);out.rxBal=await pg.$eval('#rxBal',e=>e.textContent);console.log('rxBal',out.rxBal);
const dest=Keypair.generate().publicKey.toBase58();await pg.type('#rxTo',dest);await pg.screenshot({path:'/downloads/v2-ui-receive.png'});
await pg.click('#rxWd');for(let i=0;i<30;i++){await sl(2000);const m=await pg.$eval('#rxMsg',e=>e.textContent);if(/Withdrawn|Failed/.test(m)){out.wdMsg=m.slice(0,60);break}}
console.log('wd',out.wdMsg);await sl(3000);out.dest_balance=await conn.getBalance(new PublicKey(dest));console.log('dest lamports',out.dest_balance,'expected 27000000');
// double-withdraw: rescan must show nothing unspent
await pg.click('#rxScan');await sl(15000);out.rxBal_after=await pg.$eval('#rxBal',e=>e.textContent);console.log('after',out.rxBal_after);
// can the sender session find the recipient note? (sender sk cannot spend: nullifier differs) -> covered by m1-e2e
out.errs=errs;fs.writeFileSync('/downloads/giling/v2-ui-test-A.json',JSON.stringify(out,null,1));await br.close();
