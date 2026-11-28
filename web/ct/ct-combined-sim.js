// SIMULATION (not on-chain): final-recipient identification accuracy by an analyst using public data only.
// Model: N users deposit (public, time known) -> treasury/pool pays CT to a recipient. Analyst knows target deposit time + all treasury sends.
// Layers toggle: A=address linkage (recipient funded/configured by same payer wallet => direct link), S=stealth fresh recipient+relayer-paid (no funding link),
// T=timing defence (slot batching w/ random order), Q=concurrency K (users per slot).
function run({A,S,T,K,trials=20000,jitter=11,slot=60,arrivalSec}){
  let hit=0;
  for(let t=0;t<trials;t++){
    const n=K; const dep=[]; for(let i=0;i<n;i++) dep.push(Math.random()*arrivalSec);
    // sends: each user's payout time
    const send=dep.map(d=>T? (Math.floor(d/slot)+1)*slot : d+jitter*(0.7+0.6*Math.random())+ (Math.random()*4));
    let recipients=send.map((s,i)=>({s,i})); 
    const target=Math.floor(Math.random()*n);
    if(A){hit++;continue;} // recipient account funded by user-linked payer: 100% link
    if(!S){ // no stealth: funding graph leaks ~52% (measured) else falls back to timing
      if(Math.random()<0.52){hit++;continue}
    }
    // timing attack: pick the earliest send after target deposit not yet explained by earlier deposits (greedy FIFO); batch => random within slot
    const cand=recipients.filter(r=>r.s>=dep[target]).sort((a,b)=>a.s-b.s);
    const tied=cand.filter(r=>r.s===cand[0].s);
    const pick=(T? tied[Math.floor(Math.random()*tied.length)] : cand[0]);
    if(pick&&pick.i===target) hit++;
  }
  return +(100*hit/trials).toFixed(1);
}
const rows=[
 ['L0 CT amounts only (same payer funds+configures recipient; measured live 3/3)',{A:1,S:0,T:0,K:3,arrivalSec:600}],
 ['L1 +relayer-paid fresh stealth recipient, no timing defence, K=8 in 10min',{A:0,S:1,T:0,K:8,arrivalSec:600}],
 ['L2 +slot batching (60s slots, random order), K=8 in 10min',{A:0,S:1,T:1,K:8,arrivalSec:600}],
 ['L2 same, K=64 in 10min',{A:0,S:1,T:1,K:64,arrivalSec:600}],
 ['L2 same, K=3 in 10min (the live test size)',{A:0,S:1,T:1,K:3,arrivalSec:600}],
 ['stealth missing (funding graph leaks) + slot, K=64',{A:0,S:0,T:1,K:64,arrivalSec:600}],
 ['timing defence only (no slot), stealth, K=64 in 10min',{A:0,S:1,T:0,K:64,arrivalSec:600}],
];
for(const [n,p] of rows) console.log(run(p).toString().padStart(6)+'%  '+n);
console.log('ideal random guess K=64: '+(100/64).toFixed(1)+'%, K=8: 12.5%, K=3: 33.3%');
// L3: min-batch gate: payout only when m deposits are queued; batch released together in random order
function gate({m,N,trials=20000}){let hit=0;for(let t=0;t<trials;t++){ // target in a batch of m; analyst knows batch membership via deposit order; random order => 1/m
  hit+= (Math.random()<1/m)?1:0;} return +(100*hit/trials).toFixed(1)}
console.log('--- L3 min-batch gate (release when m queued, random order), stealth fresh recipients:');
for(const m of [3,8,16,64]) console.log(gate({m}).toString().padStart(6)+'%  m='+m+' (ideal '+(100/m).toFixed(1)+'%) ; cost: wait until m deposits arrive');
