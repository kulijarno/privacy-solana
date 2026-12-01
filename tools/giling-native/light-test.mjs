import puppeteer from 'puppeteer-core';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-R3',args:['--no-sandbox']});
const pg=await br.newPage();await pg.setCacheEnabled(false);const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.setViewport({width:390,height:900});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(5000);
const g=()=>pg.evaluate(()=>({t:document.getElementById('spTxt').textContent,main:document.getElementById('spLine').innerText}));
const el=async n=>{const e=await pg.$('#sendPanel');await e.screenshot({path:'/downloads/'+n+'.png'})};
console.log('real',JSON.stringify(await g()));await el('tl-real');
await pg.evaluate(()=>__act.stop());
for(const [n,B] of [['tl-red2',2],['tl-yellow',5],['tl-green',12]]){await pg.evaluate(B=>__act.paintLive({windows:{m15:{actors:1,independent_of_you:0,unresolved_txs:0},h1:{actors:B+1,independent_of_you:B,unresolved_txs:0},h24:{actors:B+1,independent_of_you:0,unresolved_txs:0}},waiting:{users:0,independent_users:0,parts:0},guess:{B,P:1/(1+B),more_for_10pct:0,more_for_1pct:0},feed:{chain_reconcile_age_s:2}}),B);await sl(1300);console.log(n,B,JSON.stringify(await g()));await el(n)}
await pg.click('#spDetailsLink');await sl(500);await el('tl-details');console.log('mobW',await pg.evaluate(()=>document.documentElement.scrollWidth),'errs',errs);await br.close();
