import puppeteer from 'puppeteer-core';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-R2',args:['--no-sandbox']});
const pg=await br.newPage();await pg.setCacheEnabled(false);const reqs=[];pg.on('request',r=>reqs.push(r.url()));
await pg.setViewport({width:390,height:900});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(4000);
const rc='5ZWj7a1f8tghDJEmLtMVkbMSKLC8jfLR6VqYtAyuPnKv';
await pg.click('#psRecipient');await pg.keyboard.type(rc);await pg.$eval('#psAmount',e=>e.value='');await pg.click('#psAmount');await pg.keyboard.type('0.013');await sl(4000);
const q=reqs.filter(u=>u.includes('/api/quote')).pop();console.log(q);console.log('recipient in any request:',reqs.some(u=>u.includes(rc)),'preview:',(await pg.$eval('#psPreview',e=>e.innerText)).slice(0,120));await br.close();
