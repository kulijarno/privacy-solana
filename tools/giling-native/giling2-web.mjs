// GILING devnet demo server. DEVNET ONLY. Demo custody: this server holds note secrets and proves server-side (NOT private from the operator).
import * as L from './giling2-lib.mjs';import {sealMemo} from './giling2-memo.mjs';import {PublicKey as PK2} from '@solana/web3.js';
import {Connection,Keypair,Transaction,ComputeBudgetProgram,SystemProgram,PublicKey} from '@solana/web3.js';
import http from 'http';import {collect as benchCollect} from './giling-bench.mjs';import fs from 'fs';
if(!process.env.DEMO_CODE){console.error('Set DEMO_CODE (access code for the demo).');process.exit(1)}
const CODE=process.env.DEMO_CODE,PORT=+(process.env.PORT||3778),SF='giling2-web-state.json',PAUSE='/tmp/giling-web.pause';
const F=L.FEE,memo=Buffer.alloc(L.MEMO_LEN),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rf=async(u,o)=>{for(let a=0;a<30;a++){const r=await fetch(u,o);if(r.status!==429)return r;await sleep(Math.min(800*(a+1),8000))}return fetch(u,o)};
const conn=new Connection('https://api.devnet.solana.com',{commitment:'confirmed',fetch:rf,disableRetryOnRateLimit:true});
const funder=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('devnet-wallet.json'))));
const mk=()=>Array.from(Keypair.generate().secretKey),KP=k=>Keypair.fromSecretKey(Uint8Array.from(k)),pk=k=>KP(k).publicKey;
let S;try{S=JSON.parse(fs.readFileSync(SF))}catch(e){S={sess:{},jobs:[],rels:[],seq:1,nid:1}}
const save=()=>fs.writeFileSync(SF,JSON.stringify(S));
const DEN=[5000000,10000000,20000000,50000000],SHARE=[.1,.2,.3,.4]; // mirror shares (devnet config, synthetic)
const MAXDEP=100000000,MAXSESS=300000000;
const sess=(sid)=>S.sess[sid]||(S.sess[sid]={notes:[],deposited:0,created:Date.now()});
// v2: every session owns a note key (sk,pk=H(sk,0)); server-held in this demo for the sender side
const KK=(s)=>{if(!s.key){const k=L.keygen();s.key={sk:String(k.sk),pk:String(k.pk)}}return{sk:BigInt(s.key.sk),pk:BigInt(s.key.pk)}};
const isGp=(x)=>/^gp1\.[0-9a-f]{1,64}\.[0-9a-f]{64}$/.test(x);
const gpParse=(x)=>{const[,pk,xp]=x.split('.');return{pk:BigInt('0x'+pk),xpub:Buffer.from(xp,'hex')}};
const bal=(s)=>s.notes.filter(n=>n.idx!=null).reduce((a,n)=>a+BigInt(n.amt),0n);
// T2 mirror planner (grains with sum+n*F <= source)
const ALLD=[0.004,0.005,0.01,0.02,0.05,0.1,0.2,0.5,1,2,5,10,20,50,100].map(x=>Math.round(x*1e9));
function dens(T,k){let el=ALLD.filter(d=>d<=T/3);if(!el.length)el=[ALLD[0]];return el.slice(-k)}
function plan(T){let best=null;for(const k of [4,3,2,1]){const g=planK(T,k);if(!best)best=g;if(g.length<=8){best=g;break}if(g.length<best.length)best=g}return best}
function planK(T,k){const D=dens(T,k);const W=[1,2,3,4].slice(4-D.length);const Z=W.reduce((a,b)=>a+b,0);let g=[],sum=0;
 for(let i=D.length-1;i>=0;i--){let n=Math.round(T*W[i]/Z/D[i]);while(n>0&&sum+n*D[i]>T)n--;for(let k=0;k<n;k++){g.push(D[i]);sum+=D[i]}}
 for(let i=D.length-1;i>=0;i--)while(T-sum>=D[i]){g.push(D[i]);sum+=D[i]}return g}
function quote(X){let g=plan(X);for(let i=0;i<8;i++){const ng=plan(X+g.length*Number(F));if(ng.length===g.length){g=ng;break}g=ng}
 const n=g.length,sum=g.reduce((a,b)=>a+b,0);return {g,n,sum,net:sum-n*Number(F),D:sum+n*Number(F)+Number(F),fees:(2*n+1)*Number(F)}}
function quoteInt(X){return {n:1,net:X,D:X+2*Number(F),fees:2*Number(F),internal:true}}
const isCode=(x)=>/^[a-z0-9]{8}$/.test(x)&&!!S.sess[x];
import * as G from './giling-planner.mjs';
import {poolActivity} from './pool-activity.mjs';
// ---- independent-flow scanner (public pool txs, last 7 days) ----
const SCF='giling2-scan-cache.json';let SCAN={};try{SCAN=JSON.parse(fs.readFileSync(SCF))}catch(e){}
let SCAN_TOTAL=0,SENDER_ROOT='6FW9';
const KNOWN=new Map();
function loadKnown(){const lab=i=>i%3===0?'6FW9':'6chm';
 try{const s=JSON.parse(fs.readFileSync('giling-adv4-state.json'));for(const a of s.actors)for(const k of [a.kp,a.rel,a.m1,a.m2,a.rc])KNOWN.set(pk(k).toBase58(),'6FW9')}catch(e){}
 try{const s=JSON.parse(fs.readFileSync('giling-adv5-state.json'));for(const a of s.actors)for(const k of [a.kp,a.m1,a.m2,a.rc])KNOWN.set(pk(k).toBase58(),lab(a.i));s.rels.forEach(r=>{KNOWN.set(pk(r.kp).toBase58(),lab(r.root));KNOWN.set(pk(r.mid).toBase58(),lab(r.root))})}catch(e){}
 try{for(const r of S.rels)KNOWN.set(pk(r).toBase58(),'6FW9')}catch(e){}
 KNOWN.set(funder.publicKey.toBase58(),'6FW9');
 for(const f of ['giling-root2.json','giling-root3.json','devnet-wallet.json'])try{KNOWN.set(Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f)))).publicKey.toBase58(),'6FW9')}catch(e){}}
loadKnown();
const CL={};
const TQ=new Set();let TQR=false;
function rootOf(addr){if(KNOWN.has(addr))return KNOWN.get(addr);if(CL[addr])return CL[addr];TQ.add(addr);if(!TQR){TQR=true;(async()=>{while(TQ.size){const x=[...TQ][0];try{await traceRoot(x)}catch(e){CL[x]='ext:'+x}TQ.delete(x)}TQR=false})()}return 'pending'}
async function traceRoot(addr){if(KNOWN.has(addr))return KNOWN.get(addr);if(CL[addr])return CL[addr];
 let cur=addr;for(let h=0;h<3;h++){try{const sg=await R(()=>conn.getSignaturesForAddress(new PublicKey(cur),{limit:1000}));if(!sg.length)break;const t=await R(()=>conn.getTransaction(sg[sg.length-1].signature,{maxSupportedTransactionVersion:0}));const fp=t.transaction.message.staticAccountKeys[0].toBase58();if(fp===cur)break;cur=fp;if(KNOWN.has(cur)){CL[addr]=KNOWN.get(cur);return CL[addr]}}catch(e){break}}
 CL[addr]='ext:'+cur;return CL[addr]}
async function scanLoop(){for(;;){try{const sg=await R(()=>conn.getSignaturesForAddress(L.POOL,{limit:1000}));const now=Date.now()/1000;const rec=sg.filter(s=>!s.err&&s.blockTime&&now-s.blockTime<7*86400);SCAN_TOTAL=rec.length;FEED.reconAt=Date.now();let n=0;
 for(const s of rec){if(SCAN[s.signature])continue;try{const t=await conn.getTransaction(s.signature,{maxSupportedTransactionVersion:0});if(!t)continue;const m=t.transaction.message;const keys=m.staticAccountKeys;const ix=m.compiledInstructions.find(i=>keys[i.programIdIndex].equals(L.PID));let pin=0,pout=0;if(ix){const d=Buffer.from(ix.data);pin=Number(d.readBigUInt64LE(168));pout=Number(d.readBigUInt64LE(176))}
  SCAN[s.signature]={t:s.blockTime,payer:keys[0].toBase58(),pin,pout};if(++n%25===0)fs.writeFileSync(SCF,JSON.stringify(SCAN))}catch(e){}await sleep(350)}
 fs.writeFileSync(SCF,JSON.stringify(SCAN))}catch(e){}await sleep(10000)}}
const scanStat=()=>({read:Object.values(SCAN).filter(x=>Date.now()/1000-x.t<7*86400).length,total:SCAN_TOTAL});

// ---- Solana-wide activity (public sources, no keys, cached 45 s, failover + backoff) ----
const ACT={at:0,data:null,fail:0,next:0};
async function jget(url,opt,ms){const c=new AbortController();const t=setTimeout(()=>c.abort(),ms||8000);try{const r=await fetch(url,Object.assign({signal:c.signal},opt||{}));if(!r.ok)throw new Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(t)}}
async function fetchActivity(){const out={sources:{},fetched_at:Date.now()};
 const rpcs=['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com'];
 for(const u of rpcs){try{const j=await jget(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getRecentPerformanceSamples',params:[360]})});const a=(j.result||[]).filter(x=>x.samplePeriodSecs>0).reverse();if(a.length<10)throw new Error('few samples');const tps=a.map(x=>Math.round((x.numNonVoteTransactions!=null?x.numNonVoteTransactions:x.numTransactions)/x.samplePeriodSecs));
  const cur=Math.round(tps.slice(-3).reduce((p,q)=>p+q,0)/3);const sorted=[...tps].sort((p,q)=>p-q);const med=sorted[sorted.length>>1];const ratio=med>0?cur/med:1;out.tps={now:cur,median_6h:med,ratio:Math.round(ratio*100)/100,series:tps.slice(-60),state:ratio>=1.25?'busy':ratio<=0.75?'quiet':'normal',per:'non-vote transactions per second, 1-minute samples, last 6 h baseline'};out.sources.tps=u.replace('https://','')+' getRecentPerformanceSamples';break}catch(e){out.sources.tps_error=String(e.message)}}
 try{const j=await jget('https://api.llama.fi/overview/dexs/solana?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true');out.dex={usd_24h:j.total24h,prev_24h:j.total48hto24h,change_1d_pct:j.change_1d,usd_7d:j.total7d};out.sources.dex='api.llama.fi/overview/dexs/solana (DefiLlama, DEX volume on Solana)'}catch(e){out.sources.dex_error=String(e.message)}
 try{const j=await jget('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_vol=true&include_24hr_change=true');out.sol={usd:j.solana.usd,usd_24h_vol:j.solana.usd_24h_vol,change_24h_pct:j.solana.usd_24h_change};out.sources.sol='api.coingecko.com/api/v3/simple/price (CoinGecko, SOL 24h trading volume)'}catch(e){out.sources.sol_error=String(e.message)}
 return out}
async function getActivity(){const now=Date.now();if(ACT.data&&now-ACT.at<45000)return ACT.data;if(now<ACT.next&&ACT.data)return ACT.data;
 const d=await fetchActivity();const ok=d.tps||d.dex||d.sol;if(ok){ACT.data=Object.assign({},ACT.data||{},Object.fromEntries(Object.entries(d).filter(([k,v])=>v&&k!=='sources')),{sources:Object.assign({},(ACT.data||{}).sources,d.sources),fetched_at:d.fetched_at});for(const k of ['tps','dex','sol'])if(!d[k]&&ACT.data[k])ACT.data[k+'_stale']=true;ACT.at=now;ACT.fail=0}else{ACT.fail++;ACT.next=now+Math.min(300000,45000*2**ACT.fail)}
 return ACT.data||{sources:d.sources,fetched_at:d.fetched_at,unavailable:true}}
async function indepExits(sinceSec){const out=[];for(const x of Object.values(SCAN)){if(x.pout>0&&x.t>=sinceSec){const r=rootOf(x.payer);if(r!=='pending'&&r!==SENDER_ROOT)out.push({t:x.t,d:Math.round((x.pout+Number(F))/1e6)/1e3})}}return out}
async function indepProfile(){const now=Date.now()/1000;const ex=await indepExits(now-7*86400);const all=Object.values(SCAN).filter(x=>now-x.t<7*86400);const t0=all.length?Math.min(...all.map(x=>x.t)):now;const H=Math.min(168,Math.max(1,(now-t0)/3600));
 const cnt={};for(const e of ex)cnt[e.d]=(cnt[e.d]||0)+1;const rates={};for(const [d,c] of Object.entries(cnt)){const r=G.rateLCB(c,H)*Number(d);if(r>0)rates[d]=r}
 let diurnal=Array(24).fill(1);if(ex.length>=48){const hc=Array(24).fill(0);for(const e of ex)hc[new Date(e.t*1000).getUTCHours()]++;const mean=ex.length/24;diurnal=hc.map(c=>Math.max(.3,c/mean));const mm=diurnal.reduce((a,b)=>a+b,0)/24;diurnal=diurnal.map(x=>x/mm)}
 return {rates,diurnal,tz0:new Date().getUTCHours()+new Date().getUTCMinutes()/60,n_indep:ex.length,hours:H}}
function fbPlanQuote(Xl,Wh){const q=quote(Xl);const prof=drawTimes(q.n,Math.max(1,Wh*60),Array(24).fill(1));return {mode:'fallback',g:q.g,times_h:prof.map(s=>s/3600),P:1,status:'red',L:Wh,N:q.n,D:q.D,net:q.net,fees:q.fees,B:0}}
async function planQuote(Xl,Wh){const prof=await indepProfile();const tot=Object.values(prof.rates).reduce((a,b)=>a+b,0);const sc=scanStat();
 let r;if(tot<=0){r=fbPlanQuote(Xl,Wh||0.25);r.message=`No independent traffic to hide in (the pool only has your own demo funder's traffic). Guess probability is 100%: this send is not hidden at all against a timing match. Fees about ${(r.fees/1e9).toFixed(3)} SOL.`}
 else{let V=Xl/1e9,q,N=0;for(let i=0;i<4;i++){q=G.quote({V,prof,P:0.01,maxWait:Wh||null,phi0:0.003,phiP:0});N=Object.values(q.plan.plan).reduce((a,b)=>a+b,0);const nv=Xl/1e9+N*Number(F)/1e9;if(Math.abs(nv-V)<1e-9)break;V=nv}
  const L=isFinite(q.waitHours)?q.waitHours:(Wh||24);const grains=[];for(const [d,n] of Object.entries(q.plan.plan))for(let k=0;k<n;k++)grains.push(Math.round(Number(d)*1e9));
  if(!grains.length){return {ok:false,msg:'Amount is below the smallest grain in the pool traffic.'}}
  const sum=grains.reduce((a,b)=>a+b,0),Nn=grains.length;const times=G.scheduleTimes(q.plan,prof,L,0);
  r={mode:'planner',g:grains,times_h:times.map(x=>x.t),P:q.shownP,status:q.status,L,N:Nn,D:sum+Nn*Number(F)+Number(F),net:sum-Nn*Number(F),fees:(2*Nn+1)*Number(F),B:G.backgroundVolume(prof,L,0),V,Lreq:q.requiredWaitHours,message:q.message,prof}}
 r.ok=true;r.scan=sc;r.indep_exits_7d=prof.n_indep;return r}
const fmtH=(h)=>h<1?Math.max(1,Math.round(h*60))+' min':h<48?h.toFixed(1)+' h':(h/24).toFixed(1)+' days';
function quoteLine(r){return `You pay about ${(r.D/1e9).toFixed(3)} SOL. Recipient gets about ${(r.net/1e9).toFixed(3)} SOL in ${r.N} parts. Fees about ${(r.fees/1e9).toFixed(3)} SOL. Last part in about ${fmtH(r.L)}. ${r.mode==='planner'?'Best-case guess probability about '+(r.P*100).toFixed(1)+'%':'Guess probability 100%'} (${r.status}).`}

let FB=0,FBAT=0;async function fbal(){if(Date.now()-FBAT>15000){try{FB=await conn.getBalance(funder.publicKey);FBAT=Date.now()}catch(e){}}return FB}
const RESERVE=300000000;
async function fundsErr(D){const b=await fbal();if(D>b-RESERVE)return 'Not enough devnet funds in the demo wallet right now (about '+Math.max(0,(b-RESERVE)/1e9).toFixed(2)+' SOL available).';return null}
// T1 scheduler: hour-of-day profile from public pool tx history (floor), compressed onto the window
let PROF=null,PROFAT=0,POOLTX=0;
async function profile(){if(PROF&&Date.now()-PROFAT<600000)return PROF;
 const h=Array(24).fill(0);let n=0;try{const sg=await conn.getSignaturesForAddress(L.POOL,{limit:1000});for(const s of sg){if(s.blockTime&&Date.now()/1000-s.blockTime<7*86400){h[new Date(s.blockTime*1000).getUTCHours()]++;n++}}}catch(e){}
 const mx=Math.max(...h,1);PROF=h.map(x=>Math.max(x,.05*mx)+1e-9);PROFAT=Date.now();POOLTX=n;return PROF}
function drawTimes(n,W,prof){const mx=Math.max(...prof),out=[];while(out.length<n){const u=Math.random();if(Math.random()<prof[Math.floor(u*24)]/mx)out.push(Math.round(u*W*60)*1)}return out.sort((a,b)=>a-b)}
function gateRho(n,prof,W){const tot=prof.reduce((a,b)=>a+b,0);return n/(n+Math.max(0,POOLTX*(W/ (24*60))*0+ POOLTX/7*(W/1440)))} // grains vs pool tx expected in window (all pool txs, not nec. independent)
async function R(fn){for(let a=0;a<30;a++){try{return await fn()}catch(e){await sleep(Math.min(1500*(a+1),10000))}}throw new Error('rpc fail')}
async function sendTx(ixs,signer){const t=new Transaction().add(...ixs);t.feePayer=signer.publicKey;t.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;t.sign(signer);
 const sig=await R(()=>conn.sendRawTransaction(t.serialize()));
 for(let a=0;a<60;a++){const st=await R(()=>conn.getSignatureStatuses([sig]));const v=st.value[0];if(v&&v.err)throw new Error('tx err '+JSON.stringify(v.err));if(v&&(v.confirmationStatus==='confirmed'||v.confirmationStatus==='finalized'))return sig;await sleep(1200)}throw new Error('confirm timeout')}
const cuIx=ComputeBudgetProgram.setComputeUnitLimit({units:600000});
async function ensureRelayers(){if(S.rels.length>=3)return;while(S.rels.length<3)S.rels.push(mk());save();
 for(const r of S.rels){if(await R(()=>conn.getBalance(pk(r)))<20000000)await sendTx([SystemProgram.transfer({fromPubkey:funder.publicKey,toPubkey:pk(r),lamports:100000000})],funder)}}
const noteOf=(n)=>({amt:BigInt(n.amt),pk:BigInt(n.pk),blind:BigInt(n.blind)});const ns=(n)=>({amt:String(n.amt),pk:String(n.pk),blind:String(n.blind)});
let TREE=null;
async function sync(){TREE=(await L.syncTree(conn)).tree}
// generic spend: ins=[{note,idx}], outs=[note,note]; returns {sig,idx,ms}
async function spend({ins,outs,pubIn=0n,pubOut=0n,rcp,payer,job,step,memoBuf}){
 await sync();const idx=TREE.leaves.length;const dummy=rcp||Keypair.generate().publicKey;const rh=L.rhash(dummy);
 step.pend={idx,oc0:String(L.commit(outs[0]))};save();
 const t0=Date.now();const p=L.prove({tree:TREE,ins,outs,pubIn,pubOut,rh});
 const sig=await sendTx([cuIx,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn,pubOut,rh,proof:p.proof,memo:memoBuf||memo,recipient:dummy,relayer:payer.publicKey})],payer);
 let real=idx;try{await sync();const c0=L.commit(outs[0]);const f=TREE.leaves.findIndex(l=>l===c0);if(f>=0)real=f}catch(e){}
 return {sig,idx:real,prove_ms:p.ms,total_ms:Date.now()-t0}}
async function runStep(job,step){const s=sess(job.sid);
 // crash-resume: if the pending output already landed on chain, mark done without resending
 if(step.pend){await sync();if(TREE.leaves[step.pend.idx]!==undefined&&String(TREE.leaves[step.pend.idx])===step.pend.oc0){step.resumed=true;return finish(job,step,null,step.pend.idx)}}
 if(step.type==='deposit'){const D=BigInt(step.D);const A=L.note(D-F,KK(s).pk),Z=L.note(0,KK(s).pk);const r=await spend({ins:[],outs:[A,Z],pubIn:D,payer:funder,job,step});
  const an={id:S.nid++,...ns(A),idx:r.idx};if(job.kind==='pay'){an.lock=job.id;job.cur=an.id}s.notes.push(an);return finish(job,step,r)}
 if(step.type==='send'){const src=s.notes.find(n=>n.id===(step.src??job.cur));const a=BigInt(step.a);const gp=isGp(step.to)?gpParse(step.to):null;const to=gp?null:sess(step.to);const o0=L.note(a,gp?gp.pk:KK(to).pk),o1=L.note(BigInt(src.amt)-a-F,KK(s).pk);const mb=gp?sealMemo(gp.xpub,a,o0.blind,0):undefined;
  const r=await spend({ins:[{note:noteOf(src),sk:KK(s).sk,idx:src.idx}],outs:[o0,o1],payer:funder,job,step,memoBuf:mb});
  s.notes=s.notes.filter(n=>n.id!==src.id);if(to)to.notes.push({id:S.nid++,...ns(o0),idx:r.idx});if(o1.amt>0n)s.notes.push({id:S.nid++,...ns(o1),idx:r.idx+1});return finish(job,step,r)}
 if(step.type==='split'){const cur=s.notes.find(n=>n.id===job.cur);const g=L.note(BigInt(step.g),KK(s).pk),c=L.note(BigInt(cur.amt)-BigInt(step.g)-F,KK(s).pk);
  const r=await spend({ins:[{note:noteOf(cur),sk:KK(s).sk,idx:cur.idx}],outs:[g,c],payer:funder,job,step});
  s.notes=s.notes.filter(n=>n.id!==cur.id);const gid=S.nid++;s.notes.push({id:gid,...ns(g),idx:r.idx,lock:job.id});job.gn[step.k]=gid;
  const cid=S.nid++;s.notes.push({id:cid,...ns(c),idx:r.idx+1,lock:job.id});job.cur=cid;return finish(job,step,r)}
 if(step.type==='exit'){const gn=s.notes.find(n=>n.id===job.gn[step.k]);const rel=KP(S.rels[step.rel]);const rcp=new PublicKey(job.recipient);const W=BigInt(gn.amt)-F;
  const r=await spend({ins:[{note:noteOf(gn),sk:KK(s).sk,idx:gn.idx}],outs:[L.note(0,KK(s).pk),L.note(0,KK(s).pk)],pubOut:W,rcp,payer:rel,job,step});
  s.notes=s.notes.filter(n=>n.id!==gn.id);step.net=String(W);return finish(job,step,r)}}
function finish(job,step,r,idx){step.done=true;step.sig=r?r.sig:step.sig;if(r){step.cu=undefined;step.prove_ms=r.prove_ms;step.total_ms=r.total_ms}step.at=Date.now();delete step.pend;
 if(job.steps.every(x=>x.done)){job.status='done';const s=sess(job.sid);s.notes.forEach(n=>{if(n.lock===job.id)delete n.lock})}save()}
let BUSY=false;
async function replan(j){if(j.kind!=='pay'||j.internal||j.mode!=='planner'||!j.prof||j.status==='done'||j.status==='error')return;const now=Date.now();if(j.lastRp&&now-j.lastRp<60000)return;j.lastRp=now;
 const el=(now-j.t0)/3600e3;if(el<0.05)return;const ex=await indepExits(j.t0/1000);const meas=ex.reduce((a,e)=>a+e.d,0);const expc=G.backgroundVolume(j.prof,el,0);
 const rem=j.steps.filter(x=>x.type==='exit'&&!x.done);if(!rem.length)return;const ratio=expc>0?meas/expc:1;const Brem=G.backgroundVolume(j.prof,j.win,el)*0+G.backgroundVolume(j.prof,Math.max(0,j.win-el),el);
 const Vrem=rem.reduce((a,x)=>a+Number(j.exitorder[x.k]),0)/1e9;j.P_now=Vrem/(Vrem+meas+Math.min(1,ratio)*Brem);
 if(ratio<0.5&&(j.ext||0)<3){const nw=el+(j.win-el)*1.5;if(nw<=(j.capH??Infinity)+1e-9){for(const x of rem)x.due=now+(x.due-now)*1.5;j.ext=(j.ext||0)+1;j.win=nw}else j.capHeld=true}save()}
async function worker(){for(;;){await sleep(2000);if(BUSY)continue;if(fs.existsSync(PAUSE))continue;for(const j of S.jobs)try{await replan(j)}catch(e){}
 const now=Date.now();let pick=null;
 for(const j of S.jobs){if(j.status==='done'||j.status==='error')continue;const st=j.steps.find(x=>!x.done);if(st&&st.awaitSig)continue;if(st&&st.due<=now&&(!pick||st.due<pick.st.due))pick={j,st}}
 if(!pick)continue;BUSY=true;try{pick.j.status='running';await ensureRelayers();await runStep(pick.j,pick.st);if(pick.j.status==='running')pick.j.status='queued'}catch(e){pick.st.tries=(pick.st.tries||0)+1;pick.st.err=String(e.message).slice(0,200);if(pick.st.tries>=4){pick.j.status='error'}else pick.j.status='queued';save();console.log('step fail',pick.j.id,pick.st.type,pick.st.err)}BUSY=false}}
// memo scanner: public memo bytes of every pool tx (ciphertext only; only the recipient key can open them)
const MF='giling2-memos.json';let MC={};try{MC=JSON.parse(fs.readFileSync(MF))}catch(e){}
async function memoScan(){const {evs}=await L.syncTree(conn);const out=[];
 for(const e of evs){if(MC[e.sig]===undefined){try{const t=await R(()=>conn.getTransaction(e.sig,{maxSupportedTransactionVersion:0}));const m=t.transaction.message,keys=m.staticAccountKeys;const ix=m.compiledInstructions.find(i=>keys[i.programIdIndex].equals(L.PID));const d=Buffer.from(ix.data);const pl=d.readUInt32LE(216);const o=216+4+pl;const ml=d.readUInt32LE(o);const mm=d.subarray(o+4,o+4+ml);MC[e.sig]=mm.every(x=>x===0)?'':mm.toString('hex');fs.writeFileSync(MF,JSON.stringify(MC))}catch(er){continue}}
  if(MC[e.sig])out.push({idx:e.idx,sig:e.sig,memo:MC[e.sig]})}return out}
const json=(res,c,o)=>{res.writeHead(c,{'content-type':'application/json'});res.end(JSON.stringify(o))};
const body=(req)=>new Promise(r=>{let b='';req.on('data',d=>b+=d);req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch(e){r({})}})});
const PAGE=fs.readFileSync('giling2-web.html','utf8');


// ---- rolling outflow cap (relay side, devnet). Public SOL leaving the pool per hour is limited, counted from chain (SCAN) plus what this relay already accepted. ----
const OUTCAP_SOL=+(process.env.GILING_OUT_CAP_SOL||1.0),OUTWIN=3600;const OUTACC=[];
function outflowNow(){const t=Date.now()/1000;let v=0;for(const x of Object.values(SCAN))if(x.pout>0&&t-x.t<OUTWIN)v+=x.pout;for(const a of OUTACC)if(t-a.t<OUTWIN&&!SCAN_HAS(a.sig))v+=a.v;return v/1e9}
function SCAN_HAS(sig){return !!(sig&&SCAN[sig])}
function capCheck(pubOutLamports){const used=outflowNow(),want=Number(pubOutLamports)/1e9;if(used+want>OUTCAP_SOL)return{ok:false,msg:`Outflow limit: at most ${OUTCAP_SOL} SOL can leave the pool per hour (${used.toFixed(3)} used). Try again later.`,used};return{ok:true,used}}
// ---- live pool feed: chain log subscription + reconcile + pending-job state, pushed over SSE ----
const FEED={reconAt:0,wsAt:0,subAt:0};const LIVE=new Set();let SEQ=0,LASTH='';
async function ingest(sig){if(SCAN[sig])return;for(let a=0;a<8;a++){try{const t=await conn.getTransaction(sig,{maxSupportedTransactionVersion:0});if(t){const keys=t.transaction.message.staticAccountKeys;const ix=t.transaction.message.compiledInstructions.find(i=>keys[i.programIdIndex].equals(L.PID));let pin=0,pout=0;if(ix){const d=Buffer.from(ix.data);if(d.length>184){pin=Number(d.readBigUInt64LE(168));pout=Number(d.readBigUInt64LE(176))}}SCAN[sig]={t:t.blockTime||Math.floor(Date.now()/1000),payer:keys[0].toBase58(),pin,pout};pushAll();return}}catch(e){}await sleep(800)}}
try{conn.onLogs(L.POOL,(l)=>{FEED.wsAt=Date.now();if(!l.err)ingest(l.signature).catch(()=>{});pushAll()},'confirmed');FEED.subAt=Date.now()}catch(e){}
function snap(sid,payer){let ownPayer=null;try{if(payer)ownPayer=new PublicKey(String(payer)).toBase58()}catch(e){}
 const a=poolActivity({scan:Object.values(SCAN),jobs:S.jobs,now:Date.now()/1000,resolve:(x)=>rootOf(x),ownPayer,ownSid:sid||null});
 return Object.assign(a,{ts:Date.now(),seq:++SEQ,feed:{chain_reconcile_age_s:FEED.reconAt?Math.round((Date.now()-FEED.reconAt)/1000):null,log_subscription:!!FEED.subAt,last_log_event_age_s:FEED.wsAt?Math.round((Date.now()-FEED.wsAt)/1000):null},
  scope:'Counts only. Our own test wallets count as one actor. Recipients and amounts are never included.'})}
function pushAll(){for(const c of LIVE){try{const d=snap(c.sid,c.payer);c.res.write('data: '+JSON.stringify(d)+'\n\n');c.last=Date.now()}catch(e){LIVE.delete(c)}}}
setInterval(()=>{if(!LIVE.size)return;const h=JSON.stringify([S.jobs.map(j=>[j.sid,j.status,j.steps.filter(x=>!x.done).length]),Object.keys(SCAN).length]);const now=Date.now();if(h!==LASTH){LASTH=h;pushAll()}else for(const c of LIVE)if(now-c.last>=2000){try{c.res.write('data: '+JSON.stringify(snap(c.sid,c.payer))+'\n\n');c.last=now}catch(e){LIVE.delete(c)}}},1000);
const srv=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://x');const ck=req.headers.cookie||'';
 if(u.searchParams.get('code')===CODE)res.setHeader('Set-Cookie',`demo=${CODE}; Path=/; HttpOnly; SameSite=Lax`);else if(!ck.split(';').some(c=>c.trim()==='demo='+CODE)){res.writeHead(403);return res.end('access code required')}
 if(u.pathname.startsWith('/vendor/')){const f='.'+u.pathname.replace(/\.\.+/g,'');try{const d=fs.readFileSync(f);res.writeHead(200,{'content-type':'application/javascript'});return res.end(d)}catch(e){res.writeHead(404);return res.end('nf')}}
 if(u.pathname==='/api/bench')return json(res,200,benchCollect());

 if(u.pathname==='/api/pool-activity'){const sid=String(u.searchParams.get('sid')||'').replace(/[^a-z0-9]/g,'').slice(0,32);return json(res,200,snap(sid,u.searchParams.get('payer')))}
 if(u.pathname==='/transparency'){res.writeHead(200,{'content-type':'text/html'});return res.end(fs.readFileSync('transparency.html','utf8'))}
 if(u.pathname==='/api/transparency'){let results={sections:[],limits:[],measured_at:'n/a'};try{results=JSON.parse(fs.readFileSync('transparency-results.json','utf8'))}catch(e){}const sn=snap('transparency',null);return json(res,200,{ok:true,live:{guess:sn.guess,ts:sn.ts,feed:sn.feed},results,program:String(L.PID),repo:'https://github.com/kulijarno/privacy-solana/tree/giling/devnet'})}
 if(u.pathname==='/api/pool-live'){const sid=String(u.searchParams.get('sid')||'').replace(/[^a-z0-9]/g,'').slice(0,32);res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache, no-transform','connection':'keep-alive','x-accel-buffering':'no'});const c={res,sid,payer:u.searchParams.get('payer'),last:Date.now()};LIVE.add(c);req.on('close',()=>LIVE.delete(c));res.write('retry: 2000\n\ndata: '+JSON.stringify(snap(c.sid,c.payer))+'\n\n');return}
 if(u.pathname==='/api/activity'){await profile();const t0=Date.now()/1000;const mine=(since)=>{const all=Object.values(SCAN).filter(x=>t0-x.t<since);return{deposits:all.filter(x=>x.pin>0).length,deposit_sol:all.filter(x=>x.pin>0).reduce((p,x)=>p+Number(x.pin),0)/1e9,exits:all.filter(x=>x.pout>0).length,exit_sol:all.filter(x=>x.pout>0).reduce((p,x)=>p+Number(x.pout),0)/1e9,inpool_txs:all.filter(x=>!(x.pin>0)&&!(x.pout>0)).length}};
  const ind24=(await indepExits(t0-86400)).length,ind7=(await indepExits(t0-7*86400)).length;let act;try{act=await getActivity()}catch(e){act={unavailable:true,error:String(e.message)}}
  return json(res,200,{ok:true,solana:act,pool:{network:'devnet',last_24h:mine(86400),last_7d:mine(7*86400),independent_exits_24h:ind24,independent_exits_7d:ind7}})}
 if(u.pathname==='/api/status'){await profile();const all=Object.values(SCAN).filter(x=>Date.now()/1000-x.t<7*86400);const dep=all.filter(x=>x.pin>0).length,ex=all.filter(x=>x.pout>0).length;const ind=(await indepExits(Date.now()/1000-7*86400)).length;return json(res,200,{anon_line:`anonymity set (last 7 days, read ${all.length} pool txs): ${dep} deposits, ${ex} exits, of which ${ind} exits from funders independent of yours. Most traffic is our own test traffic.`,pool_txs_7d:POOLTX,ok:true,network:'devnet',program:String(L.PID),pool:String(L.POOL),paused:fs.existsSync(PAUSE)})}
 if(u.pathname==='/'||u.pathname==='/index.html'){res.writeHead(200,{'content-type':'text/html'});return res.end(PAGE)}
if(u.pathname==='/api/quote'){const X=Math.round(+u.searchParams.get('sol')*1e9);if(!(X>0))return json(res,200,{ok:false,msg:'Enter an amount'});const to=String(u.searchParams.get('to')||'').trim();const wh=+u.searchParams.get('wait')||0;
  if(isCode(to)||isGp(to)){const q=quoteInt(X);return json(res,200,{ok:true,status:'internal',P:null,line:`From your pool balance: ${(X/1e9).toFixed(3)} SOL plus a 0.003 SOL fee. Recipient gets ${(X/1e9).toFixed(3)} SOL, amount hidden on-chain. The proof is made in your browser (about 15 s).`})}
  const r=await planQuote(X,wh);if(!r.ok)return json(res,200,r);if(r.net<=0)return json(res,200,{ok:false,msg:'Amount is below the smallest part size.'});return json(res,200,{ok:true,g:r.g,times_h:r.times_h,status:r.status,P:r.P,parts:r.N,wait_h:r.L,required_wait_h:r.Lreq??null,fees_sol:r.fees/1e9,you_pay_sol:r.D/1e9,recipient_gets_sol:r.net/1e9,mode:r.mode,scan:r.scan,indep_exits_7d:r.indep_exits_7d,line:quoteLine(r)+` Pool limit: at most ${OUTCAP_SOL} SOL can leave per hour, so very large sends take longer.`,message:r.message,outflow_cap_sol_per_hour:OUTCAP_SOL})}
  if(u.pathname==='/api/plan'){const T=Math.round(+u.searchParams.get('sol')*1e9),W=+u.searchParams.get('win')||15;const g=plan(T);const prof=await profile();const t=drawTimes(g.length,W,prof);
  const by={};g.forEach(x=>by[x/1e9]=(by[x/1e9]||0)+1);return json(res,200,{grains:by,n:g.length,sum_sol:g.reduce((a,b)=>a+b,0)/1e9,fee_split_total_sol:g.length*3e6/1e9,fee_exit_total_sol:g.length*3e6/1e9,source_note_needed_sol:(g.reduce((a,b)=>a+b,0)+g.length*3e6)/1e9,net_to_recipient_sol:(g.reduce((a,b)=>a+b,0)-g.length*3e6)/1e9,exit_offsets_min:t.map(x=>+(x/60).toFixed(1)),rho_gate:{value:+gateRho(g.length,prof,W).toFixed(3),pool_tx_per_window_est:+(POOLTX/7*(W/1440)).toFixed(1),note:'grains/(grains+expected pool txs in window). Pool txs on devnet are mostly test traffic, not independent users.'},profile_source:'hour-of-day histogram of public pool txs, last 7 days, 5% floor, compressed onto the window'})}
 if(u.pathname==='/api/state'){const sid=u.searchParams.get('sid')||'';const s=sess(sid);const jobs=S.jobs.filter(j=>j.sid===sid).slice(-8).map(j=>({id:j.id,kind:j.kind,status:j.status,steps:j.steps.map(x=>({type:x.type,k:x.k,done:!!x.done,due_in_s:x.done?0:Math.max(0,Math.round((x.due-Date.now())/1000)),sig:x.sig,err:x.err,prove_ms:x.prove_ms,net:x.net}))}));
  const pj=S.jobs.filter(j=>j.sid===sid&&j.kind==='pay').slice(-1)[0];const pay=pj?{id:pj.id,status:pj.status==='done'?'done':(pj.steps.find(x=>x.type==='deposit').done?'sending':'queued'),done_parts:pj.steps.filter(x=>(x.type==='exit'||x.type==='send')&&x.done).length,parts:pj.steps.filter(x=>x.type==='exit'||x.type==='send').length,await_sig:!!pj.steps.find(x=>x.type==='deposit'&&x.awaitSig&&!x.done),recipient:pj.recipient,internal:!!pj.internal,P0:pj.P0,P_now:pj.P_now,color:pj.status_color,extended:pj.ext||0,mode:pj.mode,newaddr:!!pj.newkey,failed:pj.status==='error',next_in_s:Math.min(...pj.steps.filter(x=>(x.type==='exit'||x.type==='send')&&!x.done).map(x=>Math.max(0,Math.round((x.due-Date.now())/1000))).concat([1e9])),txs:pj.steps.filter(x=>x.sig&&x.type!=='split').map(x=>({type:x.type,sig:x.sig}))}:null;
  return json(res,200,{sid,pay,receive_code:sid,balance_sol:Number(bal(s))/1e9,notes:s.notes.map(n=>({id:n.id,sol:Number(n.amt)/1e9,ready:n.idx!=null,locked:!!n.lock})),jobs,paused:fs.existsSync(PAUSE),deposited_sol:s.deposited/1e9})}
 if(u.pathname.startsWith('/zk/')){const f='zk/'+u.pathname.slice(4).replace(/[^A-Za-z0-9._-]/g,'');try{const d=fs.readFileSync(f);res.writeHead(200,{'content-type':f.endsWith('.wasm')?'application/wasm':f.endsWith('.js')?'application/javascript':f.endsWith('.json')?'application/json':f.endsWith('.html')?'text/html':'application/octet-stream','cache-control':(f.endsWith('.js')?'no-cache':'public, max-age=3600')});return res.end(d)}catch(e){res.writeHead(404);return res.end('nf')}}
 if(u.pathname==='/api/leaves'){const {tree}=await L.syncTree(conn);const lv=[];for(let i=0;i<tree.leaves.length;i++)lv.push(tree.leaves[i]===undefined?'0':String(tree.leaves[i]));return json(res,200,{ok:true,n:lv.length,leaves:lv,program:String(L.PID)})}
 if(u.pathname==='/api/memos'){const items=await memoScan();return json(res,200,{ok:true,count:items.length,items})}
 if(req.method==='POST'){const b=await body(req);const sid=String(b.sid||'');if(!/^[a-z0-9]{8,32}$/.test(sid))return json(res,400,{error:'bad sid'});const s=sess(sid);const mkjob=(kind,steps,extra={})=>{const j={id:S.seq++,sid,kind,status:'queued',steps,cur:null,gn:[],...extra};S.jobs.push(j);save();return j};
  if(u.pathname==='/api/relay'){try{if(BigInt(b.pubIn)!==0n)return json(res,400,{error:'relay does not carry deposits'});const pr=Buffer.from(String(b.proof),'hex'),mm=Buffer.from(String(b.memo||'').padEnd(L.MEMO_LEN*2,'0'),'hex');if(pr.length!==324||mm.length!==L.MEMO_LEN)return json(res,400,{error:'bad proof or memo length'});
   const pubOut=BigInt(b.pubOut);const rcp=new PublicKey(String(b.recipient));{const c=capCheck(pubOut);if(!c.ok)return json(res,429,{error:c.msg})}await ensureRelayers();const rel=KP(S.rels[Math.floor(Math.random()*3)]);
   {const t=new Transaction().add(cuIx,L.ix({root:BigInt(b.root),nfs:b.nfs.map(BigInt),ocs:b.ocs.map(BigInt),pubIn:0n,pubOut,rh:BigInt(b.rh),proof:pr,memo:mm,recipient:rcp,relayer:rel.publicKey}));t.feePayer=rel.publicKey;t.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;t.sign(rel);const sim=await conn.simulateTransaction(t);if(sim.value.err)return json(res,400,{error:'simulation failed: '+JSON.stringify(sim.value.err),logs:(sim.value.logs||[]).slice(-4)})}
   const sig=await sendTx([cuIx,L.ix({root:BigInt(b.root),nfs:b.nfs.map(BigInt),ocs:b.ocs.map(BigInt),pubIn:0n,pubOut,rh:BigInt(b.rh),proof:pr,memo:mm,recipient:rcp,relayer:rel.publicKey})],rel);OUTACC.push({t:Date.now()/1000,v:Number(pubOut),sig});return json(res,200,{ok:true,sig})}catch(e){return json(res,400,{error:String(e.message).slice(0,200)})}}
  if(u.pathname==='/api/nfspent'){const out={};for(const x of (Array.isArray(b.nfs)?b.nfs:[]).slice(0,50)){try{const n=BigInt(x);const pda=PK2.findProgramAddressSync([Buffer.from('nf'),L.le(n)],L.PID)[0];out[x]=!!(await R(()=>conn.getAccountInfo(pda)))}catch(e){out[x]=null}}return json(res,200,{ok:true,spent:out})}
  if(u.pathname==='/api/withdraw'){let sk,to,nt;try{sk=BigInt(b.sk);to=new PublicKey(String(b.to)).toBase58();nt={amt:BigInt(b.note.amt),blind:BigInt(b.note.blind),idx:Number(b.note.idx)}}catch(e){return json(res,400,{error:'bad request'})}{const c=capCheck(nt.amt);if(!c.ok)return json(res,429,{error:c.msg})}
   if(nt.amt<=F)return json(res,400,{error:'note too small'});const pk=L.H(sk,0);nt.pk=pk;
   if(BUSY)return json(res,429,{error:'server busy, try again in a few seconds'});BUSY=true;try{await sync();if(TREE.leaves[nt.idx]!==L.commit(nt))return json(res,400,{error:'note not found on chain with these values'});
    const nf=L.H(sk,nt.blind,nt.idx);const pda=PK2.findProgramAddressSync([Buffer.from('nf'),L.le(nf)],L.PID)[0];if(await R(()=>conn.getAccountInfo(pda)))return json(res,400,{error:'this note is already spent'});
    await ensureRelayers();const rel=KP(S.rels[Math.floor(Math.random()*3)]);const W=nt.amt-F;const st={};
    const r=await spend({ins:[{note:nt,sk,idx:nt.idx}],outs:[L.note(0,pk),L.note(0,pk)],pubOut:W,rcp:new PublicKey(to),payer:rel,job:null,step:st});
    return json(res,200,{ok:true,sig:r.sig,net_sol:Number(W)/1e9,prove_ms:r.prove_ms})}catch(e){return json(res,500,{error:String(e.message).slice(0,160)})}finally{BUSY=false;delete S.pendTmp}}
  if(u.pathname==='/api/deposit-tx'){const j=S.jobs.filter(x=>x.sid===sid&&x.kind==='pay'&&x.status!=='done'&&x.status!=='error').slice(-1)[0];const st=j&&j.steps.find(x=>x.type==='deposit'&&x.awaitSig&&!x.done);if(!st)return json(res,400,{error:'no deposit waiting for a signature'});
   const wpk=new PublicKey(st.wallet);const D=BigInt(st.D);const bal=await R(()=>conn.getBalance(wpk));if(BigInt(bal)<D+10000n)return json(res,400,{error:'Your wallet has '+(bal/1e9).toFixed(3)+' devnet SOL, needs about '+(Number(D)/1e9+0.00001).toFixed(3)+'.'});
   BUSY=true;try{await sync();const idx=TREE.leaves.length;const A=L.note(D-F,KK(s).pk),Z=L.note(0,KK(s).pk);const dum=Keypair.generate().publicKey;const rh=L.rhash(dum);const p=L.prove({tree:TREE,ins:[],outs:[A,Z],pubIn:D,pubOut:0n,rh});
    const tx=new Transaction().add(cuIx,L.ix({root:p.root,nfs:p.nfs,ocs:p.ocs,pubIn:D,pubOut:0n,rh,proof:p.proof,memo,recipient:dum,relayer:wpk}));tx.feePayer=wpk;tx.recentBlockhash=(await R(()=>conn.getLatestBlockhash())).blockhash;
    st.tmp={A:ns(A),idx,oc0:String(L.commit(A))};save();return json(res,200,{tx:tx.serialize({requireAllSignatures:false}).toString('base64'),amount_sol:Number(D)/1e9})}finally{BUSY=false}}
  if(u.pathname==='/api/deposit-submit'){const j=S.jobs.filter(x=>x.sid===sid&&x.kind==='pay'&&x.status!=='done'&&x.status!=='error').slice(-1)[0];const st=j&&j.steps.find(x=>x.type==='deposit'&&x.awaitSig&&!x.done&&x.tmp);if(!st)return json(res,400,{error:'nothing to submit'});
   BUSY=true;try{const raw=Buffer.from(String(b.tx||''),'base64');let sig;try{sig=await conn.sendRawTransaction(raw)}catch(e){return json(res,400,{error:'Network rejected the signed deposit: '+String(e.message).slice(0,120)})}
    let ok=false;for(let a=0;a<60;a++){const sts=await R(()=>conn.getSignatureStatuses([sig]));const v=sts.value[0];if(v&&v.err)return json(res,400,{error:'Deposit failed on-chain.'});if(v&&(v.confirmationStatus==='confirmed'||v.confirmationStatus==='finalized')){ok=true;break}await sleep(1200)}
    if(!ok)return json(res,400,{error:'Deposit not confirmed yet, try again.'});await sync();if(String(TREE.leaves[st.tmp.idx])!==st.tmp.oc0)return json(res,400,{error:'Deposit landed differently than expected.'});
    const an={id:S.nid++,...st.tmp.A,idx:st.tmp.idx,lock:j.id};j.cur=an.id;s.notes.push(an);const dl=Date.now()-(j.created||Date.now());for(const x of j.steps)if(!x.done)x.due+=dl;delete st.awaitSig;finish(j,st,{sig,prove_ms:0,total_ms:0});return json(res,200,{ok:true,sig})}finally{BUSY=false}}
  if(u.pathname==='/api/pay'){const X=Math.round(+b.sol*1e9);const raw=String(b.recipient||'').trim();let rc=null,toSid=null,newkey=null;let wal=null;try{if(b.wallet)wal=new PublicKey(String(b.wallet)).toBase58()}catch(e){}
   if(!raw){const k=Keypair.generate();rc=k.publicKey.toBase58();newkey=Array.from(k.secretKey)}else if((isCode(raw)&&raw!==sid)||isGp(raw))toSid=raw;else{try{rc=new PublicKey(raw).toBase58()}catch(e){return json(res,400,{error:'That is not a valid Solana address or receive code.'})}}
   if(!(X>0))return json(res,400,{error:'Enter an amount.'});const q=toSid?quoteInt(X):{n:1,net:1,D:0};{const fe=(toSid&&!wal)?await fundsErr(q.D):null;if(fe)return json(res,400,{error:fe})}
   if(S.jobs.some(j=>j.sid===sid&&j.kind==='pay'&&j.status!=='done'&&j.status!=='error'))return json(res,400,{error:'A payment is already in progress.'});
   const now=Date.now();let pq=null;if(!toSid){pq=await planQuote(X,+b.wait||0);if(!pq.ok)return json(res,400,{error:pq.msg});if(pq.status!=='green'&&!(Math.abs(+b.confirm_p-pq.P)<0.002||(pq.P>=0.999&&+b.confirm_p>=0.999)))return json(res,400,{error:'Please confirm the shown guess probability ('+(pq.P*100).toFixed(1)+'%) to send.',need_confirm:true,P:pq.P});const fe=wal?null:await fundsErr(pq.D);if(fe)return json(res,400,{error:fe})}
   s.deposited+=(pq?pq.D:q.D);const steps=[{type:'deposit',D:String(pq?pq.D:q.D),due:now}];let j;
   if(toSid){steps.push({type:'send',a:String(X),to:toSid,due:now});j=mkjob('pay',steps,{recipient:toSid,internal:true})}
   else{pq.g.forEach((x,k)=>steps.push({type:'split',k,g:String(x),due:now}));
    pq.g.forEach((x,k)=>steps.push({type:'exit',k,due:now+Math.round(pq.times_h[k]*3600e3)+12000+pq.N*9000,rel:Math.floor(Math.random()*3)}));
    j=mkjob('pay',steps,{recipient:rc,win:pq.L,newkey,t0:now,P0:pq.P,P_now:pq.P,status_color:pq.status,mode:pq.mode,V:pq.V||X/1e9,ext:0,capH:(Number(b.wait)>0?Number(b.wait):Infinity),prof:pq.prof||null,exitorder:pq.g})}
   j.created=Date.now();if(wal){j.steps[0].awaitSig=true;j.steps[0].wallet=wal;j.wallet=wal}save();
   return json(res,200,{ok:true,job:j.id,recipient:rc||toSid,new_address:!!newkey})}
  if(u.pathname==='/api/key'){const pj=S.jobs.filter(j=>j.sid===sid&&j.kind==='pay'&&j.newkey).slice(-1)[0];return json(res,200,pj?{address:pj.recipient,secret_key_json:pj.newkey,note:'devnet test key'}:{error:'none'})}
  if(u.pathname==='/api/deposit'){const D=Math.round(+b.sol*1e9);if(!(D>=20000000&&D<=MAXDEP))return json(res,400,{error:'deposit 0.02 to 0.1 SOL (devnet)'});if(s.deposited+D>MAXSESS)return json(res,400,{error:'session devnet limit reached'});
   s.deposited+=D;const j=mkjob('deposit',[{type:'deposit',D:String(D),due:Date.now()}]);return json(res,200,{ok:true,job:j.id,note:'deposit amount is public on-chain. You get a note of deposit minus 0.003 SOL fee.'})}
  if(u.pathname==='/api/send'){const a=BigInt(Math.round(+b.sol*1e9)),to=String(b.to||'');if(!S.sess[to]||to===sid)return json(res,400,{error:'unknown receive code'});
   const src=s.notes.filter(n=>n.idx!=null&&!n.lock&&BigInt(n.amt)>=a+F).sort((x,y)=>Number(BigInt(x.amt)-BigInt(y.amt)))[0];if(!src)return json(res,400,{error:'no single free note covers amount + 0.003 fee'});
   src.lock=-1;const j=mkjob('send',[{type:'send',src:src.id,a:String(a),to,due:Date.now()}]);src.lock=j.id;save();return json(res,200,{ok:true,job:j.id,note:'amount hidden on-chain. Delivery of the note to the receive code is server-side in this demo (no encrypted memo yet).'})}
  if(u.pathname==='/api/exit'){const T=Math.round(+b.sol*1e9),W=Math.max(1,Math.min(180,+b.win||15));let rc;try{rc=new PublicKey(String(b.recipient)).toBase58()}catch(e){return json(res,400,{error:'bad recipient address'})}
   const g=plan(T);if(!g.length)return json(res,400,{error:'amount too small (min grain 0.005 SOL)'});const need=BigInt(g.reduce((a,x)=>a+x,0)+g.length*Number(F));
   const src=s.notes.filter(n=>n.idx!=null&&!n.lock&&BigInt(n.amt)>=need).sort((x,y)=>Number(BigInt(x.amt)-BigInt(y.amt)))[0];if(!src)return json(res,400,{error:'need a single free note >= '+Number(need)/1e9+' SOL (merge not built). Deposit once with enough.'});
   const prof=await profile();const t=drawTimes(g.length,W,prof);const now=Date.now();const order=g.map((x,i)=>i);
   const steps=g.map((x,k)=>({type:'split',k,g:String(x),due:now}));t.forEach((off,k)=>steps.push({type:'exit',k,due:now+off*1000+Math.floor(Math.random()*5)*1000+g.length*8000,rel:Math.floor(Math.random()*3)}));
   const j=mkjob('exit',steps,{recipient:rc,win:W});j.cur=src.id;src.lock=j.id;save();return json(res,200,{ok:true,job:j.id,grains:g.length,window_min:W,gate_rho:+gateRho(g.length,prof,W).toFixed(3)})}}
 res.writeHead(404);res.end('nf')}catch(e){try{json(res,500,{error:String(e.message).slice(0,200)})}catch(_){}}});
srv.listen(PORT,'127.0.0.1',()=>console.log('GILING v2 web on',PORT));
worker();scanLoop();
