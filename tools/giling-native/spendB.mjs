import puppeteer from 'puppeteer-core';const sl=ms=>new Promise(r=>setTimeout(r,ms));
const L=async p=>{const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:p,protocolTimeout:300000,args:['--no-sandbox']});const pg=await br.newPage();await pg.goto('http://127.0.0.1:3778/?code=REDACTED-DEMO-CODE',{waitUntil:'networkidle2'});await sl(3000);return{br,pg}};
const A=await L('/downloads/giling/prof-A');const codeA=await A.pg.evaluate(()=>__gp.W.code);
const B=await L('/downloads/giling/prof-B');
const r=await B.pg.evaluate(async c=>{const W=__gp.W;const seen=new Set();W.notes=W.notes.filter(n=>{const k=n.idx+n.blind;if(seen.has(k))return false;seen.add(k);return true});await __gp.syncNotes();const n0=W.notes.length;await __gp.sendInPool(c,10000000n);return{n0,notes:W.notes.map(n=>[n.amt,n.spent])}},codeA);
console.log('B spend',JSON.stringify(r));
await sl(2000);const a=await A.pg.evaluate(async()=>{const k=await __gp.syncNotes();return{k,notes:__gp.W.notes.map(n=>[n.amt,n.spent])}});console.log('A rx',JSON.stringify(a));
await B.pg.screenshot({path:'/downloads/v2c-ui-B.png'});await A.pg.screenshot({path:'/downloads/v2c-ui-A.png'});
await A.br.close();await B.br.close();
