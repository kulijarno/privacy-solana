import puppeteer from 'puppeteer-core';import {Keypair,Transaction,Connection,PublicKey} from '@solana/web3.js';import fs from 'fs';
const B='http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',sl=ms=>new Promise(r=>setTimeout(r,ms));const conn=new Connection('https://api.devnet.solana.com','confirmed');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('giling-root3.json'))));const SF='/downloads/giling/reg-state.json';let S={};try{S=JSON.parse(fs.readFileSync(SF))}catch(e){}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S,null,1));const log=(...a)=>console.log(new Date().toISOString().slice(11,19),...a);
async function open(name){const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-'+name,protocolTimeout:600000,args:['--no-sandbox','--disable-gpu']});
 const pg=await br.newPage();await pg.setViewport({width:900,height:1700});const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
 await pg.exposeFunction('__sign',b=>{const t=Transaction.from(Buffer.from(b,'base64'));t.partialSign(kp);return t.serialize().toString('base64')});
 await pg.evaluateOnNewDocument(pkb=>{window.phantom={solana:{isPhantom:true,publicKey:null,connect:async()=>{const {PublicKey}=window.solanaWeb3;window.phantom.solana.publicKey=new PublicKey(pkb);return {publicKey:window.phantom.solana.publicKey}},on(){},signTransaction:async tx=>{const raw=tx.serialize({requireAllSignatures:false});let s='';for(const c of raw)s+=String.fromCharCode(c);const o=atob(await window.__sign(btoa(s)));const u=new Uint8Array(o.length);for(let i=0;i<o.length;i++)u[i]=o.charCodeAt(i);return window.solanaWeb3.Transaction.from(u)}}}},kp.publicKey.toBase58());
 await pg.goto(B,{waitUntil:'networkidle2',timeout:90000});return{br,pg,errs}}
const txt=(pg,s)=>pg.$eval(s,e=>e.textContent||e.value);
async function until(pg,sel,re,secs){for(let i=0;i<secs/3;i++){const t=await txt(pg,sel);if(re.test(t))return t;await sl(3000)}throw new Error('timeout '+sel+' '+await txt(pg,sel))}
S.R=S.R||{};const R=S.R;
async function item(id,desc,fn){if(R[id]&&R[id].ok!==undefined)return;log('>>',id,desc);try{const d=await fn();R[id]={ok:true,desc,detail:d||''}}catch(e){R[id]={ok:false,desc,detail:String(e.message||e).slice(0,400)}}save();log('<<',id,R[id].ok?'PASS':'FAIL',String(R[id].detail).slice(0,140))}
const setv=(pg,sel,v)=>pg.$eval(sel,(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},v);
const result=pg=>txt(pg,'#psResult');
const shot=(pg,n)=>pg.screenshot({path:'/downloads/reg-'+n+'.png'});
const R1=await open('R1'),R2=await open('R2');
await R1.pg.evaluate(()=>{document.getElementById('rxBox').open=true});await R2.pg.evaluate(()=>{document.getElementById('rxBox').open=true});
const bal=async pg=>(await txt(pg,'#gpBal'));
// T1 deposit
await item('T1','Add funds via Phantom (mock signer), proof in browser',async()=>{await R1.pg.click('#wbtn');await sl(2000);await R1.pg.$eval('#gpAddAmt',e=>e.value='');await R1.pg.type('#gpAddAmt','0.15');await R1.pg.click('#gpAdd');const t=await until(R1.pg,'#gpBal',/0\.14\d\d SOL/,240);await shot(R1.pg,'T1');return t});
// T2 failure paths
const notesN=pg=>pg.evaluate(()=>__gp.W.notes.length);
await item('T2','Failure paths: bad inputs rejected with a clear message, no state change',async()=>{const n0=await notesN(R1.pg);const out=[];
 const tryit=async(to,amt)=>{await setv(R1.pg,'#psRecipient',to);await setv(R1.pg,'#psAmount',amt);await R1.pg.click('#btnPrivateSend');await sl(2500);return (await result(R1.pg)).slice(0,100)};
 const c1=await tryit('','0.01');const c2=await tryit('notanaddress123','0.01');const c3=await tryit('gp1.zz.zz','0.01');const c4=await tryit(R2.codeX||'11111111111111111111111111111111','0');const c5=await tryit('9L1A4MGAy3ZFvvhyPj25t5Poj7ChGAdNzSGzcmNnC7AZ','0.0001');
 const code2=await txt(R2.pg,'#rxCode');const c6=await tryit(code2,'5');
 const n1=await notesN(R1.pg);const bad=[c1,c2,c3,c4,c5,c6].map(x=>/Sent|Done/.test(x));
 if(n1!==n0||bad.some(Boolean))throw new Error('state changed or accepted: '+JSON.stringify([c1,c2,c3,c4,c5,c6]));await shot(R1.pg,'T2');return JSON.stringify([c1,c2,c3,c4,c5,c6])});
// T3 receive wallet
let code2;await item('T3','Receive wallet: code created, format ok, empty scan = 0',async()=>{code2=await txt(R2.pg,'#rxCode');if(!/^gp1\.[0-9a-f]+\.[0-9a-f]+$/.test(code2))throw new Error('bad code format '+code2.slice(0,30));await R2.pg.click('#rxScan');await sl(4000);return code2.slice(0,16)+' '+await txt(R2.pg,'#rxBal')});
code2=await txt(R2.pg,'#rxCode');
// T4 in-pool send
await item('T4','In-pool send R1->R2 0.03 SOL, recipient scan finds it',async()=>{await setv(R1.pg,'#psRecipient',code2);await setv(R1.pg,'#psAmount','0.03');await R1.pg.click('#btnPrivateSend');const t=await until(R1.pg,'#psResult',/Sent|Failed|Stopped/,240);if(!/Sent/.test(t))throw new Error(t);await R2.pg.click('#rxScan');await sl(8000);const b=await txt(R2.pg,'#rxBal');if(!/0\.03/.test(b))throw new Error('recipient bal '+b);await shot(R2.pg,'T4');return b});
// T5 backup/restore
await item('T5','Backup then restore into a fresh browser state; balance recovered',async()=>{const bk=await R2.pg.evaluate(()=>localStorage.gpwallet);await R2.pg.evaluate(()=>{localStorage.removeItem('gpwallet')});await R2.pg.reload({waitUntil:'networkidle2'});await sl(4000);await R2.pg.evaluate(()=>{document.getElementById('rxBox').open=true});const fresh=await txt(R2.pg,'#rxCode');
 await R2.pg.evaluate(b=>{window.prompt=()=>b},bk);await R2.pg.click('#rxRestore');await sl(10000);const b=await txt(R2.pg,'#rxBal');const code=await txt(R2.pg,'#rxCode');if(!/0\.03/.test(b))throw new Error('after restore '+b);if(code!==code2)throw new Error('code differs after restore');return 'fresh wallet had different code='+(fresh!==code2)+'; restored bal '+b});
// T6 on-chain negative tests
await item('T6','On-chain rejects: tampered amount, wrong recipient, double-spend of a spent note',async()=>{return await R1.pg.evaluate(async()=>{const W=__gp.W,G=__gp.G;const out={};const live=W.notes.filter(n=>!n.spent);const spent=W.notes.filter(n=>n.spent);const lv=await __gp.leaves();
  const mk=n=>({note:{amt:BigInt(n.amt),blind:BigInt(n.blind)},sk:BigInt(W.sk),idx:n.idx});
  const dst=window.solanaWeb3.Keypair.generate().publicKey,other=window.solanaWeb3.Keypair.generate().publicKey;const n=live[0];
  const o0=G.note(0n,BigInt(W.pk)),o1=G.note(0n,BigInt(W.pk));
  let t=await G.transact('/zk/',{leaves:lv,ins:[mk(n)],outs:[o0,o1],pubOut:BigInt(n.amt)-3000000n,rhBytes:dst.toBytes()});
  let r=await __gp.post('/api/relay',Object.assign({},t,{pubOut:String(BigInt(t.pubOut)+1000n),memo:'',recipient:dst.toBase58()}));out.tamper=r.ok?'ACCEPTED':'rejected: '+String(r.error).slice(0,80);
  r=await __gp.post('/api/relay',Object.assign({},t,{memo:'',recipient:other.toBase58()}));out.wrongRecipient=r.ok?'ACCEPTED':'rejected: '+String(r.error).slice(0,80);
  const s=spent[0];t=await G.transact('/zk/',{leaves:lv,ins:[mk(s)],outs:[G.note(0n,BigInt(W.pk)),G.note(0n,BigInt(W.pk))],pubOut:BigInt(s.amt)-3000000n,rhBytes:dst.toBytes()});
  r=await __gp.post('/api/relay',Object.assign({},t,{memo:'',recipient:dst.toBase58()}));out.doubleSpend=r.ok?'ACCEPTED':'rejected: '+String(r.error).slice(0,80);
  out.allRejected=!out.tamper.startsWith('ACC')&&!out.wrongRecipient.startsWith('ACC')&&!out.doubleSpend.startsWith('ACC');return JSON.stringify(out)}).then(j=>{if(!JSON.parse(j).allRejected)throw new Error(j);return j})});
fs.writeFileSync('/downloads/giling/reg-phase1.done','1');
log('phase1 done');await R1.br.close();await R2.br.close();
