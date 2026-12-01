// Pure invariant checks for the giling pool (devnet). No network here, so tests can feed fake data.
// rec = {sig, idx, root, nf0, nf1, oc0, oc1, pubIn, pubOut, poolPre, poolPost, recipientDelta|null}
// ctx = {rent, poolNow, fee, rootAccept, H, zeros, depth}
export function checkInvariants(recs, ctx){
  const v=[];const bad=(inv,sig,msg)=>v.push({inv,sig,msg});
  const R=[...recs].sort((a,b)=>a.idx-b.idx);
  // frontier tree, same algorithm as the program
  const filled=[],roots=[];let n=0;
  const empty=ctx.H(ctx.zeros[ctx.depth-1],ctx.zeros[ctx.depth-1]);roots.push(empty);
  const insert=(leaf)=>{let cur=leaf,i=n;for(let k=0;k<ctx.depth;k++){if(i%2===0){filled[k]=cur;cur=ctx.H(cur,ctx.zeros[k])}else cur=ctx.H(filled[k],cur);i=Math.floor(i/2)}n++;roots.push(cur)};
  const seen=new Map();let sumIn=0n,sumOut=0n,sumFee=0n;
  for(const r of R){
    // I1 nullifier spent once
    for(const nf of [r.nf0,r.nf1]){if(seen.has(nf))bad('nullifier-once',r.sig,'nullifier reused, first in '+seen.get(nf));else seen.set(nf,r.sig)}
    if(r.nf0===r.nf1)bad('nullifier-once',r.sig,'nf0 equals nf1 in one tx');
    // I2 root was one of the newest rootAccept roots at that time
    const recent=roots.slice(-ctx.rootAccept);
    if(!recent.includes(r.root))bad('root-in-history',r.sig,'root not among the newest '+ctx.rootAccept+' roots');
    // I3 fee and pool delta: pool change = public_in - public_out - fee
    const want=r.pubIn-r.pubOut-ctx.fee, got=r.poolPost-r.poolPre;
    if(got!==want)bad('pool-delta-and-fee',r.sig,'pool changed by '+got+', expected '+want+' (fee '+ctx.fee+')');
    // I4 a withdraw cannot exceed what the pool held above rent
    if(r.pubOut>0n && r.pubOut+ctx.fee>r.poolPre-ctx.rent)bad('withdraw-within-pool',r.sig,'public_out plus fee exceeds pool balance above rent');
    if(r.recipientDelta!==null&&r.pubOut>0n&&r.recipientDelta!==r.pubOut)bad('recipient-paid-exact',r.sig,'recipient got '+r.recipientDelta+', proof says '+r.pubOut);
    sumIn+=r.pubIn;sumOut+=r.pubOut;sumFee+=ctx.fee;
    insert(r.oc0);insert(r.oc1);
  }
  // I5 conservation: live pool lamports = rent + deposits - withdrawals - fees
  const expect=ctx.rent+sumIn-sumOut-sumFee;
  if(ctx.poolNow!==undefined&&ctx.poolNow!==expect)bad('pool-lamports-conserved','-','pool holds '+ctx.poolNow+', ledger says '+expect+' (diff '+(ctx.poolNow-expect)+')');
  if(sumOut>sumIn)bad('exits-le-deposits','-','total exits '+sumOut+' exceed total deposits '+sumIn);
  return {violations:v,txs:R.length,sumIn,sumOut,sumFee,expect};
}
