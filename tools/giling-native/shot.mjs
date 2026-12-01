import puppeteer from 'puppeteer-core';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const tag=process.argv[2];const prof=process.argv[3]||'/downloads/giling/regprof-R3';
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:prof,args:['--no-sandbox']});
for(const [n,w,h] of [['desk',1100,1000],['mob',390,844]]){const pg=await br.newPage();await pg.setCacheEnabled(false);await pg.setViewport({width:w,height:h,deviceScaleFactor:1,isMobile:w<500});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(7000);
 await pg.evaluate(()=>{const r=document.getElementById('rxBox');if(r)r.open=true});await sl(500);
 await pg.screenshot({path:`/downloads/ui-${tag}-${n}.png`,fullPage:true});console.log(n,await pg.evaluate(()=>document.documentElement.scrollWidth))}
await br.close();
