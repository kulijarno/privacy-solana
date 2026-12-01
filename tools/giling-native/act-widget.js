(function(){
const $=id=>document.getElementById(id);const stage=$('stage'),sp=$('sendPanel');if(!stage||!sp)return;
const css=`
#actPanel{margin:10px 0 14px}
#actPanel .ap-grid{display:grid;grid-template-columns:1.4fr 1fr;gap:12px}
@media(max-width:700px){#actPanel .ap-grid{grid-template-columns:1fr}}
.ap-box{border:1px solid #2a2a2a;background:#0a0a0a;padding:12px 14px;min-width:0}
.ap-lbl{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#9a9a9a;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ap-badge{margin-left:auto;font-size:12px;font-weight:700;padding:2px 10px;border:1px solid #fff;letter-spacing:.1em}
.ap-badge.busy{background:#fff;color:#000}.ap-badge.quiet{border-color:#666;color:#999}
.ap-stars{display:flex;gap:6px;margin:8px 0 2px}
.ap-stars i{width:5px;height:5px;border-radius:50%;background:#fff;opacity:.2;animation:apTw var(--tw,1.5s) ease-in-out infinite}
@keyframes apTw{0%,100%{opacity:.15;transform:scale(.7)}50%{opacity:1;transform:scale(1.5)}}
#apEcg{width:100%;height:84px;display:block;background:#050505;border:1px solid #1d1d1d;margin-top:8px}
.ap-nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-top:10px}
.ap-n b{display:block;font-size:16px}.ap-n span{font-size:11px;color:#9a9a9a;line-height:1.4}
.ap-src{font-size:11px;color:#777;margin-top:8px;line-height:1.5}
.ap-honest{font-size:12px;color:#cfcfcf;border-left:3px solid #666;padding:6px 10px;margin-top:8px;line-height:1.5}
.ap-big{font-size:30px;font-weight:700;margin:6px 0 2px}
.ap-gp{margin-top:8px;padding:8px 10px;border-left:3px solid #eb5757;background:#140a0a;font-size:13px;line-height:1.5}
.ap-gp.green{border-color:#6fcf97;background:#0a140d}.ap-gp.amber{border-color:#f2c94c;background:#14120a}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const p=document.createElement('div');p.id='actPanel';
p.innerHTML=`<div class="ap-grid">
<div class="ap-box"><div class="ap-lbl">Solana-wide activity <span class="ap-badge" id="apBadge">...</span></div>
<div class="ap-stars" id="apStars">${'<i></i>'.repeat(14)}</div>
<canvas id="apEcg" aria-label="Heartbeat line that beats faster when Solana is busier"></canvas>
<div class="ap-nums"><div class="ap-n"><b id="apTps">-</b><span id="apTpsS">network TPS</span></div><div class="ap-n"><b id="apDex">-</b><span id="apDexS">DEX volume, 24 h</span></div><div class="ap-n"><b id="apSol">-</b><span id="apSolS">SOL trading volume, 24 h</span></div></div>
<div class="ap-src" id="apSrc">Loading public data...</div>
<div class="ap-honest">Solana-wide activity does not make your send more private. It only shows how busy the whole network is. What hides you is independent traffic in our pool, shown on the right.</div></div>
<div class="ap-box"><div class="ap-lbl">Independent traffic in our pool (devnet)</div>
<div class="ap-big" id="apInd">-</div><div class="ap-n"><span id="apIndS">exits from funders independent of yours, last 7 days</span></div>
<div class="ap-nums"><div class="ap-n"><b id="apPd">-</b><span>deposits, 24 h</span></div><div class="ap-n"><b id="apPe">-</b><span>exits, 24 h</span></div><div class="ap-n"><b id="apPi">-</b><span>in-pool payments, 24 h</span></div></div>
<div class="ap-gp" id="apGp">Enter an amount below to see your guess probability.</div>
<div class="ap-src">Guess probability = the chance an observer can pick your send out. Lower is better. Most traffic here is our own test traffic, so it stays red.</div></div></div>`;
sp.querySelector('h2').after(p);
// ---- ECG ----
const cv=$('apEcg'),ctx=cv.getContext('2d');let W=300,H=84,buf=[];const SPEED=70;
function size(){const r=cv.getBoundingClientRect();const d=Math.min(2,window.devicePixelRatio||1);W=Math.max(120,Math.round(r.width));cv.width=W*d;cv.height=H*d;ctx.setTransform(d,0,0,d,0,0);const o=buf;buf=new Array(W).fill(0);for(let i=0;i<Math.min(W,o.length);i++)buf[W-1-i]=o[o.length-1-i]}
size();window.addEventListener('resize',size);
const g=(x,c,w)=>Math.exp(-0.5*((x-c)/w)**2);
const ecg=x=>0.13*g(x,.17,.03)-0.14*g(x,.30,.02)+1.0*g(x,.335,.022)-0.28*g(x,.375,.022)+0.26*g(x,.62,.055);
const S={bpm:62,amp:.6,tb:62,ta:.6,ratio:1,state:'normal',phase:0,ok:false};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function target(r){S.tb=clamp(62+(r-1)*160,36,150);S.ta=clamp(.25+(r-.5)*1.0,.2,1)}
let last=performance.now(),acc=0;const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
function advance(dt){const k=1-Math.exp(-dt/3);S.bpm+=(S.tb-S.bpm)*k;S.amp+=(S.ta-S.amp)*k;acc+=SPEED*dt;let n=Math.floor(acc);acc-=n;while(n-->0){S.phase=(S.phase+(S.bpm/60)/SPEED)%1;buf.push(ecg(S.phase)*S.amp+(Math.random()-.5)*.015);buf.shift()}}
function frame(now){const dt=Math.min(.5,(now-last)/1000);last=now;advance(dt);draw();requestAnimationFrame(frame)}
function draw(){ ctx.clearRect(0,0,W,H);ctx.strokeStyle='#1c1c1c';ctx.lineWidth=1;for(let x=0;x<W;x+=20){ctx.beginPath();ctx.moveTo(x+.5,0);ctx.lineTo(x+.5,H);ctx.stroke()}
 const mid=H*.68,sc=H*.6;ctx.lineWidth=2;ctx.lineJoin='round';for(let i=1;i<W;i++){const a=i/W;ctx.strokeStyle='rgba(255,255,255,'+(0.3+a*0.7)+')';ctx.beginPath();ctx.moveTo(i-1,mid-buf[i-1]*sc);ctx.lineTo(i,mid-buf[i]*sc);ctx.stroke()}
 ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(W-1,mid-buf[W-1]*sc,3,0,7);ctx.fill();
 ctx.fillStyle='#888';ctx.font='11px monospace';ctx.fillText(Math.round(S.bpm)+' beats/min',8,14);
 }
if(reduce){for(let i=0;i<W;i++)buf[i]=ecg(((i/W)*3)%1)*.6}else requestAnimationFrame(frame);
// ---- data ----
const fmtUsd=v=>v>=1e9?'$'+(v/1e9).toFixed(2)+'B':v>=1e6?'$'+(v/1e6).toFixed(0)+'M':'$'+Math.round(v).toLocaleString();
const fmtPct=v=>(v>=0?'+':'')+(Math.round(v*10)/10)+'%';
let lastOk=0;
function apply(d){const s=d.solana||{};if(s.tps){const t=s.tps;S.ratio=t.ratio;S.state=t.state;target(t.ratio);$('apTps').textContent=t.now.toLocaleString();$('apTpsS').textContent='non-vote TPS now (typical '+t.median_6h.toLocaleString()+')';
  const b=$('apBadge');b.textContent=t.state.toUpperCase();b.className='ap-badge '+t.state;$('apStars').style.setProperty('--tw',t.state==='busy'?'.7s':t.state==='quiet'?'3s':'1.5s');
  $('apBadge').title=Math.round((t.ratio-1)*100)+'% vs its median of the last 6 hours'}
 if(s.dex){$('apDex').textContent=fmtUsd(s.dex.usd_24h);$('apDexS').textContent='DEX volume on Solana, 24 h ('+fmtPct(s.dex.change_1d_pct)+' vs the day before)'}
 if(s.sol){$('apSol').textContent=fmtUsd(s.sol.usd_24h_vol);$('apSolS').textContent='SOL trading volume, 24 h ('+fmtPct(s.sol.change_24h_pct)+' price)'}
 const p=d.pool||{};if(p.last_24h){$('apInd').textContent=p.independent_exits_7d;$('apIndS').textContent='exits from funders independent of yours, last 7 days ('+p.independent_exits_24h+' in the last 24 h)';$('apPd').textContent=p.last_24h.deposits;$('apPe').textContent=p.last_24h.exits;$('apPi').textContent=p.last_24h.inpool_txs}
 lastOk=Date.now();paintSrc(d)}
let lastD=null;function paintSrc(d){d=d||lastD;lastD=d;if(!d)return;const s=d.solana||{};const age=Math.round((Date.now()-lastOk)/1000);const err=s.unavailable||(s.sources&&(s.sources.tps_error||s.sources.dex_error||s.sources.sol_error));
 $('apSrc').textContent='Sources: Solana mainnet RPC getRecentPerformanceSamples, DefiLlama DEX volume, CoinGecko SOL volume. Updated '+age+' s ago.'+(err||s.tps_stale||s.dex_stale||s.sol_stale?' Some data is stale or unavailable right now.':'')}
let delay=45000,timer=null;
async function poll(){try{const r=await fetch('/api/activity');if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();if(d.solana&&d.solana.unavailable)throw new Error('sources unavailable');apply(d);delay=45000}catch(e){delay=Math.min(300000,delay*2);$('apSrc').textContent='Live data is unavailable right now (retrying in '+Math.round(delay/1000)+' s). '+String(e.message||'');}
 clearTimeout(timer);timer=setTimeout(poll,delay)}
setInterval(()=>paintSrc(),5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastOk>60000){clearTimeout(timer);poll()}});
poll();
// ---- guess probability from the live quote ----
const pv=$('psPreview');function gp(){const t=pv&&pv.innerText||'';const m=t.match(/Guess probability (?:is )?(\d+(?:\.\d+)?)%/);const e=$('apGp');if(!m){e.className='ap-gp';e.textContent='Enter an amount below to see your guess probability.';return}
 const v=+m[1];const c=/\(green\)/i.test(t)?'green':/\(amber|yellow\)/i.test(t)?'amber':v<=20?'green':v<=50?'amber':'';e.className='ap-gp '+c;e.textContent='Your guess probability right now: '+v+'%'+(v>=90?' (red). Not hidden: almost all traffic is ours.':v>50?' (red).':v>20?' (amber).':' (green).')}
if(pv)new MutationObserver(gp).observe(pv,{childList:true,characterData:true,subtree:true});
window.__act={apply,S,poll,ecg,buf:()=>buf,sim:(sec)=>{for(let t=0;t<sec;t+=1/60)advance(1/60);draw()}};
})();
