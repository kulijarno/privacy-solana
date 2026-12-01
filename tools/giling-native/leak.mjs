import puppeteer from 'puppeteer-core';import {Keypair,Transaction,Connection,PublicKey} from '@solana/web3.js';import fs from 'fs';
const B='http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',sl=ms=>new Promise(r=>setTimeout(r,ms));const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));const SF='/downloads/giling/reg-state.json';let S={};try{S=JSON.parse(fs.readFileSync(SF))}catch(e){}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S,null,1));const log=(...a)=>console.log(new Date().toISOString().slice(11,19),...a);
async function open(name){const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-'+name,protocolTimeout:600000,args:['--no-sandbox','--disable-gpu']});
 const pg=await br.newPage();await pg.setCacheEnabled(false);await pg.setViewport({width:900,height:1700});const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
 await pg.exposeFunction('__sign',b=>{const t=Transaction.from(Buffer.from(b,'base64'));t.partialSign(kp);return t.serialize().toString('base64')});
 await pg.evaluateOnNewDocument(pkb=>{window.phantom={solana:{isPhantom:true,publicKey:null,connect:async()=>{const {PublicKey}=window.solanaWeb3;window.phantom.solana.publicKey=new PublicKey(pkb);return {publicKey:window.phantom.solana.publicKey}},on(){},signTransaction:async tx=>{const raw=tx.serialize({requireAllSignatures:false});let s='';for(const c of raw)s+=String.fromCharCode(c);const o=atob(await window.__sign(btoa(s)));const u=new Uint8Array(o.length);for(let i=0;i<o.length;i++)u[i]=o.charCodeAt(i);return window.solanaWeb3.Transaction.from(u)}}}},kp.publicKey.toBase58());
 await pg.goto(B,{waitUntil:'domcontentloaded',timeout:90000});await sl(8000);return{br,pg,errs}}
const txt=(pg,s)=>pg.$eval(s,e=>e.textContent||e.value);
async function until(pg,sel,re,secs){for(let i=0;i<secs/3;i++){const t=await txt(pg,sel);if(re.test(t))return t;await sl(3000)}throw new Error('timeout '+sel+' '+await txt(pg,sel))}
S.R=S.R||{};const R=S.R;
async function item(id,desc,fn){if(R[id]&&R[id].ok!==undefined)return;log('>>',id,desc);try{const d=await fn();R[id]={ok:true,desc,detail:d||''}}catch(e){R[id]={ok:false,desc,detail:String(e.message||e).slice(0,400)}}save();log('<<',id,R[id].ok?'PASS':'FAIL',String(R[id].detail).slice(0,140))}
const setv=(pg,sel,v)=>pg.$eval(sel,(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},v);
const result=pg=>txt(pg,'#psResult');
const shot=(pg,n)=>pg.screenshot({path:'/downloads/reg-'+n+'.png'});
const mk=async n=>{const o=await open(n);await o.pg.setViewport({width:390,height:844,isMobile:true});return o};


const A=await mk('R4');const pg=A.pg;const reqs=[];
pg.on('request',r=>{reqs.push({u:r.url(),m:r.method(),b:(r.postData()||'').slice(0,4000)})});
const rcp=Keypair.generate().publicKey.toBase58();const AMT='0.011';
await pg.click('#wbtn');await sl(2500);
await pg.click('#psRecipient');await pg.keyboard.type(rcp);
await pg.$eval('#psAmount',e=>e.value='');await pg.click('#psAmount');await pg.keyboard.type(AMT);await sl(6000);
const cfv=await pg.$eval('#cf',e=>e.parentElement.offsetParent!==null).catch(()=>false);if(cfv)await pg.click('#cf');
await pg.click('#btnPrivateSend');
// sample public feeds from node while the job runs
const feeds=[];const ck={cookie:'demo=REDACTED-DEMO-CODE'};
for(let i=0;i<8;i++){await sl(5000);for(const p of ['/api/pool-activity','/api/activity','/api/status','/api/pool-live?sid=other123']){try{const ac=new AbortController();setTimeout(()=>ac.abort(),2500);const r=await fetch('http://127.0.0.1:3778'+p,{headers:ck,signal:ac.signal});const t=p.includes('pool-live')?(await r.body.getReader().read().then(x=>new TextDecoder().decode(x.value))):await r.text();feeds.push({p,t})}catch(e){}}}
const ls=await pg.evaluate(()=>{const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);o[k]=localStorage.getItem(k)}return o});
fs.writeFileSync('/downloads/leak-raw.json',JSON.stringify({rcp,AMT,reqs,feeds,ls},null,1));
log('DONE reqs',reqs.length,'feeds',feeds.length);await A.br.close();
