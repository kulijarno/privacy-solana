// Offline adversary analysis over real devnet events (adv-events.json from adv6.mjs). Reads public chain data only.
import fs from 'fs';
const ev=JSON.parse(fs.readFileSync('/downloads/giling/adv-events.json','utf8'));
const dp=ev.filter(e=>e.kind==='deposit'),ex=ev.filter(e=>e.kind==='exit'),ip=ev.filter(e=>e.kind==='inpool');
const FEE=3e6,out={n:ev.length,deposits:dp.length,exits:ex.length,inpool:ip.length};
out.distinct_depositors=new Set(dp.map(e=>e.payer)).size;
out.span_h=+((Math.max(...ev.map(e=>e.t))-Math.min(...ev.map(e=>e.t)))/3600).toFixed(1);
// 1 amount
out.amount_match=ex.filter(e=>dp.some(d=>d.amt-FEE===e.amt||d.amt===e.amt)).length;
// 1b: exits that equal a sum of a deposit minus split fees? check dest totals vs deposits (+-0.05 SOL)
const by={};ex.forEach(e=>{(by[e.dest]=by[e.dest]||[]).push(e)});
const tot=Object.values(by).map(a=>a.reduce((s,e)=>s+e.amt,0));
out.dest_total_matches_a_deposit=tot.filter(T=>dp.some(d=>Math.abs(d.amt-T)<=0.02e9+ (d.amt*0.0) && Math.abs(d.amt-T)<=2e7)).length;out.dests=tot.length;
// 2 timing: candidates=deposits in 1h before each exit
const W=3600;const cand=ex.map(e=>dp.filter(d=>d.t<=e.t&&e.t-d.t<W));
out.timing_1h_candidates={min:Math.min(...cand.map(c=>c.length)),median:cand.map(c=>c.length).sort((a,b)=>a-b)[cand.length>>1],zero:cand.filter(c=>c.length===0).length};
// guess probability per exit if adversary picks uniformly among distinct depositors in window
const gp=cand.map(c=>{const k=new Set(c.map(d=>d.payer)).size;return k?1/k:1});
out.guess_by_distinct_depositor_1h={mean:+(gp.reduce((a,b)=>a+b,0)/gp.length).toFixed(2),share_above_30pct:+(gp.filter(x=>x>0.3).length/gp.length).toFixed(2)};
// 3 intersection over 24h
const c24=(e)=>new Set(dp.filter(d=>d.t<=e.t&&e.t-d.t<86400).map(d=>d.payer));
let multi=0,sizes=[];for(const [dest,a] of Object.entries(by)){if(a.length<2)continue;multi++;let S=c24(a[0]);for(const e of a.slice(1)){const T=c24(e);S=new Set([...S].filter(x=>T.has(x)))}sizes.push(S.size)}
out.intersection={dests_with_2plus_exits:multi,remaining_depositor_set_sizes:sizes.sort((a,b)=>a-b)};
// distinct exit-time spread
out.exit_amount_values=[...new Set(ex.map(e=>e.amt))].length;
console.log(JSON.stringify(out,null,1));fs.writeFileSync('/downloads/giling/adv7-result.json',JSON.stringify(out,null,1));
