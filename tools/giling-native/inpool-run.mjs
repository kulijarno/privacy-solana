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

const A=await mk('R7'),Bw=await mk('R3');
await Bw.pg.click('#tabRecv');await sl(3500);const addr=await Bw.pg.$eval('#rvAddr',e=>e.value);log('B private address',addr.slice(0,12),addr.length);
const balB0=await txt(Bw.pg,'#rxBal');
await A.pg.click('#wbtn');await sl(2500);await A.pg.click('#psRecipient');await A.pg.keyboard.type(addr.slice(0,60));await A.pg.$eval('#psRecipient',(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},addr);
await A.pg.$eval('#psAmount',e=>e.value='');await A.pg.click('#psAmount');await A.pg.keyboard.type('0.01');await sl(5000);
const line=await A.pg.$eval('#spTip',e=>e.textContent);const pv=await txt(A.pg,'#psPreview');log('tip:',line);log('preview:',pv.slice(0,160));
const cfv=await A.pg.$eval('#cf',e=>e.parentElement.offsetParent!==null).catch(()=>false);if(cfv)await A.pg.click('#cf');
await A.pg.screenshot({path:'/downloads/inpool-1.png'});
await A.pg.click('#btnPrivateSend');
const seq=[];for(let i=0;i<80;i++){const c=await A.pg.$eval('#gpStatus',e=>e.className+'|'+e.innerText.slice(0,90).replace(/\n/g,' ')).catch(()=>'?');if(seq[seq.length-1]!==c)seq.push(c);if(/^(ok|err)\|/.test(c))break;await sl(3000)}
log('seq',JSON.stringify(seq));await A.pg.screenshot({path:'/downloads/inpool-2.png'});
await Bw.pg.click('#rvScan');await sl(12000);const balB1=await txt(Bw.pg,'#rvBal');log('B balance before',balB0,'after',balB1);
fs.writeFileSync('/downloads/inpool-result.json',JSON.stringify({tip:line,preview:pv,seq,balB0,balB1,errsA:A.errs,errsB:Bw.errs},null,1));await A.br.close();await Bw.br.close();log('DONE');
