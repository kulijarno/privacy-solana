// ANALYST VIEW (public RPC only) for the v2 recipient.
const fs=require('fs');const R=JSON.parse(fs.readFileSync('/downloads/privacy-solana-work/ct-v2-result.json','utf8'));
const RPC='https://api.devnet.solana.com';const POOL='FR59oHcVjGuUDhe5NEjbwnqHAuHSvbwqPgomPsWa6uwA';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function rpc(m,p){for(let i=0;i<8;i++){const r=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p})});if(r.status===429){await sleep(1500*(i+1));continue}const j=await r.json();if(j.error&&/Too many/i.test(j.error.message)){await sleep(1500*(i+1));continue}return j.result}}
(async()=>{
  const sigs=await rpc('getSignaturesForAddress',[R.owner,{limit:50}]);
  const txs=[];
  for(const s of sigs.reverse()){await sleep(600);const t=await rpc('getTransaction',[s.signature,{encoding:'jsonParsed',maxSupportedTransactionVersion:0}]);txs.push({s:s.signature,t});}
  console.log('--- everything public about recipient',R.owner);
  for(const {s,t} of txs){const k=t.transaction.message.accountKeys.map(x=>x.pubkey);const fp=k[0];
    const ix=t.transaction.message.instructions.map(i=>i.program||i.programId.slice(0,6)).join(',');
    console.log(new Date(t.blockTime*1000).toISOString(),s.slice(0,12),'feePayer',fp.slice(0,8),'programs',ix);}
  const first=txs[0];const fk=first.t.transaction.message.accountKeys.map(x=>x.pubkey);
  console.log('FIRST funding tx feePayer:',fk[0],'| touches pool PDA:',fk.includes(POOL),'| program J1yB5V:',fk.includes('J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv'));
  const ct=txs.filter(x=>x.t.transaction.message.accountKeys.some(a=>a.pubkey===R.ata));
  const treFp=txs.map(x=>x.t.transaction.message.accountKeys[0].pubkey);
  console.log('tx fee payers seen for recipient:',[...new Set(treFp)].map(x=>x.slice(0,8)).join(','));
  // anonymity set: pool deposits/withdraws
  const ps=await rpc('getSignaturesForAddress',[POOL,{limit:100}]);
  let dep=0,wd=0;const evs=[];
  for(const s of ps.reverse()){await sleep(500);const t=await rpc('getTransaction',[s.signature,{encoding:'jsonParsed',maxSupportedTransactionVersion:0}]);if(!t||t.meta.err)continue;
    const pre=t.meta.preBalances,post=t.meta.postBalances,k=t.transaction.message.accountKeys.map(x=>x.pubkey);const pi=k.indexOf(POOL);
    const d=post[pi]-pre[pi];if(d>0){dep++;evs.push({t:t.blockTime,k:'dep',from:k[0]})}else if(d<0){wd++;evs.push({t:t.blockTime,k:'wd',to:k.includes(R.owner)?R.owner:'other'})}}
  console.log('pool history: deposits',dep,'withdraws',wd);
  const mine=evs.find(e=>e.k==='wd'&&e.to===R.owner);
  const unspentAtWd=evs.filter(e=>e.t<=mine.t).reduce((a,e)=>a+(e.k==='dep'?1:-1),0);
  const depositors=new Set(evs.filter(e=>e.k==='dep'&&e.t<=mine.t).map(e=>e.from));
  console.log('at withdraw time: unspent equal-size deposits (candidate senders) =',unspentAtWd,'| distinct depositor wallets so far',depositors.size,'| candidate accuracy ~',(100/unspentAtWd).toFixed(1)+'%');
  fs.writeFileSync('/downloads/privacy-solana-work/ct-v2-trace-result.json',JSON.stringify({recipient:R.owner,deposits:dep,withdraws:wd,unspentAtWd,depositors:[...depositors]},null,2));
})();
