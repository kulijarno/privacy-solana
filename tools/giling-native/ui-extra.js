(function(){
const $=id=>document.getElementById(id);
const css=`
.gpx-card{border:1px solid #2a2a2a;background:#0a0a0a;padding:14px;margin:12px 0}
.gpx-top{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
.gpx-lbl{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#9a9a9a}
.gpx-bal{font-size:28px;font-weight:700;margin-top:2px}
.gpx-add{display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap}
.gpx-add input{max-width:110px;min-width:0}
.gpx-add button{font-size:14px}
.gpx-note{font-size:12px;color:#9a9a9a;margin-top:8px;line-height:1.5}
.gpx-hl{border-color:#fff}
#gpStatus{display:none;margin:12px 0;padding:12px 14px;border:1px solid #333;background:#0c0c0c;font-size:14px;line-height:1.5}
#gpStatus.busy,#gpStatus.ok,#gpStatus.err,#gpStatus.note{display:block}
#gpStatus.ok{border-color:#6fcf97}#gpStatus.err{border-color:#eb5757}
#gpStatus .gpx-row{display:flex;gap:10px;align-items:flex-start}
.gpx-spin{flex:0 0 auto;width:16px;height:16px;margin-top:3px;border:2px solid #444;border-top-color:#fff;border-radius:50%;animation:gpxspin .8s linear infinite}
@keyframes gpxspin{to{transform:rotate(360deg)}}
.gpx-bar{height:4px;background:#222;margin-top:10px;overflow:hidden}
.gpx-bar i{display:block;height:100%;background:#fff;transform-origin:left;transform:scaleX(0)}
@keyframes gpxfill{from{transform:scaleX(0)}to{transform:scaleX(.96)}}
.gpx-bar2 i{transition:transform .6s}
.gpx-sub{font-size:12px;color:#9a9a9a;margin-top:6px}
#psResult{display:none}
.gpx-warn{border-left:3px solid #eb5757;background:#140a0a;padding:10px 12px;margin-top:8px;font-size:13px;line-height:1.5}
.gpx-copyrow{display:flex;gap:8px;align-items:stretch}.gpx-copyrow input{flex:1 1 0;width:auto!important;min-width:0}.gpx-copyrow button{flex:0 0 auto;width:auto!important;padding:0 16px}
.gpx-row2{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.gpx-row2 button{font-size:13px;flex:1 1 auto;min-width:0}
.gpx-link{background:none!important;border:0!important;color:#9a9a9a!important;text-decoration:underline;font-size:12px!important;box-shadow:none!important;width:auto!important}
.gpx-hint{font-size:12px;color:#9a9a9a;margin:4px 0 8px;line-height:1.5}
@media(max-width:560px){#wbar{background:rgba(0,0,0,.92)}html,body{overflow-x:hidden}#stage,.panel{max-width:100%;box-sizing:border-box}.panel input,.panel select,.panel button{max-width:100%;box-sizing:border-box}.gpx-bal{font-size:24px}#psRecipient,#rxCode{font-size:14px}.gpx-add input{max-width:90px}}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const sp=$('sendPanel');if(!sp||!$('psRecipient'))return;
const bal0=()=>{const m=($('gpBal')&&$('gpBal').textContent||'').match(/([0-9.]+) SOL/);return m?+m[1]:0};
// ---- 1. funds card ----
const h2=sp.querySelector('h2');
const fc=document.createElement('div');fc.className='gpx-card';fc.id='fundCard';
fc.innerHTML='<div class="gpx-lbl">1 &middot; Add funds</div><div class="gpx-top"><div><div class="gpx-lbl" style="margin-top:8px">Your private balance</div><div class="gpx-bal" id="fcBal">0.000 SOL</div></div></div><div class="gpx-add"><input id="fcAmt" type="number" step="0.01" min="0.01" value="0.1" aria-label="Amount to add"><span class="gpx-note" style="margin:0">SOL</span><button id="fcBtn" class="primary" type="button">Add funds</button></div><div class="gpx-note" id="fcHint">Deposit devnet SOL into your private pool with Phantom (top right). The deposit itself is public. Funds stay in this browser. Get free devnet SOL at faucet.solana.com.</div>';
h2.after(fc);
const oldAdd=$('gpAdd');if(oldAdd){const row=oldAdd.parentElement;row.style.display='none';$('gpBal').style.display='none'}
$('fcBtn').onclick=()=>{$('gpAddAmt').value=$('fcAmt').value;$('gpAdd').click()};
function paintBal(){const b=bal0();$('fcBal').textContent=b.toFixed(3)+' SOL';$('fcHint').textContent=b>0?'Ready. Your funds stay in this browser. Add more any time, or back up the wallet below.':'Deposit devnet SOL into your private pool with Phantom (top right). The deposit itself is public. Funds stay in this browser. Get free devnet SOL at faucet.solana.com.';fc.classList.toggle('gpx-hl',b<=0)}
if($('gpBal'))new MutationObserver(paintBal).observe($('gpBal'),{childList:true,characterData:true,subtree:true});paintBal();
// ---- 2. labels ----
sp.querySelectorAll('.step').forEach(s=>{const b=s.querySelector('b');if(!b)return;const n={Recipient:['2','Who gets it'],Amount:['3','How much'],'Review and send':['4','Review and send']}[s.textContent.replace(b.textContent,'').trim()];if(n){b.textContent=n[0];s.lastChild.textContent=n[1]}});
$('psRecipient').placeholder='Receive code (gp1...) or Solana address';
const rh=document.createElement('div');rh.className='gpx-hint';rh.textContent='A receive code keeps the amount hidden. A plain address works too, but the amount is split into parts and each part is public.';$('psRecipient').parentElement.after(rh);
// ---- 3. preview cleanup (dedupe, honest red warning stays) ----
const pv=$('psPreview');let lastPv='';
function fixPreview(){const t=(pv.innerText||'').trim();if(!t||t===lastPv)return;const sent=t.split(/(?<=\.)\s+/);const seen=new Set(),main=[],warn=[];for(let s of sent){s=s.trim();if(!s)continue;const k=s.replace(/\s+/g,' ').toLowerCase();if(seen.has(k))continue;seen.add(k);if(/guess probability|no independent traffic|not hidden at all/i.test(s))warn.push(s);else main.push(s)}
 const mainTxt=main.join(' ').replace(/Fees about [0-9.]+ SOL\./g,(m,o,full)=>full.indexOf(m)===o?m:'');
 pv.innerHTML='';const a=document.createElement('div');a.textContent=mainTxt;pv.appendChild(a);if(warn.length){const w=document.createElement('div');w.className='gpx-warn';w.textContent='Privacy check: '+warn.join(' ');pv.appendChild(w)}lastPv=(pv.innerText||'').trim()}
new MutationObserver(()=>{try{fixPreview()}catch(e){}}).observe(pv,{childList:true,characterData:true,subtree:true});
// ---- 4. status card with progress ----
const stEl=document.createElement('div');stEl.id='gpStatus';$('psResult').before(stEl);
const FR=[[/No single pool note|too fragmented|Pool balance/,'Not enough in your private pool for this amount plus fees. Add funds first.'],[/Connect Phantom first/,'Connect Phantom first (top right), then try again.'],[/deposit failed/,'The deposit did not go through. Nothing was taken. Try again.'],[/another action is running/,'Another step is still running. Wait for it to finish.'],[/simulation failed|relay failed/,'The network rejected a step.'],[/not seen on chain/,'A step was sent but is slow to appear on chain. Wait a minute and reload.']];
const friendly=m=>{for(const [r,t] of FR)if(r.test(m))return t;return m};
let lastTxt='';
let wasShown=false;
function show(cls,html,opts){opts=opts||{};stEl.className=cls;if(!wasShown){wasShown=true;setTimeout(()=>{try{stEl.scrollIntoView({behavior:'smooth',block:'center'})}catch(e){}},50)}let h='<div class="gpx-row">'+(cls==='busy'?'<div class="gpx-spin"></div>':'')+'<div style="flex:1;min-width:0"><div>'+html+'</div>'+(opts.sub?'<div class="gpx-sub">'+opts.sub+'</div>':'');
 if(opts.secs)h+='<div class="gpx-bar"><i style="animation:gpxfill '+opts.secs+'s linear forwards"></i></div>';
 if(opts.total)h+='<div class="gpx-bar gpx-bar2"><i style="transform:scaleX('+Math.min(1,opts.done/opts.total)+')"></i></div><div class="gpx-sub">'+opts.done+' of '+opts.total+' parts delivered</div>';
 stEl.innerHTML=h+'</div></div>'}
const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
function paintStatus(){const t=($('psResult').textContent||'').trim();if(t===lastTxt)return;lastTxt=t;let m;
 if(!t){wasShown=false;stEl.className='';stEl.innerHTML='';return}
 if(m=t.match(/^Making the (?:deposit )?proof/))return show('busy','Making the privacy proof in your browser.',{secs:17,sub:'About 15 seconds. Keep this tab open. The first proof also downloads about 40 MB.'});
 if(/^Waiting for your wallet/.test(t))return show('busy','Approve the deposit in Phantom.');
 if(m=t.match(/^Preparing part (\d+) of (\d+)/))return show('busy','Splitting your payment, part '+m[1]+' of '+m[2]+'.',{secs:17,done:+m[1]-1,total:+m[2],sub:''});
 if(m=t.match(/^Sending part (\d+) of (\d+)/))return show('busy','Sending part '+m[1]+' of '+m[2]+'.',{secs:17,done:+m[1]-1,total:+m[2]});
 if(m=t.match(/^Sending\.\.\. (\d+) of (\d+) delivered \(next in ~(\d+) min/))return show('busy','Waiting for the next part, about '+m[3]+' min.',{done:+m[1],total:+m[2],sub:'Parts go out at spread-out times so they are harder to link. Keep this tab open.'});
 if(m=t.match(/^Done\. (\d+) of (\d+) parts delivered to (\S+)/))return show('ok','Done. All '+m[2]+' parts delivered to <span style="word-break:break-all">'+esc(m[3])+'</span>.');
 if(/^Sent /.test(t))return show('ok',esc(t.split('. ')[0])+'. The amount is hidden on chain; only the recipient can read it.');
 if(/^Deposited/.test(t))return show('ok',esc(t));
 if(m=t.match(/^Stopped: (.*?)\.? It will retry/))return show('err','The send paused. '+esc(friendly(m[1]))+' Your funds are still in your private pool. Reload this page to continue.');
 if(m=t.match(/^Failed: (.*)/))return show('err',esc(friendly(m[1])));
 show('note',esc(t))}
new MutationObserver(paintStatus).observe($('psResult'),{childList:true,characterData:true,subtree:true});
// ---- 5. receive + backup ----
const rx=$('rxBox');if(rx){rx.open=true;const s=rx.querySelector('summary');s.textContent='Receive money and backup';
 const hint=rx.querySelector('.hint');hint.textContent='Share this code to get paid inside the pool. Nobody can see the amount on chain, and only this browser can read the payment.';hint.className='gpx-hint';
 const code=$('rxCode');const wrap=document.createElement('div');wrap.className='gpx-copyrow';code.before(wrap);wrap.appendChild(code);const cb=document.createElement('button');cb.type='button';cb.textContent='Copy';cb.className='primary';cb.style.fontSize='13px';wrap.appendChild(cb);
 cb.onclick=async()=>{try{await navigator.clipboard.writeText(code.value);cb.textContent='Copied'}catch(e){code.select();document.execCommand('copy');cb.textContent='Copied'}setTimeout(()=>cb.textContent='Copy',1500)};
 $('rxScan').textContent='Check for payments';$('rxScan').style.marginTop='8px';
 const bk=$('rxBackup'),rs=$('rxRestore'),nw=$('rxNew');bk.textContent='Download backup';rs.textContent='Restore (paste)';rs.style.marginLeft='0';rs.className=bk.className;
 const rf=document.createElement('button');rf.type='button';rf.id='rxRestoreFile';rf.textContent='Restore from file';rf.className=bk.className;
 const fi=document.createElement('input');fi.type='file';fi.accept='.json,application/json';fi.style.display='none';const ta=document.createElement('textarea');ta.id='rxRestoreText';ta.style.display='none';document.body.appendChild(ta);
 rf.onclick=()=>fi.click();fi.onchange=async()=>{const f=fi.files[0];if(!f)return;ta.value=await f.text();rs.onclick&&rs.onclick();ta.value='';fi.value=''};
 bk.addEventListener('click',()=>{try{const b=new Blob([localStorage.gpwallet||'{}'],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='private-send-wallet-backup.json';document.body.appendChild(a);a.click();a.remove();$('rxMsg').textContent='Backup downloaded. Keep the file secret: it holds your keys.'}catch(e){}});
 const row=document.createElement('div');row.className='gpx-row2';bk.before(row);row.append(bk,rf,rs);nw.className='gpx-link';nw.textContent='Create a new wallet';nw.style.marginTop='8px';row.after(nw);nw.parentElement.insertBefore(nw,$('rxMsg'));
 $('rxMsg').className='gpx-note';const last=rx.querySelectorAll('.hint');const tail=last[last.length-1];if(tail)tail.textContent='Your keys and notes live only in this browser. Clearing browser data loses the funds, so download a backup.'}
})();
