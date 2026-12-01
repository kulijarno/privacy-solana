import puppeteer from 'puppeteer-core';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-R3',args:['--no-sandbox']});
const pg=await br.newPage();await pg.setCacheEnabled(false);const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
for(const [n,w,h] of [['desk',1100,1100],['mob',390,1500]]){await pg.setViewport({width:w,height:h});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(5000);await pg.screenshot({path:'/downloads/ui-after-'+n+'.png'});
 console.log(n,JSON.stringify(await pg.evaluate(()=>{const vis=e=>e&&e.offsetParent!==null;const sp=document.getElementById('sendPanel');const inputs=[...sp.querySelectorAll('input,select,button,a[role=button]')].filter(vis).map(e=>e.id||e.tagName);return{visibleControls:inputs,line:document.getElementById('spLine').innerText,sw:document.documentElement.scrollWidth}})))}
console.log('errs',errs);await br.close();
