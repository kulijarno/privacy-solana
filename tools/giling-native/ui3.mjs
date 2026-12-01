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
const A=await mk('R4'),Bw=await mk('R3');
const codeB=await txt(Bw.pg,'#rxCode');log('codeB',codeB.slice(0,14));
const out={};
// add funds through the new card
await A.pg.click('#wbtn');await sl(2000);await A.pg.$eval('#fcAmt',e=>e.value='');await A.pg.type('#fcAmt','0.1');await A.pg.click('#fcBtn');
const classes=[];
for(let i=0;i<60;i++){const c=await A.pg.$eval('#gpStatus',e=>e.className+'|'+e.innerText.slice(0,60)).catch(()=>'?');if(classes[classes.length-1]!==c)classes.push(c);if(/ok\|/.test(c)||/err\|/.test(c))break;if(i===3)await A.pg.screenshot({path:'/downloads/ui-after-live-progress.png'}).catch(()=>{});await sl(3000)}
out.deposit=classes;out.balAfter=await txt(A.pg,'#fcBal');log('deposit',JSON.stringify(classes),out.balAfter);
// in-pool send
await setv(A.pg,'#psRecipient',codeB);await setv(A.pg,'#psAmount','0.02');await A.pg.click('#btnPrivateSend');
const c2=[];for(let i=0;i<60;i++){const c=await A.pg.$eval('#gpStatus',e=>e.className+'|'+e.innerText.slice(0,70)).catch(()=>'?');if(c2[c2.length-1]!==c)c2.push(c);if(/^(ok|err)\|/.test(c))break;await sl(3000)}
out.send=c2;log('send',JSON.stringify(c2));await A.pg.screenshot({path:'/downloads/ui-after-live-sent.png'});
await Bw.pg.click('#rxScan');await sl(9000);out.Bbal=await txt(Bw.pg,'#rxBal');log('B',out.Bbal);await Bw.pg.screenshot({path:'/downloads/ui-after-live-receive.png',fullPage:true});
// copy button + restore from file input exists
out.copyBtn=await Bw.pg.$eval('.gpx-copyrow button',b=>b.textContent);out.hasRestoreFile=!!(await Bw.pg.$('#rxRestoreFile'));
out.overflowMobile=await A.pg.evaluate(()=>document.documentElement.scrollWidth);
fs.writeFileSync('/downloads/giling/ui3-result.json',JSON.stringify(out,null,1));log(JSON.stringify(out));
await A.br.close();await Bw.br.close();
