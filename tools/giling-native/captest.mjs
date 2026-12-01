const H={cookie:'demo=REDACTED-DEMO-CODE','content-type':'application/json'};
const post=async(pubOut)=>{const r=await fetch('http://127.0.0.1:3778/api/relay',{method:'POST',headers:H,body:JSON.stringify({sid:'captest01',root:'1',nfs:['2','3'],ocs:['4','5'],rh:'6',proof:'00'.repeat(324),pubIn:'0',pubOut:String(pubOut),memo:'',recipient:'11111111111111111111111111111111'})});return[r.status,(await r.text()).slice(0,170)]};
console.log('3 SOL  ',JSON.stringify(await post(3e9)));
console.log('0.9 SOL',JSON.stringify(await post(9e8)));
console.log('1e-6   ',JSON.stringify(await post(1000)));
const q=await (await fetch('http://127.0.0.1:3778/api/quote?sol=0.013&to=addr&wait=0.25',{headers:H})).json();console.log('quote line:',q.line);
