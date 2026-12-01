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

#actPanel .ap-live{margin-left:auto;font-size:11px;letter-spacing:.08em;display:flex;align-items:center;gap:6px;color:#6fcf97}
#actPanel .ap-live i{width:8px;height:8px;border-radius:50%;background:#6fcf97;animation:apPulse 1.2s ease-in-out infinite}
@keyframes apPulse{0%,100%{opacity:.35;transform:scale(.8)}50%{opacity:1;transform:scale(1.25)}}
#actPanel .ap-live.stale{color:#eb5757}#actPanel .ap-live.stale i{background:#eb5757;animation:none}
#actPanel.stale .ap-main .num{opacity:.35;text-decoration:line-through}
.ap-main{margin-bottom:12px}
.ap-hero{display:grid;grid-template-columns:1.3fr 1fr;gap:12px;margin-top:8px}
@media(max-width:700px){.ap-hero{grid-template-columns:1fr}}
.ap-hero .big{font-size:56px;font-weight:700;line-height:1}
.ap-hero .cap{font-size:12px;color:#bdbdbd;margin-top:4px;line-height:1.4}
.ap-row{display:flex;gap:16px;margin-top:10px;flex-wrap:wrap}.ap-row div{min-width:70px}.ap-row b{font-size:20px;display:block}.ap-row span{font-size:11px;color:#9a9a9a}
.ap-wait{border:1px dashed #444;padding:8px 10px}.ap-wait b{font-size:30px}
details.ap-sol{margin-top:6px;border:1px solid #222;background:#080808}details.ap-sol>summary{cursor:pointer;padding:9px 12px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#9a9a9a}
details.ap-sol .ap-box{border:0;border-top:1px solid #222}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const p=document.createElement('div');p.id='actPanel';
p.innerHTML=`<div class="ap-box ap-main"><div class="ap-lbl">People in our pool, live (devnet) <span class="ap-live" id="apLive"><i></i><span id="apLiveT">connecting...</span></span></div>
<div class="ap-hero"><div><div class="big num" id="apAct">-</div><div class="cap">active people in the last hour (distinct funding sources, not transactions)</div>
<div class="ap-row"><div><b class="num" id="apA15">-</b><span>last 15 min</span></div><div><b class="num" id="apA1">-</b><span>last 1 h</span></div><div><b class="num" id="apA24">-</b><span>last 24 h</span></div><div><b class="num" id="apIndY">-</b><span>independent of you (1 h)</span></div></div></div>
<div class="ap-wait"><div class="ap-lbl">Waiting now</div><b class="num" id="apW">-</b> <span class="cap" id="apWS">people with queued sends</span><div class="cap" id="apWP"></div></div></div>
<div class="ap-gp" id="apGpLive">Waiting for live data...</div>
<div class="ap-gp" id="apGp" style="margin-top:6px">Enter an amount below to see the guess probability of your own quote.</div>
<div class="ap-src" id="apScope">Counts only: no recipient, amount or address is ever shown. Our own test wallets count as one actor. More independent people means a lower guess probability.</div></div>
<details class="ap-sol" id="apSolD"><summary>Solana-wide activity (context only, does not make your send more private)</summary><div class="ap-box" id="apSolBox"><div class="ap-lbl">Solana-wide activity <span class="ap-badge" id="apBadge">...</span></div>
<div class="ap-stars" id="apStars">${'<i></i>'.repeat(14)}</div>
<canvas id="apEcg" aria-label="Heartbeat line that beats faster when Solana is busier"></canvas>
<div class="ap-nums"><div class="ap-n"><b id="apTps">-</b><span id="apTpsS">network TPS</span></div><div class="ap-n"><b id="apDex">-</b><span id="apDexS">DEX volume, 24 h</span></div><div class="ap-n"><b id="apSol">-</b><span id="apSolS">SOL trading volume, 24 h</span></div></div>
<div class="ap-src" id="apSrc">Loading public data...</div>
<div class="ap-honest">Solana-wide activity does not make your send more private. It only shows how busy the whole network is. What hides you is independent traffic in our pool, shown on the right.</div></div>
</details>`;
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
  lastOk=Date.now();paintSrc(d)}
let lastD=null;function paintSrc(d){d=d||lastD;lastD=d;if(!d)return;const s=d.solana||{};const age=Math.round((Date.now()-lastOk)/1000);const err=s.unavailable||(s.sources&&(s.sources.tps_error||s.sources.dex_error||s.sources.sol_error));
 $('apSrc').textContent='Sources: Solana mainnet RPC getRecentPerformanceSamples, DefiLlama DEX volume, CoinGecko SOL volume. Updated '+age+' s ago.'+(err||s.tps_stale||s.dex_stale||s.sol_stale?' Some data is stale or unavailable right now.':'')}
let delay=45000,timer=null;
async function poll(){try{const r=await fetch('/api/activity');if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();if(d.solana&&d.solana.unavailable)throw new Error('sources unavailable');apply(d);delay=45000}catch(e){delay=Math.min(300000,delay*2);$('apSrc').textContent='Live data is unavailable right now (retrying in '+Math.round(delay/1000)+' s). '+String(e.message||'');}
 clearTimeout(timer);timer=setTimeout(poll,delay)}
setInterval(()=>paintSrc(),5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastOk>60000){clearTimeout(timer);poll()}});
poll();
$('apSolD').addEventListener('toggle',()=>{if($('apSolD').open)size()});
// ---- guess probability from the live quote ----
const pv=$('psPreview');function gp(){const t=pv&&pv.innerText||'';const m=t.match(/Guess probability (?:is )?(\d+(?:\.\d+)?)%/);const e=$('apGp');if(!m){e.className='ap-gp';e.textContent='Enter an amount below to see your guess probability.';return}
 const v=+m[1];const c=/\(green\)/i.test(t)?'green':/\(amber|yellow\)/i.test(t)?'amber':v<=20?'green':v<=50?'amber':'';e.className='ap-gp '+c;e.textContent='Your guess probability right now: '+v+'%'+(v>=90?' (red). Not hidden: almost all traffic is ours.':v>50?' (red).':v>20?' (amber).':' (green).')}
if(pv)new MutationObserver(gp).observe(pv,{childList:true,characterData:true,subtree:true});

// ---- live pool feed (SSE push, 3 s polling fallback) ----
let cur=null,lastMsg=0,es=null,fb=null,lastKey='';
const sidv=()=>{try{return localStorage.gsid||''}catch(e){return ''}};
const payer=()=>{try{const k=window.phantom&&window.phantom.solana&&window.phantom.solana.publicKey;return k?String(k.toBase58?k.toBase58():k):''}catch(e){return ''}};
const q=()=>'sid='+encodeURIComponent(sidv())+(payer()?'&payer='+encodeURIComponent(payer()):'');
function paintLive(d){cur=d;window.__poolCur=d;window.__poolAt=Date.now();lastMsg=Date.now();const w=d.windows,g=d.guess,k=d.waiting;
 $('apAct').textContent=w.h1.actors;$('apA15').textContent=w.m15.actors;$('apA1').textContent=w.h1.actors;$('apA24').textContent=w.h24.actors;$('apIndY').textContent=w.h1.independent_of_you;
 $('apW').textContent=k.users;$('apWS').textContent=(k.users===1?'person':'people')+' with queued sends';$('apWP').textContent=k.parts+' queued payment'+(k.parts===1?'':'s')+' in total, '+k.independent_users+' not yours. Timing only, no recipients or amounts.';
 const pc=Math.round(g.P*1000)/10;const cls=g.P<=0.01?'green':g.P<=0.1?'amber':'';const gp=$('apGpLive');gp.className='ap-gp '+cls;
 gp.textContent='Guess probability from live counts: '+pc+'% (V/(V+B), V = your send as 1, B = '+g.B+' independent '+(g.B===1?'person':'people')+' active in the last hour). '+(g.more_for_10pct>0?g.more_for_10pct+' more independent people needed to reach 10%':'10% reached')+(g.more_for_1pct>0?', '+g.more_for_1pct+' more for 1%.':', 1% reached.')+(g.P>=0.9?' Not hidden: almost all traffic is ours.':'')+' Simplified: equal-size sends assumed.';
 const u=w.h1.unresolved_txs+w.h24.unresolved_txs;$('apScope').textContent='Counts only: no recipient, amount or address is ever shown. Our own test wallets count as one actor. More independent people means a lower guess probability.'+(w.h24.unresolved_txs?' '+w.h24.unresolved_txs+' older transaction(s) still being traced and not counted yet.':'')}
function liveTick(){const L2=$('apLive'),T=$('apLiveT');const age=lastMsg?(Date.now()-lastMsg)/1000:null;const lag=cur&&cur.feed&&cur.feed.chain_reconcile_age_s!=null&&cur.feed.chain_reconcile_age_s>45;
 const stale=age===null||age>6||lag;L2.className='ap-live'+(stale?' stale':'');$('actPanel').classList.toggle('stale',!!stale&&age!==null);
 T.textContent=age===null?'connecting...':stale?(lag&&age<=6?'STALE: chain feed lagging '+cur.feed.chain_reconcile_age_s+' s':'STALE: no update for '+Math.round(age)+' s'):'LIVE, updated '+Math.floor(age)+' s ago'}
function startFallback(){if(fb)return;fb=setInterval(async()=>{if(Date.now()-lastMsg<4000)return;try{const r=await fetch('/api/pool-activity?'+q());if(r.ok)paintLive(await r.json())}catch(e){}},3000)}
function openSse(){try{if(es)es.close();lastKey=q();es=new EventSource('/api/pool-live?'+lastKey);es.onmessage=e=>{try{paintLive(JSON.parse(e.data))}catch(x){}};startFallback()}catch(e){startFallback()}}
openSse();setInterval(liveTick,500);setInterval(()=>{if(q()!==lastKey)openSse()},5000);
window.__act={stop:()=>{if(es)es.close();clearInterval(fb);fb=null},paintLive,apply,S,poll,ecg,buf:()=>buf,sim:(sec)=>{for(let t=0;t<sec;t+=1/60)advance(1/60);draw()}};
})();
