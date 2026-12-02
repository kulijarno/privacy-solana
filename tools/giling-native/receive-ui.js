(function(){
const $=id=>document.getElementById(id);const stage=$('stage'),ts=$('tabSend'),tb=$('tabBridge'),pill=$('segPill');if(!stage||!ts||!tb||!$('rxCode'))return;
const css=`
.seg{grid-template-columns:1fr 1fr 1fr!important;width:min(380px,94vw)!important}.seg-pill{width:calc(33.333% - 2px)!important}
.seg-btn{letter-spacing:.1em!important}
#recvPanel .rv-addr{display:flex;gap:8px;align-items:stretch;margin-top:8px}#recvPanel .rv-addr input{flex:1 1 0;min-width:0;width:auto!important;font-size:12px}
#recvPanel .rv-addr button{flex:0 0 auto;width:auto!important;padding:0 18px}
#recvPanel .rv-hint{font-size:13px;color:#bdbdbd;line-height:1.5;margin-top:8px}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const tr=document.createElement('button');tr.type='button';tr.setAttribute('role','tab');tr.id='tabRecv';tr.className='seg-btn';tr.setAttribute('aria-selected','false');tr.setAttribute('aria-controls','recvPanel');tr.textContent='Receive';
tb.after(tr);
const pn=document.createElement('div');pn.className='panel off-r';pn.id='recvPanel';pn.setAttribute('aria-hidden','true');pn.setAttribute('inert','');
pn.innerHTML=`<h2>Receive</h2><div class="gpx-lbl" style="margin-top:6px">Your Private address</div>
<div class="rv-addr"><input id="rvAddr" readonly placeholder="creating..."><button id="rvCopy" type="button" class="primary">Copy</button></div>
<button id="rvLink" type="button" class="primary" style="width:100%;margin-top:10px">Copy payment link</button>
<div id="rvMsg" class="rv-hint"></div>
<div class="rv-hint">Share the payment link (opening it fills in the Send screen for the payer) or the address. Payments to it stay inside the pool: nothing public shows who paid you or how much. Only this browser can read them.</div>
<div style="margin-top:12px"><button id="rvScan" type="button" class="primary" style="width:100%">Check for payments</button><div id="rvBal" class="rv-hint"></div></div>
<div class="rv-hint">Keep a backup: your key lives only in this browser. Backup is under Details on the Send tab. Devnet test, not audited.</div>`;
stage.appendChild(pn);
const sendP=$('sendPanel'),brP=$('bridgePanel');
window.__payLink=function(code){if(!code)return '';let u=location.origin+'/?pay='+encodeURIComponent(code);const dc=sessionStorage.getItem('gp_demo_code');if(dc)u+='&code='+encodeURIComponent(dc);return u};
function paint(){const code=$('rxCode').value||'';$('rvAddr').value=code;$('rvBal').textContent=$('rxBal').textContent||''}
function show(m){const r=m==='recv';
 pn.classList.toggle('off-r',!r);r?(pn.removeAttribute('aria-hidden'),pn.removeAttribute('inert')):(pn.setAttribute('aria-hidden','true'),pn.setAttribute('inert',''));
 tr.classList.toggle('on',r);tr.setAttribute('aria-selected',r);
 if(r){ts.classList.remove('on');tb.classList.remove('on');ts.setAttribute('aria-selected','false');tb.setAttribute('aria-selected','false');pill.style.transform='translate3d(200%,0,0)';
  for(const p of [sendP,brP]){p.classList.remove('off-l','off-r');p.classList.add('off-l');p.setAttribute('aria-hidden','true');p.setAttribute('inert','')}
  if(!$('rxCode').value){const n=$('rxNew');if(n)n.click()}paint();setTimeout(paint,800);setTimeout(paint,2500)}}
tr.onclick=()=>show('recv');ts.addEventListener('click',()=>show('x'));tb.addEventListener('click',()=>show('x'));
$('rvCopy').onclick=async()=>{const v=$('rvAddr').value;if(!v)return;try{await navigator.clipboard.writeText(v)}catch(e){$('rvAddr').select();document.execCommand('copy')}$('rvMsg').textContent='Copied.';setTimeout(()=>{$('rvMsg').textContent=''},2000)};
$('rvLink').onclick=async()=>{const v=window.__payLink($('rvAddr').value);if(!v)return;try{await navigator.clipboard.writeText(v)}catch(e){}$('rvMsg').textContent='Request link copied.';setTimeout(()=>{$('rvMsg').textContent=''},2000)};
$('rvScan').onclick=()=>{$('rvBal').textContent='Checking...';$('rxScan').click();setTimeout(paint,4000);setTimeout(paint,9000)};
new MutationObserver(paint).observe($('rxCode').parentElement,{subtree:true,attributes:true,childList:true});setInterval(()=>{if(!pn.classList.contains('off-r'))paint()},2000);
window.__recv={show,paint};
})();
