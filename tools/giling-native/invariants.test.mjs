import {checkInvariants} from './invariants-core.mjs';
// toy hash so the test needs no Poseidon: deterministic, order sensitive
const H=(a,b)=>(a*1000003n+b*7919n+11n)%(1n<<61n);const depth=4,zeros=[0n];for(let i=1;i<depth;i++)zeros.push(H(zeros[i-1],zeros[i-1]));
const fee=3000000n,rent=1000000n;
function build(){ // deposit 10M, deposit 20M, withdraw 5M
  const recs=[];let pool=rent;const fr=[],rt=[H(zeros[depth-1],zeros[depth-1])];let n=0;
  const ins=(l)=>{let cur=l,i=n;for(let k=0;k<depth;k++){if(i%2===0){fr[k]=cur;cur=H(cur,zeros[k])}else cur=H(fr[k],cur);i>>=1}n++;rt.push(cur)};
  const step=(pubIn,pubOut,nf0,nf1,oc0,oc1)=>{const root=rt[rt.length-1];const pre=pool;pool+=pubIn-pubOut-fee;recs.push({sig:'s'+recs.length,idx:n,root,nf0,nf1,oc0,oc1,pubIn,pubOut,poolPre:pre,poolPost:pool,recipientDelta:pubOut>0n?pubOut:null});ins(oc0);ins(oc1)};
  step(10000000n,0n,101n,102n,201n,202n);step(20000000n,0n,103n,104n,203n,204n);step(0n,5000000n,105n,106n,205n,206n);
  return {recs,pool};
}
const ctxOf=(pool)=>({rent,poolNow:pool,fee,rootAccept:4,H,zeros,depth});
let pass=0,fail=0;const ok=(name,c)=>{if(c){pass++;console.log('PASS',name)}else{fail++;console.log('FAIL',name)}};
const names=(r)=>r.violations.map(x=>x.inv);
{const {recs,pool}=build();const r=checkInvariants(recs,ctxOf(pool));ok('clean history has 0 violations',r.violations.length===0)}
{const {recs,pool}=build();recs[2].nf0=recs[0].nf1;ok('detects nullifier double spend',names(checkInvariants(recs,ctxOf(pool))).includes('nullifier-once'))}
{const {recs,pool}=build();recs[2].root=12345n;ok('detects unknown root',names(checkInvariants(recs,ctxOf(pool))).includes('root-in-history'))}
{const {recs,pool}=build();recs[0].root=recs[0].root; // stale: use first root in tx 3 after pushing 5 more leaves
 const r2=build();for(let i=0;i<3;i++){}
 const s=build();s.recs[2].root=H(zeros[depth-1],zeros[depth-1]);ok('detects stale root (initial root after 4+ newer)',names(checkInvariants(s.recs,ctxOf(s.pool))).includes('root-in-history'))}
{const {recs,pool}=build();recs[1].poolPost-=1000000n;ok('detects relayer taking more than the declared fee',names(checkInvariants(recs,ctxOf(pool-1000000n))).includes('pool-delta-and-fee'))}
{const {recs,pool}=build();ok('detects pool lamports drift (silent drain)',names(checkInvariants(recs,ctxOf(pool-1n))).includes('pool-lamports-conserved'))}
{const {recs,pool}=build();recs[2].recipientDelta=6000000n;ok('detects recipient paid wrong amount',names(checkInvariants(recs,ctxOf(pool))).includes('recipient-paid-exact'))}
{const {recs,pool}=build();recs[2].pubOut=50000000n;recs[2].poolPost=recs[2].poolPre+0n-50000000n-fee;recs[2].recipientDelta=50000000n;ok('detects withdraw larger than the pool holds',names(checkInvariants(recs,ctxOf(pool))).includes('withdraw-within-pool'))}
console.log(pass+' passed, '+fail+' failed');process.exit(fail?1:0);
