// Aggregate-only pool activity. No per-user data leaves this function: only counts.
// scan: [{t,payer,pin,pout}] from chain; jobs: server job list [{sid,status,steps:[{type,done}]}]
// resolve(addr) -> funding-root label | 'pending'. OURS labels collapse into ONE actor.
export const OURS=new Set(['6FW9','6chm']);
export function poolActivity({scan,jobs,now,resolve,ownPayer,ownSid}){
  const lab=(a)=>{const r=resolve(a);return r==='pending'?'pending':OURS.has(r)?'ours':r};
  const own=ownPayer?lab(ownPayer):'ours';
  const win=(sec)=>{const set=new Set();let pend=0,txs=0;
    for(const x of scan){if(now-x.t>=sec)continue;if(!(x.pin>0||x.pout>0))continue;txs++;const l=lab(x.payer);if(l==='pending'){pend++;continue}set.add(l)}
    const indep=[...set].filter(l=>l!==own).length;return{actors:set.size,independent_of_you:indep,unresolved_txs:pend,deposit_exit_txs:txs}};
  const w={m15:win(900),h1:win(3600),h24:win(86400)};
  const waitSids=new Set(),waitOther=new Set();let parts=0;
  for(const j of jobs||[]){if(j.status==='done'||j.status==='error')continue;const q=(j.steps||[]).filter(s=>(s.type==='exit'||s.type==='send')&&!s.done).length;if(!q)continue;parts+=q;waitSids.add(j.sid);if(j.sid!==ownSid)waitOther.add(j.sid)}
  // V/(V+B) with V=1 (your send as one unit) and B = independent actors seen in the last hour. Unit weights: a simplification.
  const B=w.h1.independent_of_you;const P=1/(1+B);
  const need=(target)=>{const n=Math.ceil(1/target-1);return Math.max(0,n-B)};
  return{windows:w,waiting:{users:waitSids.size,independent_users:waitOther.size,parts},
    guess:{basis_window:'1 h',B,P:+P.toFixed(4),more_for_10pct:need(0.10),more_for_1pct:need(0.01),formula:'V/(V+B), V=1 (your send), B=independent actors active in the last hour'}}}
