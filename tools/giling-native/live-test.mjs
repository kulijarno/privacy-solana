import puppeteer from 'puppeteer-core';import {execSync} from 'child_process';import fs from 'fs';
const sl=ms=>new Promise(r=>setTimeout(r,ms));const out={};
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-R3',args:['--no-sandbox']});
const pg=await br.newPage();await pg.setCacheEnabled(false);const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.setViewport({width:1100,height:900});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(5000);
const txt=()=>pg.evaluate(()=>({live:document.getElementById('apLiveT').textContent,cls:document.getElementById('apLive').className,act:document.getElementById('apAct').textContent,a15:document.getElementById('apA15').textContent,a24:document.getElementById('apA24').textContent,ind:document.getElementById('apIndY').textContent,w:document.getElementById('apW').textContent,gp:document.getElementById('apGpLive').textContent}));
const shot=async(n)=>{const el=await pg.$('#actPanel');await el.screenshot({path:'/downloads/'+n+'.png'})};
out.real1=await txt();await sl(2500);out.real2=await txt();await shot('live-real');
// real push cadence: count messages for 6 s
out.msgs=await pg.evaluate(()=>new Promise(r=>{let n=0;const es=new EventSource('/api/pool-live?sid=cadence1');es.onmessage=()=>n++;setTimeout(()=>{es.close();r(n)},6000)}));
// simulated scenarios (payloads fed to the real painter; NOT chain data)
const mk=(a15,a1,a24,ind,wu,wp,B)=>({windows:{m15:{actors:a15,independent_of_you:0,unresolved_txs:0},h1:{actors:a1,independent_of_you:ind,unresolved_txs:0},h24:{actors:a24,independent_of_you:0,unresolved_txs:0}},waiting:{users:wu,independent_users:wu,parts:wp},guess:{B,P:1/(1+B),more_for_10pct:Math.max(0,9-B),more_for_1pct:Math.max(0,99-B)},feed:{chain_reconcile_age_s:3}});
await pg.evaluate(()=>__act.stop());
for(const [n,p] of [['sim1',mk(1,1,1,0,0,0,0)],['sim2',mk(3,5,9,4,2,6,4)],['sim3',mk(9,14,31,13,5,17,13)]]){await pg.evaluate(x=>__act.paintLive(x),p);await sl(300);out[n]=await txt();await shot('live-'+n)}
await sl(7500);out.stale=await txt();await shot('live-stale');
// mobile
await pg.evaluate(x=>__act.paintLive(x),mk(3,5,9,4,2,6,4));await pg.setViewport({width:390,height:844});await sl(500);
out.mobW=await pg.evaluate(()=>document.documentElement.scrollWidth);await shot('live-mob');
// details toggle shows Solana box
await pg.evaluate(()=>{document.getElementById('apSolD').open=true});await sl(500);out.solOpen=await pg.evaluate(()=>document.getElementById('apTps').textContent);
out.errs=errs;fs.writeFileSync('/downloads/live-test.json',JSON.stringify(out,null,1));console.log(JSON.stringify(out,null,1));await br.close();
