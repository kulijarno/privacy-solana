// analyst3: link sender wallet -> recipient wallet. Attackers use ONLY public chain data (slots/times/accounts/tx fields). Ground truth (events.jsonl i -> D_i,S_i) is used ONLY to score.
const fs=require('fs');const {Keypair}=require('@solana/web3.js');const W='/downloads/privacy-solana-work/';process.chdir(W);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function rpc(m,p){for(let a=0;a<8;a++){const r=await fetch('https://api.devnet.solana.com',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p})});if(r.status==429){await sleep(1500*(a+1));continue}const j=await r.json();if(j.result)return j.result;await sleep(700)}}
const CF='/tmp/a4-cache.json';const cache=fs.existsSync(CF)?JSON.parse(fs.readFileSync(CF)):{};
async function tx(s){if(cache[s])return cache[s];await sleep(200);const t=await rpc('getTransaction',[s,{encoding:'json',maxSupportedTransactionVersion:0}]);if(t){cache[s]=t;fs.writeFileSync(CF,JSON.stringify(cache))}return t}
const pub=f=>Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(f)))).publicKey.toBase58();
function wilson(k,n){if(!n)return[0,0];const z=1.96,p=k/n,d=1+z*z/n,c=p+z*z/(2*n),h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n));return[(c-h)/d,(c+h)/d]}
const ev=fs.readFileSync('v7/events.jsonl','utf8').trim().split('\n').map(JSON.parse);
const deps=ev.filter(e=>e.ev=='deposit'),wds=ev.filter(e=>e.ev=='withdraw');
(async()=>{
 for(const e of [...deps,...wds]){const t=await tx(e.sig);e.slot=t.slot;e.bt=t.blockTime;e.tx=t}
 // public view
 const D=deps.map(d=>({i:d.i,slot:d.slot,bt:d.bt,payer:d.tx.transaction.message.accountKeys[0]}));
 const gap=(()=>{const g=[];for(let k=1;k<D.length;k++)g.push(D[k].bt-D[k-1].bt);g.sort((a,b)=>a-b);return g[g.length>>1]||2})();
 const Wd=wds.map(w=>{const k=w.tx.transaction.message.accountKeys;const m=w.tx.transaction.message;return{i:w.i,slot:w.slot,bt:w.bt,rel:w.rel,payer:k[0],ixn:m.instructions.length}});
 const R={n:Wd.length};const modes=['random','fifo','lifo','nearest-expected-delay','policy-aware-window'];let winSum=0,winChance=0;const cfg0=JSON.parse(fs.readFileSync('v7/config.json'));
 const hits={},chanceP={},chanceL={};modes.forEach(m=>hits[m]=0);let cp=0,cl=0;const assigned={fifo:new Set(),lifo:new Set(),near:new Set()};
 const live=new Set();let di=0;const evs=[...deps.map(d=>({k:'d',slot:d.slot,i:+d.i,o:d})),...wds.map(w=>({k:'w',slot:w.slot,i:+w.i,o:w}))].sort((a,b)=>a.slot-b.slot||(a.k=='d'?-1:1));
 const exp=50*gap;let sizes=[],pubSizes=[];const seen=[];const depBt={};deps.forEach(d=>depBt[d.i]=d.bt);
 for(const e of evs){
  if(e.k=='d'){live.add(e.i);seen.push(e.i);continue}
  const cand=seen.slice(),L=[...live];cp+=1/cand.length;cl+=1/L.length;sizes.push(L.length);pubSizes.push(cand.length);
  const pick={random:cand[Math.floor(Math.random()*cand.length)]};
  const un=a=>cand.filter(c=>!a.has(c));
  let u=un(assigned.fifo);pick.fifo=u.length?u[0]:cand[0];assigned.fifo.add(pick.fifo);
  u=un(assigned.lifo);pick.lifo=u.length?u[u.length-1]:cand[0];assigned.lifo.add(pick.lifo);
  u=un(assigned.near);const age=c=>e.o.bt-depBt[c];pick['nearest-expected-delay']=(u.length?u:cand).sort((a,b)=>Math.abs(age(a)-exp)-Math.abs(age(b)-exp))[0];assigned.near.add(pick['nearest-expected-delay']);
  {const ci=cand.length;const w=cand.filter((c,ix)=>{const d=ci-ix;return d>=cfg0.delay_steps_min&&d<=cfg0.delay_steps_max+0});const ww=w.length?w:cand;pick['policy-aware-window']=ww[Math.floor(Math.random()*ww.length)];winSum+=ww.length;winChance+=(ww.includes(e.i)?1:0)/ww.length}
  for(const m of modes)if(pick[m]===e.i)hits[m]++;
  live.delete(e.i);
 }
 const n=Wd.length;R.mean_live_set=+(sizes.reduce((a,b)=>a+b,0)/n).toFixed(1);R.min_live_set=Math.min(...sizes);R.mean_public_candidates=+(pubSizes.reduce((a,b)=>a+b,0)/n).toFixed(1);
 R.chance_vs_live=+(cl/n).toFixed(3);R.chance_vs_public=+(cp/n).toFixed(3);R.attacks={};R.policy_window_mean_size=+(winSum/n).toFixed(1);R.policy_window_expected_top1=+(winChance/n).toFixed(3);
 for(const m of modes){const[lo,hi]=wilson(hits[m],n);R.attacks[m]={hits:hits[m],top1:+(hits[m]/n).toFixed(3),ci95:[+lo.toFixed(3),+hi.toFixed(3)]}}
 // amount: every recipient credit identical (denom - fee)?
 const credits=wds.map(w=>{const k=w.tx.transaction.message.accountKeys;const r=pub(`v7/S${w.i}.json`);const ix=k.indexOf(r);return w.tx.meta.postBalances[ix]-w.tx.meta.preBalances[ix]});R.amount_distinct_values=[...new Set(credits)].length;R.amount_value=credits[0];
 // relayer-ID from tx fields
 const sig=w=>{const m=w.tx.transaction.message,k=m.accountKeys;let cu=0,pr=0;for(const ix of m.instructions){if(k[ix.programIdIndex]=='ComputeBudget111111111111111111111111111111'){const B=require('bs58');const d=Buffer.from((B.decode?B:B.default).decode(ix.data));if(d[0]==2)cu=d.readUInt32LE(1);if(d[0]==3)pr=Number(d.readBigUInt64LE(1))}}return[w.tx.version,cu,pr,m.instructions.length,w.tx.meta.fee].join('|')};
 const cl2={};wds.forEach(w=>{const s=sig(w);(cl2[s]=cl2[s]||{})[w.rel]=(cl2[s][w.rel]||0)+1});let ok=0;for(const s in cl2)ok+=Math.max(...Object.values(cl2[s]));
 const rc={};wds.forEach(w=>rc[w.rel]=(rc[w.rel]||0)+1);R.relayer_id={distinct_field_signatures:Object.keys(cl2).length,accuracy:+(ok/n).toFixed(3),majority_baseline:+(Math.max(...Object.values(rc))/n).toFixed(3),relayer_counts:rc};
 // human-visible residuals
 R.human_visible={fee_payers:[...new Set(Wd.map(w=>w.payer))].length+' distinct relayer fee payers (public)',depositor_funders:'see funding section',deposits_public:true,withdraw_to_recipient_public:true,rpc_ip:'not on chain; visible to RPC provider'};
 // baseline direct
 const base=JSON.parse(fs.readFileSync('v6/baseline.json'));let bh=0;for(const b of base){const t=await tx(b.sig);const k=t.transaction.message.accountKeys;if(k[0]==b.sender&&k.includes(b.recipient))bh++}
 const[blo,bhi]=wilson(bh,base.length);R.baseline_direct={n:base.length,linked:bh,top1:bh/base.length,ci95:[+blo.toFixed(3),+bhi.toFixed(3)]};

 // FUNDING-CLUSTER ANALYST (public chain data): who funded each depositor, were depositors funded by a shared multi-recipient tx, funder group sizes, amount patterns
 const fe=ev.filter(e=>e.ev=='fund');const byDep={};for(const f of fe){const t=await tx(f.sig);const k=t.transaction.message.accountKeys;const nTransfers=t.transaction.message.instructions.length;byDep[f.i]={funder:k[0],tx:f.sig,instr:nTransfers,amt:f.amt}}
 const groups={};Object.values(byDep).forEach(v=>groups[v.funder]=(groups[v.funder]||0)+1);const gs=Object.values(groups);
 const fanout=Object.values(byDep).filter(v=>v.instr>1).length;const amts=Object.values(byDep).map(v=>v.amt);
 R.funding={depositors_with_funding_tx:Object.keys(byDep).length,distinct_funders:gs.length,depositors_per_funder_mean:+(gs.reduce((a,b)=>a+b,0)/gs.length).toFixed(1),depositors_per_funder_max:Math.max(...gs),multi_recipient_funding_txs:fanout,distinct_funding_amounts:[...new Set(amts)].length,
  link_value:'funding tells the attacker which depositors share a funder (cluster) but recipients are unfunded stealth wallets first credited by the pool, so funding cannot pair a depositor with a recipient; its effect is on depositor privacy only (who the senders are)',v6_comparison:'v6: 80 depositors funded by 1 wallet in 8 txs of 10 transfers each (clusters of 10 visible in one tx)'};
 R.params=JSON.parse(fs.readFileSync('v7/config.json'));R.step_gap_s=gap;
 fs.writeFileSync('v7/results.json',JSON.stringify(R,null,1));console.log(JSON.stringify(R,null,1));
})();
