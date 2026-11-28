// SIMULATION (not on-chain): withdraw-delay policy vs Bayes-optimal timing attacker who knows the delay pdf.
// Users arrive (Poisson, diurnal rate), each withdraws after a delay. Attacker sees all deposit times and all withdraw times (no pairing) and,
// for each withdrawal, picks the unspent deposit maximizing the delay likelihood (greedy per withdrawal, Hungarian not used = weaker bound).
const MEAN=30; // mean delay minutes, equal for all policies
const pol={
 uniform:{s:()=>Math.random()*2*MEAN, f:d=>d>=0&&d<=2*MEAN?1/(2*MEAN):0},
 exp:{s:()=>-MEAN*Math.log(1-Math.random()), f:d=>d>=0?Math.exp(-d/MEAN)/MEAN:0},
 // exponential + hour-boundary crossing: withdraw time pushed to the next full hour boundary + small exp (breaks per-user minute offsets)
 exp_hourcross:{s:(t0)=>{const d=-MEAN*Math.log(1-Math.random());const t=t0+d;const nh=Math.ceil(t/60)*60;return nh-t0+(-5*Math.log(1-Math.random()))},f:null,hour:true},
};
function run(name,K,hours,trials){let hit=0,tot=0,H=0;const P=pol[name];
 for(let t=0;t<trials;t++){
  const dep=[];for(let i=0;i<K;i++){// diurnal: rate high 8-22h
   let x;do{x=Math.random()*hours*60;const hr=(x/60)%24;if(Math.random()<(hr>=8&&hr<22?1:0.25))break}while(true);dep.push(x)}
  dep.sort((a,b)=>a-b);const wd=dep.map((d,i)=>({i,w:d+P.s(d)}));
  for(const w of wd){ // candidate set: all deposits with d<=w
   const cand=dep.map((d,i)=>({d,i})).filter(c=>c.d<=w.w);
   let sc;if(P.hour){const hb=Math.floor(w.w/60);// likelihood: wait to the boundary after (d+exp) ~ prob that exp delay lands in the hour block
     sc=cand.map(c=>({i:c.i,l:Math.exp(-Math.max(0,(hb*60-c.d))/MEAN)*(1-Math.exp(-60/MEAN))}));}
   else sc=cand.map(c=>({i:c.i,l:P.f(w.w-c.d)}));
   const sum=sc.reduce((a,x)=>a+x.l,0)||1;const pr=sc.map(x=>x.l/sum);const best=sc.reduce((a,x)=>x.l>a.l?x:a,sc[0]);
   tot++;if(best.i===w.i)hit++;H+=-Math.log2(Math.max(...pr,1e-9));}}
 return {acc:+(100*hit/tot).toFixed(1),minEntropyBits:+(H/tot).toFixed(2),eff:+(Math.pow(2,H/tot)).toFixed(1)};}
for(const K of [8,24,64]){console.log('K='+K+' users over 24h, mean delay '+MEAN+'min, chance='+(100/K).toFixed(1)+'%');
 for(const n of Object.keys(pol))console.log('  ',n.padEnd(14),JSON.stringify(run(n,K,24,300)));}
console.log('--- same, 6h burst (K users inside 6h):');
for(const K of [24]){for(const n of Object.keys(pol))console.log('  ',n.padEnd(14),JSON.stringify(run(n,K,6,300)));}
