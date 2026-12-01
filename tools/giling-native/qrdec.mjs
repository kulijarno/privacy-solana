import puppeteer from 'puppeteer-core';import fs from 'fs';
const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});const pg=await br.newPage();
await pg.setContent('<canvas id=c></canvas>');await pg.addScriptTag({content:fs.readFileSync('/tmp/qrp/package/dist/jsQR.js','utf8')});
const b64=fs.readFileSync('/downloads/rv-qr.png').toString('base64');
console.log(JSON.stringify(await pg.evaluate(async b=>{const im=new Image();im.src='data:image/png;base64,'+b;await im.decode();const c=document.getElementById('c');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height);const r=jsQR(d.data,d.width,d.height);return r?{len:r.data.length,head:r.data.slice(0,12)}:null},b64)));await br.close();
