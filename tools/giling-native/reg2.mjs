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
let R1=await open('R1'),R2=await open('R4');
for(const x of [R1,R2])await x.pg.evaluate(()=>{document.getElementById('rxBox').open=true});
const dd=pg=>pg.evaluate(()=>{});
if(!S.dest){S.dest=Keypair.generate().publicKey.toBase58();save()}
await item('T7pre','Add 0.1 SOL to R2 via Phantom mock (needs one note >= 0.071 for 0.03 grains)',async()=>{await R2.pg.click('#wbtn');await sl(2000);await R2.pg.$eval('#gpAddAmt',e=>e.value='');await R2.pg.type('#gpAddAmt','0.1');await R2.pg.click('#gpAdd');return await until(R2.pg,'#gpBal',/0\.1[3-4]\d\d SOL/,240)});
await item('T7a','Plain-address send in uniform grains starts (R2 -> fresh address), quote shown',async()=>{await setv(R2.pg,'#psRecipient',S.dest);await setv(R2.pg,'#psAmount','0.03');await sl(3000);S.quote=await txt(R2.pg,'#psPreview');save();await R2.pg.evaluate(()=>{const c=document.getElementById('cf');if(c&&!c.checked)c.click()});await R2.pg.click('#btnPrivateSend');await until(R2.pg,'#psResult',/Preparing part|Sending/,120);await shot(R2.pg,'T7a');return S.quote.slice(0,160)});
await item('T7b','Restart recovery: close the browser mid-job, reopen, job resumes and finishes',async()=>{
 await until(R2.pg,'#psResult',/Preparing part [3-8]|Sending/,400);const mid=await result(R2.pg);const jobBefore=await R2.pg.evaluate(()=>{const j=__gp.W.job;return j?j.steps.filter(s=>s.done).length:-1});
 await R2.br.close();await sl(2000);R2=await open('R4');await R2.pg.evaluate(()=>{document.getElementById('rxBox').open=true});
 const jobAfter=await R2.pg.evaluate(()=>{const j=__gp.W.job;return j?j.steps.filter(s=>s.done).length:-1});if(jobAfter<jobBefore)throw new Error('job state lost '+jobBefore+'->'+jobAfter);
 let t='';for(let i=0;i<500;i++){t=await result(R2.pg);if(/Done\./.test(t))break;if(/Stopped/.test(t)&&i>3){throw new Error(t)}await sl(10000)}
 if(!/Done\./.test(t))throw new Error('timeout '+t);const bal=await conn.getBalance(new PublicKey(S.dest));S.destBal=bal;save();await shot(R2.pg,'T7b');return 'mid="'+mid.slice(0,60)+'" resumed after step '+jobBefore+'; '+t.slice(0,60)+'; dest balance '+bal});
fs.writeFileSync('/downloads/giling/reg-phase2.done','1');log('phase2 done');await R1.br.close();await R2.br.close();
