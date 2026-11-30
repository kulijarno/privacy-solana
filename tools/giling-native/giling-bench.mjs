// Benchmark collector: reads measured result files only (no invented numbers). CLI: node giling-bench.mjs  (prints JSON)
import fs from 'fs';
const D='/downloads/giling/',W='/downloads/privacy-solana-work/';
const rd=(f)=>{try{return fs.readFileSync(f,'utf8')}catch(e){return null}};
const js=(f)=>{try{return JSON.parse(rd(f))}catch(e){return null}};
const dt=(f)=>{try{return fs.statSync(f).mtime.toISOString().slice(0,16).replace('T',' ')+' UTC'}catch(e){return 'n/a'}};
export function collect(){
 const S=[];const e2e=js(W+'giling-e2e-result.json'),sp=js(D+'v2-split-result.json');
 if(e2e){S.push({title:'Transaction cost (devnet, measured '+dt(W+'giling-e2e-result.json')+')',rows:Object.entries(e2e).map(([k,v])=>[k,`${v.sz} bytes, ${v.cu.toLocaleString()} compute units`])})}
 if(sp){const cu=sp.steps.map(x=>x.cu).concat(sp.withdraws.map(x=>x.cu));const pr=sp.steps.map(x=>x.prove_ms).concat(sp.withdraws.map(x=>x.prove_ms));
  S.push({title:'Re-split and exit run (devnet, 1 deposit, 6 splits, 7 exits, '+dt(D+'v2-split-result.json')+')',rows:[['compute units per tx (min-max)',Math.min(...cu).toLocaleString()+' - '+Math.max(...cu).toLocaleString()],['tx size','1084 bytes'],['native proving time per tx (min-max)',Math.min(...pr)+' - '+Math.max(...pr)+' ms'],['fixed fee per tx','0.003 SOL (3,000,000 lamports)'],['net per exit',sp.withdraws.map(w=>Number(w.net_expected)/1e9).join(', ')+' SOL (grain minus fee; equal within a grain size)'],['recipient balances equal expected',sp.withdraws.every(w=>String(w.recipient_balance)===w.net_expected)?'yes, all '+sp.withdraws.length:'NO']]})}
 const adv=[['adv3',D+'giling-adv3-result.txt','Grains, 34 exits'],['adv4',D+'giling-adv4-result.txt','100 users, one funding root'],['adv5',D+'giling-adv5-result.txt','90 users, 2 independent funding clusters + 6 shared relayers']];
 for(const [k,f,l] of adv){const t=rd(f);if(t)S.push({title:`Adversary run ${k}: ${l} (${dt(f)})`,rows:t.split('\n').filter(x=>x.trim()).slice(0,14).map(x=>{const i=x.indexOf(':');return i>0&&i<70?[x.slice(0,i),x.slice(i+1).trim()]:['',x]})})}
 const sim=js(D+'v2_sim_result.json');if(sim)S.push({title:'Simulation of the exit scheduler (synthetic background, '+dt(D+'v2_sim_result.json')+')',rows:Object.entries(sim).map(([k,v])=>[k.replace('|',' / '),(v[0]*100).toFixed(1)+'% guess rate (+-'+(v[1]*100).toFixed(1)+')']),note:'Simulated flow with 1000 trials per row and an adversary that knows the traffic law. Theory floor 0.98%. This is a model, not devnet.'});
 return {generated:new Date().toISOString(),sections:S,
  caveats:['Devnet only, test funds, not audited, single-party proving setup.','Adversary numbers come from our own test traffic (self-generated users); they are not real independent users. Most runs share one funding root.','Guess probability is the mean probability a timing adversary puts on the true deposit; random guessing is 1/number of deposits.','Timing results are degraded where exits were re-timed after sandbox restarts (stated in each run file).','Not tested: network-level adversary, colluding relayers, recipient behavior after exit, a real LP bridge.'],
  reproduce:'node giling-bench.mjs (reads the result files). To regenerate raw data: node giling-v2-split.mjs (cost run), node giling-adv5.mjs then python3 /downloads/giling/v2_score.py (adversary run), python3 /downloads/giling/v2_sim.py (simulation).'}}
if(process.argv[1]&&process.argv[1].endsWith('giling-bench.mjs'))console.log(JSON.stringify(collect(),null,1));
