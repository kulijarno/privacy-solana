// ANALYST v2 (public chain data only; ground truth ONLY to score). usage: node analyst2.js <dir v3|v4> <N pairs>
const fs=require('fs');const {Keypair,PublicKey}=require('@solana/web3.js');
const W='/downloads/privacy-solana-work';const RPC='https://api.devnet.solana.com';const DIR=process.argv[2]||'v4',N=+process.argv[3]||24;
const PROG=JSON.parse(fs.readFileSync(W+'/small-pool.json')).program;const POOL=PublicKey.findProgramAddressSync([Buffer.from('pool')],new PublicKey(PROG))[0].toBase58();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function rpc(m,p){for(let i=0;i<10;i++){const r=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p})});if(r.status===429){await sleep(1500*(i+1));continue}const j=await r.json();if(j.error&&/Too many/i.test(JSON.stringify(j.error))){await sleep(1500*(i+1));continue}return j.result}}
const pub=f=>Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(W+'/'+DIR+'/'+f+'.json')))).publicKey.toBase58();
const CF='/tmp/analyst-cache.json';const cache=fs.existsSync(CF)?JSON.parse(fs.readFileSync(CF)):{};
async function tx(s){if(cache[s])return cache[s];await sleep(250);const t=await rpc('getTransaction',[s,{encoding:'jsonParsed',maxSupportedTransactionVersion:0}]);if(t){cache[s]=t;fs.writeFileSync(CF,JSON.stringify(cache))}return t}
// exact binomial tail P[X>=k], X~Bin(n,p)
function binomTail(n,p,k){let s=0;for(let i=k;i<=n;i++){let c=1;for(let j=1;j<=i;j++)c=c*(n-i+j)/j;s+=c*Math.pow(p,i)*Math.pow(1-p,n-i)}return s}
(async()=>{
 const truth={};for(let i=1;i<=N;i++)truth[pub('D'+i)]=pub('S'+i);
 const sigs=(await rpc('getSignaturesForAddress',[POOL,{limit:200}])).reverse();const ev=[];
 for(const s of sigs){const t=await tx(s.signature);if(!t||t.meta.err)continue;const k=t.transaction.message.accountKeys.map(x=>x.pubkey);const pi=k.indexOf(POOL);const d=t.meta.postBalances[pi]-t.meta.preBalances[pi];
  if(d>0&&d===10000000)ev.push({k:'dep',t:t.blockTime,slot:t.slot,who:k[0]});
  else if(d<0){const rcv=k.filter((x,i)=>i!==pi&&i!==0&&t.meta.postBalances[i]-t.meta.preBalances[i]>=1e6)[0];ev.push({k:'wd',t:t.blockTime,slot:t.slot,who:rcv,fp:k[0],amt:-d});}}
 fs.writeFileSync('/tmp/analyst-cache.json',JSON.stringify(cache));
 const dep=ev.filter(e=>e.k==='dep'),wd=ev.filter(e=>e.k==='wd');
 console.log('PUBLIC: deposits',dep.length,'(all exactly 0.01 SOL),withdraws',wd.length,'(all pay out 0.01 SOL gross => amount filter removes nothing)');
 const mine=dep.filter(d=>truth[d.who]),nm=mine.length;
 // FILTER 1 (amount): fixed denomination => no reduction. FILTER 2 (approved/root): deposits already in tree at withdraw time => unspent set. FILTER 3 (time): deposits before the withdrawal.
 const ent=[];let sumLog=0;
 for(const w of wd){const unspent=dep.filter(d=>d.t<=w.t).length-wd.filter(x=>x.t<w.t).length;const m=Math.max(1,unspent);ent.push(m);sumLog+=Math.log2(m)}
 const meanH=sumLog/wd.length;
 console.log('EFFECTIVE SET (unspent equal-size deposits at each withdraw): min',Math.min(...ent),'median',ent.sort((a,b)=>a-b)[ent.length>>1],'max',Math.max(...ent),'| mean min-entropy H =',meanH.toFixed(2),'bits => 2^H =',Math.pow(2,meanH).toFixed(1),'(tree capacity 2^16 is NOT the anonymity set; only live unspent notes count)');
 // ATTACKS scored on truth
 const score=(fn)=>{let h=0;for(const d of mine){const g=fn(d);if(g&&g===truth[d.who])h++}return h};
 const wdSorted=[...wd].sort((a,b)=>a.t-b.t||a.slot-b.slot);
 const fifo=score(d=>{const i=mine.indexOf(d);return wdSorted[wdSorted.findIndex(()=>true)+i]?.who});
 const used=new Set();const near=score(d=>{const c=wdSorted.map((w,i)=>({w,i})).filter(x=>!used.has(x.i)&&x.w.t>=d.t)[0];if(!c)return null;used.add(c.i);return c.w.who});
 const lifo=score(d=>{const i=mine.indexOf(d);return wdSorted[wdSorted.length-1-i]?.who});
 // rank-offset attack: k-th deposit to k-th withdraw among the N scored only
 const wMine=wdSorted.filter(w=>Object.values(truth).includes(w.who));
 const fifoScored=score(d=>wMine[mine.indexOf(d)]?.who);
 const p=1/nm;
 for(const [name,h] of [['FIFO temporal match (global rank)',fifo],['FIFO temporal match (scored set rank)',fifoScored],['nearest-withdraw-after-deposit (greedy)',near],['LIFO',lifo]])
  console.log('ATTACK',name.padEnd(40),h+'/'+nm,'=',(100*h/nm).toFixed(1)+'%','| chance',(100*p).toFixed(1)+'% | binomial P[X>=hits | chance]=',binomTail(nm,p,h).toFixed(3));
 const nfp=new Set(wd.map(w=>w.fp)).size;console.log('FEE PAYERS on withdraws:',nfp,'distinct relayers; withdraw recipients funded only by pool program');
 // funding cluster of depositors: who funded each depositor? (earliest tx)
 const funders={};for(const d of mine){const ss=await rpc('getSignaturesForAddress',[d.who,{limit:20}]);const first=ss[ss.length-1];const t=await tx(first.signature);const f=t.transaction.message.accountKeys[0].pubkey;funders[f]=(funders[f]||0)+1}
 console.log('FUNDING CLUSTER of the',nm,'scored depositors (funder -> count):',JSON.stringify(funders),'=> decoys are linkable as ONE cluster (test-only); real decoys must come from independent funders');
 fs.writeFileSync('/tmp/analyst-cache.json',JSON.stringify(cache));
 fs.writeFileSync(W+'/'+DIR+'-analyst2-result.json',JSON.stringify({n:nm,pool_deposits:dep.length,withdraws:wd.length,meanH,fifo,fifoScored,near,lifo,p_fifo:binomTail(nm,p,fifo),p_near:binomTail(nm,p,near),funders},null,1));
})();
