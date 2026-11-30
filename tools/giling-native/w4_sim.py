# W4/M3 SIMULATION (state machine, no chain): hash-locked LP bridge. User locks note value in pool escrow under H(s) with timeout T; LP pays recipient R from its own funds,
# then reveals s on-chain to claim the escrow. Failure injected at each step; check nobody loses funds. NOT an on-chain test.
import json
def run(fail):
    st={'escrow':1000,'user':0,'lp':0,'R':0,'revealed':False}
    # step1 user locks (always ok)
    if fail=='lp_never_pays': pass            # LP offline: after T user reclaims
    else:
        st['R']+=1000; st['lp']-=1000          # step2 LP pays R
        if fail=='lp_crash_before_claim': pass # LP paid but never claims: escrow expires -> user reclaims => user gains, LP loses (LP risk!)
        else: st['lp']+=1000; st['escrow']=0   # step3 LP reveals s and claims
    if st['escrow']>0: st['user']+=st['escrow']; st['escrow']=0   # timeout refund
    return st
out={}
for f in('none','lp_never_pays','lp_crash_before_claim'):
    s=run(f); out[f]=dict(s,net_user=s['user']-1000+s['R']*0, user_value_received=s['R']+s['user'],lp_net=s['lp'])
out['note']="user never loses (receives R payment or refund). LP can lose if it pays then fails to claim before T: LP must claim with margin before T; real design needs LP bond/short timeout. LP sees: amount, R, payment time, hash lock; NOT which pool deposit funded it only if lock is created via a pool proof (not built). Cross-chain/LP custody NOT tested on chain."
print(json.dumps(out,indent=1));json.dump(out,open('/downloads/giling/w4-sim-result.json','w'))
