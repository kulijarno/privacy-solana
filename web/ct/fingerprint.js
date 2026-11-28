// fingerprint.js <withdraws.log> : per-withdraw tx field extraction + relayer identifiability (devnet)
const fs=require('fs');const bs58=require('bs58');
const B=bs58.decode?bs58:bs58.default;
async function rpc(m,p){for(let a=0;a<6;a++){const r=await fetch('https://api.devnet.solana.com',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p})});const j=await r.json();if(j.result!==undefined&&j.result!==null)return j.result;await new Promise(r=>setTimeout(r,800*(a+1)));}return null}
(async()=>{const rows=fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(l=>l.split(' ')).filter(r=>r[3]&&r[3].length>60);
const out=[];for(const [prof,i,rel,sig] of rows){const tx=await rpc('getTransaction',[sig,{encoding:'json',maxSupportedTransactionVersion:0}]);if(!tx)continue;
const m=tx.transaction.message;const keys=m.accountKeys;let cu=null,pr=null;
for(const ix of m.instructions){if(keys[ix.programIdIndex]==='ComputeBudget111111111111111111111111111111'){const d=Buffer.from(B.decode(ix.data));if(d[0]===2)cu=d.readUInt32LE(1);if(d[0]===3)pr=Number(d.readBigUInt64LE(1));}}
const wd=m.instructions.find(ix=>keys[ix.programIdIndex]==='Hga59ez3HtUJ3U8ndqHUgXBRq1u4Ah4TKfPXJ4fg17vS');
out.push({prof,i,rel,ver:tx.version,cu:cu??'default',pr:pr??0,nix:m.instructions.length,dsz:wd?B.decode(wd.data).length:0,nonce:keys.includes('SysvarRecentB1ockHashes11111111111111111111')?1:0,fee:tx.meta.fee,cuUsed:tx.meta.computeUnitsConsumed});}
const sigOf=o=>[o.ver,o.cu,o.pr,o.nix,o.dsz,o.nonce].join('|');
for(const p of ['hetero','uniform']){const g=out.filter(o=>o.prof===p);if(!g.length)continue;
const cl={};g.forEach(o=>{const s=sigOf(o);(cl[s]=cl[s]||{})[o.rel]=(cl[s][o.rel]||0)+1});
// classifier: majority relayer per signature cluster (resubstitution accuracy) vs chance by majority relayer
let ok=0;for(const s in cl)ok+=Math.max(...Object.values(cl[s]));
const rc={};g.forEach(o=>rc[o.rel]=(rc[o.rel]||0)+1);const base=Math.max(...Object.values(rc))/g.length;
console.log(p,'n='+g.length,'distinct sigs='+Object.keys(cl).length,'relayer-ID acc='+(ok/g.length).toFixed(2),'majority-baseline='+base.toFixed(2),'relayers used='+JSON.stringify(rc));
console.log(' clusters',JSON.stringify(cl));}
fs.writeFileSync('v5/fingerprint-rows.json',JSON.stringify(out,null,1));})();
