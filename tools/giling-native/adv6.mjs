const R='https://api.devnet.solana.com',PID='6dkhSc98ubQ3L4qeFsbY3jYrxZk82ZBsYHj4ZRezQi17';
import fsx from 'fs';const CF='/downloads/giling/adv6-cache.json';const CC=fsx.existsSync(CF)?JSON.parse(fsx.readFileSync(CF)):{};
const rpc0=async(m,p)=>{for(let i=0;i<60;i++){const r=await(await fetch(R,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p})})).json();if(r.result!==undefined)return r.result;await new Promise(r=>setTimeout(r,3000))}throw new Error("rpc failed")};
const rpc=async(m,p)=>{if(m==='getTransaction'){const k=p[0];if(CC[k])return CC[k];const r=await rpc0(m,p);CC[k]=r;fsx.writeFileSync(CF,JSON.stringify(CC));return r}return rpc0(m,p)};
const sigs=await rpc('getSignaturesForAddress',[PID,{limit:200}]);
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';const d58=s=>{let n=0n;for(const c of s)n=n*58n+BigInt(B58.indexOf(c));const o=[];while(n>0n){o.unshift(Number(n&255n));n>>=8n}for(const c of s){if(c==='1')o.unshift(0);else break}return Buffer.from(o)};
const ev=[];console.log('sigs',sigs.length);
for(const s of sigs.reverse()){if(s.err)continue;const t=await rpc('getTransaction',[s.signature,{encoding:'json',maxSupportedTransactionVersion:0}]);if(!t)continue;const m=t.transaction.message;const keys=m.accountKeys;
 for(const ix of m.instructions){if(keys[ix.programIdIndex]!==PID)continue;const d=d58(ix.data);if(d.length<184)continue;const pin=d.readBigUInt64LE(168),pout=d.readBigUInt64LE(176);
  ev.push({t:s.blockTime,sig:s.signature.slice(0,8),kind:pin>0n?'deposit':pout>0n?'exit':'inpool',amt:Number(pin||pout),payer:keys[0].slice(0,6),dest:pout>0n?keys[ix.accounts[ix.accounts.length>3?3:1]]?.slice?.(0,6):null})}}
import('fs').then(f=>f.writeFileSync('/downloads/giling/adv-events.json',JSON.stringify(ev)));const c={};ev.forEach(e=>c[e.kind]=(c[e.kind]||0)+1);console.log('txs',ev.length,c);
const ex=ev.filter(e=>e.kind==='exit'),dp=ev.filter(e=>e.kind==='deposit');
const byAmt={};ex.forEach(e=>byAmt[e.amt]=(byAmt[e.amt]||0)+1);console.log('exit amounts',JSON.stringify(byAmt));
console.log('deposit amounts',JSON.stringify(dp.map(e=>e.amt)));
// adversary 1: amount match of any exit to a deposit minus fee: exits that equal some deposit - 3M
const hit=ex.filter(e=>dp.some(d=>d.amt-3e6===e.amt||d.amt===e.amt));console.log('exits whose amount equals a deposit (minus fee):',hit.length,'of',ex.length);
// adversary 2: sum of exit lump to same dest vs deposit
const by={};ex.forEach(e=>{by[e.dest]=(by[e.dest]||0)+e.amt});console.log('per-dest totals (if dest visible):',JSON.stringify(by).slice(0,400));
// adversary 3: in-pool tx amounts visible?  none by construction; count inpool
console.log('inpool txs (no amount on chain):',ev.filter(e=>e.kind==='inpool').length);
// timing guess: for each exit, candidate deposits = deposits before it; guess prob=1/#deposits in window
const win=ex.map(e=>dp.filter(d=>d.t<=e.t&&e.t-d.t<86400).length);console.log('deposits in prior 24h per exit (min/median):',Math.min(...win),win.sort((a,b)=>a-b)[win.length>>1]);
