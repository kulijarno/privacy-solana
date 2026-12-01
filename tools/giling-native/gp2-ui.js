(function(){
const $=id=>document.getElementById(id),G=GP2,W3=solanaWeb3,F=G.FEE,RPC='https://api.devnet.solana.com',BASE='/zk/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let W=null,PID=null,busy=false;
try{W=JSON.parse(localStorage.gpwallet||'null')}catch(e){}
const save=()=>{localStorage.gpwallet=JSON.stringify(W)};
const sol=l=>(Number(l)/1e9).toFixed(4);
const say=(t,h)=>{const r=$('psResult');if(r)r.innerHTML=(h?t:String(t).replace(/</g,'&lt;'))};
const post=async(p,b)=>(await fetch(p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({sid:localStorage.gsid||'gp2client'},b))})).json();
const rpc=async(method,params)=>{const r=await (await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();if(r.error)throw new Error(r.error.message);return r.result};
async function leaves(){const j=await (await fetch('/api/leaves')).json();PID=new W3.PublicKey(j.program);return j.leaves.map(BigInt)}
const unspent=()=>W.notes.filter(n=>!n.spent&&!n.lock);
const total=()=>W.notes.filter(n=>!n.spent).reduce((a,n)=>a+BigInt(n.amt),0n);
function ui(){if(!W)return;$('rxCode').value=W.code;const b=sol(total());if($('gpBal'))$('gpBal').textContent='Pool balance: '+b+' SOL (held in this browser)';$('rxBal').textContent=b+' SOL in pool wallet'}
async function ensure(){if(!W){W=await G.newWallet();W.notes=[];W.job=null;save()}if(!W.notes)W.notes=[];ui()}
let syncP=null;function syncNotes(){if(!syncP)syncP=syncNotes0().finally(()=>{syncP=null});return syncP}
async function syncNotes0(){await ensure();const m=(await (await fetch('/api/memos')).json()).items||[];let added=0;
 for(const it of m){const o=await G.openMemo(W.xpriv,it.memo);if(!o)continue;const idx=it.idx+o.slot;if(W.notes.some(n=>n.idx===idx&&n.blind===o.blind))continue;
  const c=G.commit({amt:BigInt(o.amt),pk:BigInt(W.pk),blind:BigInt(o.blind)});const lv=await leaves();if(lv[idx]!==c)continue;W.notes.push({amt:o.amt,blind:o.blind,idx});added++}
 const live=W.notes.filter(n=>!n.spent);if(live.length){const nfs=live.map(n=>String(G.H(BigInt(W.sk),BigInt(n.blind),n.idx)));const sp=(await post('/api/nfspent',{nfs})).spent||{};live.forEach((n,i)=>{if(sp[nfs[i]])n.spent=true})}
 save();ui();return added}
async function isSpent(n){const nf=String(G.H(BigInt(W.sk),BigInt(n.blind),n.idx));const sp=(await post('/api/nfspent',{nfs:[nf]})).spent||{};return !!sp[nf]}
async function findIdx(commit){for(let a=0;a<20;a++){const lv=await leaves();const i=lv.findIndex(x=>x===commit);if(i>=0)return i;await sleep(2000)}throw new Error('output not seen on chain yet')}
async function relayTx({ins,outs,pubOut=0n,rcp,memo=''}){const lv=await leaves();const dum=rcp||W3.Keypair.generate().publicKey;
 const t=await G.transact(BASE,{leaves:lv,ins,outs,pubOut,rhBytes:dum.toBytes()});
 const r=await post('/api/relay',Object.assign({},t,{memo,recipient:dum.toBase58()}));if(!r.ok)throw new Error(r.error||'relay failed');return r}
const mine=n=>({note:{amt:BigInt(n.amt),blind:BigInt(n.blind)},sk:BigInt(W.sk),idx:n.idx});
const selfNote=a=>G.note(a,BigInt(W.pk));
async function lock(fn){if(busy)throw new Error('another action is running');busy=true;try{return await fn()}finally{busy=false}}
// ---- add funds (public deposit signed by the user's wallet; proof made in the browser) ----
async function deposit(D){await ensure();const prov=window.phantom&&window.phantom.solana;if(!prov)throw new Error('Connect Phantom first');if(!prov.publicKey)await prov.connect();const payer=new W3.PublicKey(prov.publicKey.toString());
 const n0=selfNote(D-F),z=selfNote(0);say('Making the deposit proof in your browser (about 15 s)...');const lv=await leaves();
 const t=await G.transact(BASE,{leaves:lv,ins:[],outs:[n0,z],pubIn:D,rhBytes:payer.toBytes()});
 const ix=await G.transactIx(W3,PID,Object.assign({},t,{memo:'00'.repeat(G.MEMO_LEN),recipient:payer,relayer:payer}));
 const tx=new W3.Transaction().add(W3.ComputeBudgetProgram.setComputeUnitLimit({units:600000}),ix);tx.feePayer=payer;tx.recentBlockhash=(await rpc('getLatestBlockhash',[])).value.blockhash;
 say('Waiting for your wallet signature (deposit '+sol(D)+' SOL)...');const st=await prov.signTransaction(tx);const raw=st.serialize();let b='';for(const x of raw)b+=String.fromCharCode(x);
 const sig=await rpc('sendTransaction',[btoa(b),{encoding:'base64'}]);for(let a=0;a<60;a++){const s=(await rpc('getSignatureStatuses',[[sig]])).value[0];if(s&&s.err)throw new Error('deposit failed on chain');if(s&&(s.confirmationStatus==='confirmed'||s.confirmationStatus==='finalized'))break;await sleep(1500)}
 const idx=await findIdx(G.commit(n0));W.notes.push({amt:String(n0.amt),blind:String(n0.blind),idx});save();ui();say('Deposited. Pool balance '+sol(total())+' SOL.');return sig}
// ---- in-pool send (default path): amount hidden on chain ----
async function sendInPool(code,X){await ensure();const rc=code.split('.');const rpk=BigInt('0x'+rc[1]),xpub=rc[2];const src=unspent().filter(n=>BigInt(n.amt)>=X+F).sort((a,b)=>Number(BigInt(a.amt)-BigInt(b.amt)))[0];
 if(!src)throw new Error('No single pool note covers '+sol(X+F)+' SOL (amount + 0.003 fee). Add funds first.');
 const toR=G.note(X,rpk),chg=selfNote(BigInt(src.amt)-X-F);say('Making the proof in your browser (about 15 s)...');const memo=await G.sealMemo(xpub,X,toR.blind,0);
 await relayTx({ins:[mine(src)],outs:[toR,chg],memo});src.spent=true;if(chg.amt>0n){const idx=await findIdx(G.commit(chg));W.notes.push({amt:String(chg.amt),blind:String(chg.blind),idx})}save();ui();say('Sent '+sol(X)+' SOL inside the pool. Amount is hidden on chain; only the recipient key can read the payment.')}
// ---- withdraw to an address in uniform grains (resumable job, needs this tab open) ----
async function startGrains(addr,q){await ensure();const g=q.g;const need=BigInt(g.reduce((a,x)=>a+x,0)+g.length*Number(F));const src=unspent().filter(n=>BigInt(n.amt)>=need).sort((a,b)=>Number(BigInt(a.amt)-BigInt(b.amt)))[0];
 if(!src)throw new Error('Pool balance too fragmented or too low: need one note of '+sol(need)+' SOL. Add funds.');src.lock='job';const now=Date.now();
 W.job={recipient:addr,cur:{idx:src.idx,blind:src.blind},steps:g.map((x,k)=>({type:'split',k,g:String(x)})).concat(g.map((x,k)=>({type:'exit',k,due:now+Math.round(q.times_h[k]*3600e3)+10000*g.length})))};save();runJob()}
async function runJob(){if(!W||!W.job||busy)return;busy=true;try{const J=W.job;for(;;){const st=J.steps.find(s=>!s.done);if(!st){const done=J.steps.filter(s=>s.type==='exit').length;say('Done. '+done+' of '+done+' parts delivered to '+J.recipient);W.job=null;save();ui();return}
  const nd=J.steps.filter(s=>s.type==='exit');const dn=nd.filter(s=>s.done).length;
  if(st.type==='split'){say('Preparing part '+(st.k+1)+' of '+nd.length+' (proof in your browser)...');const cur=W.notes.find(n=>n.idx===J.cur.idx&&n.blind===J.cur.blind);if(!st.plan){const a=selfNote(BigInt(st.g)),b=selfNote(BigInt(cur.amt)-BigInt(st.g)-F);st.plan={g:String(a.blind),c:String(b.blind)};save()}const gN={amt:BigInt(st.g),pk:BigInt(W.pk),blind:BigInt(st.plan.g)},ch={amt:BigInt(cur.amt)-BigInt(st.g)-F,pk:BigInt(W.pk),blind:BigInt(st.plan.c)};
   if(!(await isSpent(cur)))await relayTx({ins:[mine(cur)],outs:[gN,ch]});cur.spent=true;const gi=await findIdx(G.commit(gN));W.notes.push({amt:String(gN.amt),blind:String(gN.blind),idx:gi,lock:'job'});st.grain={idx:gi,blind:String(gN.blind)};
   const ci=await findIdx(G.commit(ch));W.notes.push({amt:String(ch.amt),blind:String(ch.blind),idx:ci,lock:'job'});J.cur={idx:ci,blind:String(ch.blind)};st.done=true;save();continue}
  const wait=st.due-Date.now();if(wait>0){const sp=J.steps.find(s=>s.type==='split'&&s.k===st.k);say('Sending... '+dn+' of '+nd.length+' delivered (next in ~'+Math.max(1,Math.round(wait/60000))+' min). Keep this tab open.');busy=false;setTimeout(runJob,Math.min(wait,15000));return}
  const sp=J.steps.find(s=>s.type==='split'&&s.k===st.k);const gn=W.notes.find(n=>n.idx===sp.grain.idx&&n.blind===sp.grain.blind);const dst=new W3.PublicKey(J.recipient);
  say('Sending part '+(st.k+1)+' of '+nd.length+' (proof in your browser)...');let r={};if(await isSpent(gn)){r={sig:'recovered after restart'}}else r=await relayTx({ins:[mine(gn)],outs:[selfNote(0),selfNote(0)],pubOut:BigInt(gn.amt)-F,rcp:dst});gn.spent=true;st.done=true;st.sig=r.sig;save();ui()}
 }catch(e){say('Stopped: '+e.message+'. It will retry when you reload this tab.');}finally{busy=false}}
// ---- wiring ----
document.addEventListener('click',async ev=>{const t=ev.target.closest&&ev.target.closest('#btnPrivateSend');if(!t)return;ev.stopImmediatePropagation();ev.preventDefault();
 try{await ensure();if(W.job)return say('A withdrawal is already in progress.');const X=BigInt(Math.round(+$('psAmount').value*1e9));const to=$('psRecipient').value.trim();if(X<=0n)return say('Enter an amount.');
  if(/^gp1\./.test(to)){if(!/^gp1\.[0-9a-f]{1,64}\.[0-9a-f]{64}$/.test(to))return say('That receive code is not valid. Ask the recipient to copy it again.');await lock(()=>sendInPool(to,X));return}
  if(!to)return say('Paste a receive code (in-pool) or a Solana address.');try{new W3.PublicKey(to)}catch(e){return say('That is not a valid address or receive code.')}
  const q=await (await fetch('/api/quote?sol='+(+$('psAmount').value)+'&wait='+(+$('wait').value||0)+'&wallet=1')).json();if(!q.ok||!q.g)return say(q.msg||'Cannot plan this amount.');
  if(q.status!=='green'&&!$('cf').checked)return alert('Please tick the confirmation: you are sending with the guess probability shown.');
  await startGrains(to,q)}catch(e){say('Failed: '+e.message);busy=false}},true);
$('rxNew').onclick=async()=>{if(W&&(W.notes||[]).some(n=>!n.spent)&&!confirm('Replace the wallet? Funds on it are lost unless backed up.'))return;W=await G.newWallet();W.notes=[];W.job=null;save();ui()};
$('rxScan').onclick=async()=>{const n=await syncNotes();$('rxMsg').textContent='Scan done. '+n+' new payment(s).'};
$('rxBackup').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(W));$('rxMsg').textContent='Wallet copied to clipboard. Keep it secret.'}catch(e){$('rxMsg').textContent=JSON.stringify(W)}};
$('gpAdd').onclick=async()=>{try{await lock(()=>deposit(BigInt(Math.round(+$('gpAddAmt').value*1e9))))}catch(e){say('Failed: '+e.message);busy=false}};
ensure().then(()=>{syncNotes().catch(()=>{});runJob()});$('rxBackup').insertAdjacentHTML('afterend','<button id="rxRestore" type="button" style="font-size:14px;margin-left:6px">Restore wallet</button>');
$('rxRestore').onclick=async()=>{const t=($('rxRestoreText')&&$('rxRestoreText').value)||prompt('Paste the wallet backup');if(!t)return;try{const w=JSON.parse(t);if(!w.sk||!w.pk||!Array.isArray(w.notes))throw new Error('not a wallet backup');if(W&&(W.notes||[]).some(n=>!n.spent)&&!confirm('Replace the current wallet?'))return;W=w;save();await syncNotes();ui();$('rxMsg').textContent='Wallet restored.'}catch(e){$('rxMsg').textContent='Restore failed: '+e.message}};
window.__gp={get W(){return W},get G(){return G},post,leaves,relayTx,syncNotes,deposit,sendInPool,runJob};
})();
