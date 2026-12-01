import puppeteer from 'puppeteer-core';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-R3',args:['--no-sandbox']});
const pg=await br.newPage();await pg.setCacheEnabled(false);
for(const [n,w,h] of [['desk',1100,1900],['mob',390,2600]]){await pg.setViewport({width:w,height:h});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(4000);await pg.screenshot({path:'/downloads/ui-before-'+n+'.png'})}
await br.close();
