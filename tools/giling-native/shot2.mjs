import puppeteer from 'puppeteer-core';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/downloads/giling/regprof-R3',args:['--no-sandbox']});
const pg=await br.newPage();await pg.setCacheEnabled(false);await pg.setViewport({width:390,height:844,isMobile:true});await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'domcontentloaded'});await sl(6000);
const say=t=>pg.evaluate(t=>{document.getElementById('psResult').textContent=t},t);
await say('Preparing part 3 of 7 (proof in your browser)...');await sl(2500);await pg.screenshot({path:'/downloads/ui-after-progress.png'});
await say('Stopped: simulation failed: {"InstructionError":[1,{"Custom":0}]}. It will retry when you reload this tab.');await sl(1200);await pg.screenshot({path:'/downloads/ui-after-error.png'});
await say('Done. 7 of 7 parts delivered to 5YaTqyfSecHTC7Q1ohPCydjhpuMyyHaCccmw57BQF3As');await sl(1200);await pg.screenshot({path:'/downloads/ui-after-done.png'});
await pg.setViewport({width:1100,height:1000});await sl(500);await pg.screenshot({path:'/downloads/ui-after-desk.png',fullPage:true});
await br.close();
