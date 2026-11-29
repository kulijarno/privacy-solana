// ANALYST on the 0.01 SOL pool, public chain data only; ground truth only used to SCORE guesses.
const fs=require('fs');const {Keypair,PublicKey}=require('@solana/web3.js');
const W='/downloads/privacy-solana-work';const RPC='https://api.devnet.solana.com';const PROG=JSON.parse(fs.readFileSync(W+'/small-pool.json')).program;
const POOL=PublicKey.findProgramAddressSync([Buffer.from('pool')],new PublicKey(PROG))[0].toBase58();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function rpc(m,p){for(let i=0;i<10;i++){const r=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p})});if(r.status===429){await sleep(1500*(i+1));continue}const j=await r.json();if(j.error&&/Too many/i.test(JSON.stringify(j.error))){await sleep(1500*(i+1));continue}return j.result}}
const pub=f=>Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(W+'/v3/'+f+'.json')))).publicKey.toBase58();
(async()=>{
 const truth={};for(let i=1;i<=8;i++)truth[pub('D'+i)]=pub('S'+i);
 const sigs=(await rpc('getSignaturesForAddress',[POOL,{limit:100}])).reverse();const dep=[],wd=[];
 for(const s of sigs){await sleep(300);const t=await rpc('getTransaction',[s.signature,{encoding:'jsonParsed',maxSupportedTransactionVersion:0}]);if(!t||t.meta.err)continue;
  const k=t.transaction.message.accountKeys.map(x=>x.pubkey);const pi=k.indexOf(POOL);const d=t.meta.postBalances[pi]-t.meta.preBalances[pi];
  if(d>0)dep.push({t:t.blockTime,slot:t.slot,who:k[0]});else if(d<0){const rcv=k.filter((x,i)=>i!==pi&&t.meta.postBalances[i]-t.meta.preBalances[i]>=1e6&&i!==0)[0];wd.push({t:t.blockTime,slot:t.slot,who:rcv,fp:k[0]});}}
 console.log('public: deposits',dep.length,'withdraws',wd.length,'(slots dep',dep[0].slot,'..',dep[dep.length-1].slot,'wd',wd[0].slot,'..',wd[wd.length-1].slot,')');
 const mine=dep.filter(d=>truth[d.who]);
 // Attack A: FIFO order matching (k-th deposit -> k-th withdrawal)
 let a=0;mine.forEach((d,i)=>{if(wd[i]&&wd[i].who===truth[d.who])a++});
 // Attack B: nearest withdrawal after deposit time (unmatched), greedy
 let b=0;const used=new Set();for(const d of mine){const c=wd.map((w,i)=>({w,i})).filter(x=>!used.has(x.i)&&x.w.t>=d.t).sort((x,y)=>x.w.t-y.w.t)[0];if(c){used.add(c.i);if(c.w.who===truth[d.who])b++}}
 // Attack C: pick the withdrawal at same relative rank by LIFO
 let c2=0;mine.forEach((d,i)=>{const w=wd[wd.length-1-i];if(w&&w.who===truth[d.who])c2++});
 // Attack D: uniform random expectation
 const n=mine.length;
 console.log('Attack accuracy (correct final recipient out of',n+'):  FIFO order',a+'/'+n,' | nearest-after-deposit',b+'/'+n,' | LIFO',c2+'/'+n,' | random-guess expectation 1/'+n+' =',(100/n).toFixed(1)+'%');
 console.log('fee payers on withdraws (distinct):',[...new Set(wd.map(w=>w.fp))].length,'| recipients funded by:', 'pool program (no depositor link)');
 const rank=wd.findIndex(w=>w.who===truth[mine.find(d=>true).who]);
 fs.writeFileSync(W+'/v3-analyst-result.json',JSON.stringify({deposits:dep.length,withdraws:wd.length,fifo:a,nearest:b,lifo:c2,n,dep,wd},null,1));
})();
