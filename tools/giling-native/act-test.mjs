import puppeteer from 'puppeteer-core';import fs from 'fs';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-R3',args:['--no-sandbox']});
const pg=await br.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,150)));await pg.setCacheEnabled(false);
await pg.setViewport({width:1100,height:1100});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(9000);
const out={};out.live=await pg.evaluate(()=>({badge:apBadge.textContent,tps:apTps.textContent,dex:apDex.textContent,sol:apSol.textContent,ind:apInd.textContent,src:apSrc.textContent,bpm:Math.round(__act.S.bpm),ratio:__act.S.ratio}));console.log(JSON.stringify(out.live));
await pg.screenshot({path:'/downloads/act-desk-live.png'});
// quote -> guess probability
await pg.evaluate(()=>{const r=document.getElementById('psRecipient');r.value='9L1A4MGAy3ZFvvhyPj25t5Poj7ChGAdNzSGzcmNnC7AZ';r.dispatchEvent(new Event('input',{bubbles:true}))});await sl(4000);out.gp=await pg.$eval('#apGp',e=>e.className+' | '+e.textContent);console.log(out.gp);
// mapping + smoothing: force quiet then busy, trace bpm
const tr=async(ratio,state,n)=>{await pg.evaluate((r,s)=>{__act.apply({solana:{tps:{now:1000,median_6h:1000,ratio:r,state:s}}})},ratio,state);const a=[];for(let i=0;i<n;i++){a.push(await pg.evaluate(()=>[Math.round(__act.S.bpm),Math.round(__act.S.amp*100)/100]));await sl(1000)}return a};
out.toQuiet=await tr(.5,'quiet',10);await pg.evaluate(()=>{__act.S.bpm=__act.S.tb;__act.S.amp=__act.S.ta;__act.sim(8)});await pg.screenshot({path:'/downloads/act-desk-quiet.png',clip:{x:0,y:380,width:1100,height:620}});
out.toBusy=await tr(1.6,'busy',10);await pg.evaluate(()=>{__act.S.bpm=__act.S.tb;__act.S.amp=__act.S.ta;__act.sim(8)});await pg.screenshot({path:'/downloads/act-desk-busy.png',clip:{x:0,y:380,width:1100,height:620}});
console.log('quiet',JSON.stringify(out.toQuiet));console.log('busy',JSON.stringify(out.toBusy));
await pg.evaluate(()=>__act.poll());await sl(3000);
await pg.setViewport({width:390,height:844,isMobile:true});await sl(1500);out.mobW=await pg.evaluate(()=>document.documentElement.scrollWidth);await pg.screenshot({path:'/downloads/act-mob.png',fullPage:false});
out.errs=errs;fs.writeFileSync('/downloads/giling/act-test.json',JSON.stringify(out,null,1));console.log('mobW',out.mobW,'errs',errs.length);await br.close();
