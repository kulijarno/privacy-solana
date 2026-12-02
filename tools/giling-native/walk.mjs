import puppeteer from 'puppeteer-core';import {Keypair,Transaction,Connection,PublicKey} from '@solana/web3.js';import fs from 'fs';
const B='http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',sl=ms=>new Promise(r=>setTimeout(r,ms));const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));const SF='/downloads/giling/reg-state.json';let S={};try{S=JSON.parse(fs.readFileSync(SF))}catch(e){}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S,null,1));const log=(...a)=>console.log(new Date().toISOString().slice(11,19),...a);
async function open(name,url){const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-'+name,protocolTimeout:600000,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const pg=await br.newPage();await pg.setCacheEnabled(false);await pg.setViewport({width:900,height:1700});const errs=[];pg.on('framenavigated',f=>{if(f===pg.mainFrame())errs.push('NAV '+f.url().slice(0,80))});pg.on('error',e=>errs.push('PAGECRASH '+String(e).slice(0,100)));pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
 await pg.exposeFunction('__sign',b=>{const t=Transaction.from(Buffer.from(b,'base64'));t.partialSign(kp);return t.serialize().toString('base64')});
 await pg.evaluateOnNewDocument(pkb=>{window.phantom={solana:{isPhantom:true,publicKey:null,connect:async()=>{const {PublicKey}=window.solanaWeb3;window.phantom.solana.publicKey=new PublicKey(pkb);return {publicKey:window.phantom.solana.publicKey}},on(){},signTransaction:async tx=>{const raw=tx.serialize({requireAllSignatures:false});let s='';for(const c of raw)s+=String.fromCharCode(c);const o=atob(await window.__sign(btoa(s)));const u=new Uint8Array(o.length);for(let i=0;i<o.length;i++)u[i]=o.charCodeAt(i);return window.solanaWeb3.Transaction.from(u)}}}},kp.publicKey.toBase58());
 await pg.goto(url||B,{waitUntil:'domcontentloaded',timeout:90000});await sl(8000);return{br,pg,errs}}
const txt=(pg,s)=>pg.$eval(s,e=>e.textContent||e.value);
async function until(pg,sel,re,secs){for(let i=0;i<secs/3;i++){const t=await txt(pg,sel);if(re.test(t))return t;await sl(3000)}throw new Error('timeout '+sel+' '+await txt(pg,sel))}
S.R=S.R||{};const R=S.R;
async function item(id,desc,fn){if(R[id]&&R[id].ok!==undefined)return;log('>>',id,desc);try{const d=await fn();R[id]={ok:true,desc,detail:d||''}}catch(e){R[id]={ok:false,desc,detail:String(e.message||e).slice(0,400)}}save();log('<<',id,R[id].ok?'PASS':'FAIL',String(R[id].detail).slice(0,140))}
const setv=(pg,sel,v)=>pg.$eval(sel,(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},v);
const result=pg=>txt(pg,'#psResult');
const shot=(pg,n)=>pg.screenshot({path:'/downloads/reg-'+n+'.png'});
const mk=async n=>{const o=await open(n);await o.pg.setViewport({width:390,height:844,isMobile:true});return o};


const mk2=async(n,u)=>{const o=await open(n,u);await o.pg.setViewport({width:390,height:844,isMobile:true});return o};
process.on('unhandledRejection',e=>{console.log('UNHANDLED',String(e&&e.stack||e).slice(0,500))});process.on('uncaughtException',e=>{console.log('UNCAUGHT',String(e&&e.stack||e).slice(0,500))});
const out={};
const Rv=await mk2('R8');
out.first_screen_tabs=await Rv.pg.$$eval('.seg-btn',a=>a.map(x=>x.textContent.trim()));
await Rv.pg.screenshot({path:'/downloads/walk-1-first-screen.png'});
await Rv.pg.click('#tabRecv');await sl(5000);
out.recv={addr:await Rv.pg.$eval('#rvAddr',e=>e.value),qr_elements:await Rv.pg.$$eval('#rvQr,svg[viewBox]#qr',a=>a.length),buttons:await Rv.pg.$$eval('#recvPanel button',a=>a.map(x=>x.textContent.trim()))};
out.recv.link=await Rv.pg.evaluate(()=>window.__payLink(document.getElementById('rvAddr').value));
await Rv.pg.screenshot({path:'/downloads/walk-2-receive.png'});
log('recv',JSON.stringify(out.recv).slice(0,300));
const link=out.recv.link.replace(/^https?:\/\/[^/]+/,'http://127.0.0.1:3778');
await Rv.br.close();
// invalid link
const Bad=await mk2('R9','http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE&pay=junk!!');await sl(3000);
out.bad_link={rec:await txt(Bad.pg,'#psRecipient'),msg:await Bad.pg.$eval('#spMain',e=>e.innerText.slice(0,200))};await Bad.br.close();
// valid link, fresh payer
const Pa=await mk2('R9',link+(link.includes('code=')?'':'&code=REDACTED-DEMO-CODE'));await sl(4000);
out.pay_open={recipient_filled:(await txt(Pa.pg,'#psRecipient'))===out.recv.addr,banner:await Pa.pg.$eval('#plBanner',e=>e.textContent).catch(()=>null),active_tab:await Pa.pg.$$eval('.seg-btn.on',a=>a.map(x=>x.textContent.trim()))};
await Pa.pg.screenshot({path:'/downloads/walk-3-paylink-open.png'});log('open',JSON.stringify(out.pay_open));
await Pa.pg.click('#wbtn');await sl(2500);
await Pa.pg.click('#psAmount');await Pa.pg.keyboard.type('0.01');await sl(5000);
out.send_ui={preview:(await txt(Pa.pg,'#psPreview')).slice(0,200),tip:await Pa.pg.$eval('#spTip',e=>e.textContent),light:await Pa.pg.$eval('#spTxt',e=>e.textContent)};
const cfv=await Pa.pg.$eval('#cf',e=>e.parentElement.offsetParent!==null).catch(()=>false);if(cfv)await Pa.pg.click('#cf');
await Pa.pg.screenshot({path:'/downloads/walk-4-before-send.png'});
await Pa.pg.click('#btnPrivateSend');
const seq=[];for(let i=0;i<100;i++){let c='?';try{c=await Pa.pg.$eval('#gpStatus',e=>e.className+'|'+e.innerText.slice(0,90).replace(/\n/g,' '))}catch(e){c='ERR '+String(e.message).slice(0,60)}if(seq[seq.length-1]!==c)seq.push(c);if(/^(ok|err)\|/.test(c))break;await sl(3000)}
out.seq=seq;out.pay_errs_at_end=Pa.errs.slice(-8);log('payerrs',JSON.stringify(Pa.errs.slice(-8)));log('seq',JSON.stringify(seq));await Pa.pg.screenshot({path:'/downloads/walk-5-after-send.png'});
await Pa.br.close();const Rv2=await mk2('R8');await Rv2.pg.click('#tabRecv');await sl(3000);Rv.pg=Rv2.pg;Rv.br=Rv2.br;Rv.errs=Rv2.errs;try{await Rv.pg.click('#rvScan')}catch(e){log('rvScan err',e.message.slice(0,80))}await sl(15000);try{out.receiver_balance_after=await txt(Rv.pg,'#rvBal')}catch(e){out.receiver_balance_after='ERR '+e.message}
await Rv.pg.screenshot({path:'/downloads/walk-6-received.png'});
out.errs={recv:Rv.errs,pay:Pa.errs};try{await Pa.br.close()}catch(e){}
fs.writeFileSync('/downloads/walkthrough-result.json',JSON.stringify(out,null,1));await Rv.br.close();log('DONE');
