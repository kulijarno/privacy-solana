import assert from 'node:assert';
import * as G from './giling-planner.mjs';
const flat = Array(24).fill(1);
const prof = { rates: {1:70, 10:210, 100:420, 500:700}, diurnal: flat, tz0: 0 }; // 1,400 SOL/h total; 5/15/30/50% by volume... see below
// rates above are SOL/h per denom: 1:70 (5%), 10:210 (15%), 100:420 (30%), 500:700 (50%)
const near = (a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<=t,`${a} vs ${b}`);
// V1: required wait for 1% at 1,400 SOL/h: 99,000/1,400 = 70.714 h
near(G.requiredWait(1000, prof, 0.01), 99000/1400, 1e-6);
// V2: mirrored plan for 1,000 SOL
const pl = G.mirrorPlan(1000, prof);
assert.deepStrictEqual(pl.plan, {1:50,10:15,100:3,500:1}); near(pl.dust,0);
// V3: fee 0.006/exit + 0.35%: 69 exits -> 0.414 + 3.5 = 3.914
near(G.feeLine(pl,1000,0.006,0.0035).total, 3.914, 1e-9);
// V4: cap 24 h -> P = 1000/(1000+33,600) = 0.028902
near(G.achievableP(1000,prof,24), 1000/34600, 1e-9);
// V5: thin traffic 20 SOL/h, cap 72 h: B=1,440 -> P=0.409, red
const thin = { rates:{1:1,10:3,100:6,500:10}, diurnal: flat, tz0:0 };
const q = G.quote({V:1000, prof:thin, maxWait:72});
near(q.boundP, 1000/(1000+1440), 1e-9); assert.strictEqual(q.status,'red'); console.log(q.message);
// V6: diurnal profile: window start matters, daily total equals mean*24
const di = Array.from({length:24},(_,h)=>1+0.6*Math.cos(2*Math.PI*(h-14)/24));
const pd = { rates:prof.rates, diurnal: di, tz0:0 };
near(G.backgroundVolume(pd,24,0), 1400*24, 1e-6);
assert.ok(G.backgroundVolume(pd,6,2) < G.backgroundVolume(pd,6,11)); // trough vs peak
// V7: rounding: V=1,337 SOL leaves dust 0 and sums exactly
const p2 = G.mirrorPlan(1337, prof); near(Object.entries(p2.plan).reduce((a,[d,n])=>a+d*n,0)+p2.dust, 1337, 1e-9);
// V8: schedule follows profile (statistical): with diurnal, more grains in busy hours
let busy=0, tot=0; const rng=(()=>{let s=12345;return()=>(s=(s*1664525+1013904223)%4294967296)/4294967296;})();
for(let i=0;i<300;i++){ for(const g of G.scheduleTimes(G.mirrorPlan(1000,prof), pd, 72, 0, rng)){ tot++; const h=((g.t%24)+24)%24; if(di[Math.floor(h)]>=1) busy++; } }
assert.ok(busy/tot>0.6, `busy share ${busy/tot}`);
// V9: zero traffic
assert.strictEqual(G.requiredWait(1000,{rates:{1:0},diurnal:flat,tz0:0},0.01), Infinity);
// V10: LCB helper
near(G.rateLCB(100,10,1.64),(100-16.4)/10,1e-9);
console.log('all tests passed'); console.log(JSON.stringify(G.quote({V:1000,prof}),null,1));
