import puppeteer from 'puppeteer-core';import {Keypair,Transaction,Connection,PublicKey} from '@solana/web3.js';import fs from 'fs';
const B='http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',sl=ms=>new Promise(r=>setTimeout(r,ms));const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));const SF='/downloads/giling/reg-state.json';let S={};try{S=JSON.parse(fs.readFileSync(SF))}catch(e){}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S,null,1));const log=(...a)=>console.log(new Date().toISOString().slice(11,19),...a);
async function open(name){const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-'+name,protocolTimeout:600000,args:['--no-sandbox','--disable-gpu']});
 const pg=await br.newPage();await pg.setViewport({width:900,height:1700});const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
 await pg.exposeFunction('__sign',b=>{const t=Transaction.from(Buffer.from(b,'base64'));t.partialSign(kp);return t.serialize().toString('base64')});
 await pg.evaluateOnNewDocument(pkb=>{window.phantom={solana:{isPhantom:true,publicKey:null,connect:async()=>{const {PublicKey}=window.solanaWeb3;window.phantom.solana.publicKey=new PublicKey(pkb);return {publicKey:window.phantom.solana.publicKey}},on(){},signTransaction:async tx=>{const raw=tx.serialize({requireAllSignatures:false});let s='';for(const c of raw)s+=String.fromCharCode(c);const o=atob(await window.__sign(btoa(s)));const u=new Uint8Array(o.length);for(let i=0;i<o.length;i++)u[i]=o.charCodeAt(i);return window.solanaWeb3.Transaction.from(u)}}}},kp.publicKey.toBase58());
 await pg.setCacheEnabled(false);await pg.goto(B,{waitUntil:'domcontentloaded',timeout:90000});await sl(8000);return{br,pg,errs}}
const txt=(pg,s)=>pg.$eval(s,e=>e.textContent||e.value);
async function until(pg,sel,re,secs){for(let i=0;i<secs/3;i++){const t=await txt(pg,sel);if(re.test(t))return t;await sl(3000)}throw new Error('timeout '+sel+' '+await txt(pg,sel))}
S.R=S.R||{};const R=S.R;
async function item(id,desc,fn){if(R[id]&&R[id].ok!==undefined)return;log('>>',id,desc);try{const d=await fn();R[id]={ok:true,desc,detail:d||''}}catch(e){R[id]={ok:false,desc,detail:String(e.message||e).slice(0,400)}}save();log('<<',id,R[id].ok?'PASS':'FAIL',String(R[id].detail).slice(0,140))}
const setv=(pg,sel,v)=>pg.$eval(sel,(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},v);
const result=pg=>txt(pg,'#psResult');
const shot=(pg,n)=>pg.screenshot({path:'/downloads/reg-'+n+'.png'});
const P=await open('R3');const Q=await open('R2');
const nN=pg=>pg.evaluate(()=>__gp.W.notes.length);
const tryit=async(to,amt)=>{await setv(P.pg,'#psRecipient',to);await setv(P.pg,'#psAmount',amt);await P.pg.click('#btnPrivateSend');await sl(2500);return (await txt(P.pg,'#gpStatus')).replace(/\s+/g,' ').slice(0,110)};
const code2=await txt(Q.pg,'#rxCode');
R.T2c={desc:'Failure paths on new UI (R3 wallet): messages are plain and no state change'};
const n0=await nN(P.pg);const outs=[await tryit('','0.01'),await tryit('notanaddress123','0.01'),await tryit('gp1.zz.zz','0.01'),await tryit('11111111111111111111111111111111','0'),await tryit(code2,'5')];
const n1=await nN(P.pg);R.T2c.ok=n0===n1&&!outs.some(x=>/Sent|Done/.test(x));R.T2c.detail=JSON.stringify(outs);await P.pg.screenshot({path:'/downloads/ui-after-failure.png'});
const bal=async pg=>(await txt(pg,'#rxBal'));await Q.pg.click('#rxScan');await sl(8000);const before=await bal(Q.pg);
const bk=await Q.pg.evaluate(()=>localStorage.gpwallet);await Q.pg.evaluate(()=>localStorage.removeItem('gpwallet'));await Q.pg.reload({waitUntil:'domcontentloaded'});await sl(9000);
const fresh=await txt(Q.pg,'#rxCode');await Q.pg.evaluate(b=>{window.prompt=()=>b},bk);await Q.pg.click('#rxRestore');await sl(12000);const after=await bal(Q.pg);const code=await txt(Q.pg,'#rxCode');
R.T5b={ok:before===after&&code===code2&&fresh!==code2,desc:'Backup/restore on new UI (paste path): same code and balance',detail:'before='+before+' after='+after+' freshWalletDifferent='+(fresh!==code2)};
save();log(JSON.stringify([R.T2c,R.T5b]));await P.br.close();await Q.br.close();
