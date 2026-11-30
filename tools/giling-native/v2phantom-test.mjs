import puppeteer from 'puppeteer-core';import {Keypair,Transaction} from '@solana/web3.js';import fs from 'fs';
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const pg=await br.newPage();await pg.setViewport({width:900,height:1400});
const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,150)));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,150))});
await pg.exposeFunction('__sign',b=>{const t=Transaction.from(Buffer.from(b,'base64'));t.partialSign(kp);return t.serialize().toString('base64')});
await pg.evaluateOnNewDocument(pkb=>{window.phantom={solana:{isPhantom:true,publicKey:null,connect:async()=>{const {PublicKey}=window.solanaWeb3;window.phantom.solana.publicKey=new PublicKey(pkb);return {publicKey:window.phantom.solana.publicKey}},on(){},signTransaction:async tx=>{const raw=tx.serialize({requireAllSignatures:false});let s='';for(const c of raw)s+=String.fromCharCode(c);const o=atob(await window.__sign(btoa(s)));const u=new Uint8Array(o.length);for(let i=0;i<o.length;i++)u[i]=o.charCodeAt(i);return window.solanaWeb3.Transaction.from(u)}}}},kp.publicKey.toBase58());
await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'networkidle2',timeout:60000});
const shot=async n=>{await pg.screenshot({path:'/downloads/v2-ui-'+n+'.png'});};
await pg.click('#wbtn');await new Promise(r=>setTimeout(r,2500));await shot('1-connected');
console.log('wallet text:',await pg.$eval('#wtxt',e=>e.textContent));
// bad address
await pg.type('#psRecipient','notanaddress');await pg.$eval('#psAmount',e=>e.value='');await pg.type('#psAmount','0.03');await new Promise(r=>setTimeout(r,4000));
console.log('bad addr preview:',await pg.$eval('#psPreview',e=>e.textContent.slice(0,200)));await shot('2-badaddr');
await pg.$eval('#psRecipient',e=>{e.value='';e.dispatchEvent(new Event('input',{bubbles:true}))});await new Promise(r=>setTimeout(r,5000));
console.log('quote:',await pg.$eval('#psPreview',e=>e.textContent.slice(0,260)));
const cf=await pg.$('#cf');if(cf)await cf.click();await shot('3-quote');
await pg.click('#btnPrivateSend');
for(let i=0;i<12;i++){await new Promise(r=>setTimeout(r,5000));const t=await pg.$eval('#psResult',e=>e.textContent);console.log(i,t.slice(0,160));if(/queued|sending|done/i.test(t)&&i>2)break}
await shot('4-sending');
await pg.click('#benchBox summary');await new Promise(r=>setTimeout(r,2000));await shot('5-bench');
console.log('errors',JSON.stringify(errs));await br.close();
