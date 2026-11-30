# W1 SIMULATION (simulated independence): 5 senders, 5 payments each, over 24h. Adversary guesses the SENDER cluster of each exit.
# fund-once: sender deposits once at random t0, all 5 exits spread over the day (in-pool transfers hide nothing about the exit time).
# refund: sender makes a fresh deposit shortly (<=1h) before each exit. Background deposits B/h (independent), exit lag law = uniform(0,L).
# Adversary: candidates = deposits in the L-hour window before the exit; picks the cluster with most candidate deposits (ties random).
import random,json
def trial(mode,B,L,rng):
    dep=[]  # (t,cluster)
    exits=[]
    for s in range(5):
        if mode=='once':
            t0=rng.uniform(0,6); dep.append((t0,s))
            for k in range(5): exits.append((t0+rng.uniform(0,24),s))
        else:
            for k in range(5):
                te=rng.uniform(6,30); dep.append((te-rng.uniform(0,L),s)); exits.append((te,s))
    t=0
    while True:
        t+=rng.expovariate(B)
        if t>60: break
        dep.append((t,-1))
    ok=0
    for te,s in exits:
        c={}
        for td,cl in dep:
            if te-L-24*(mode=='once')<=td<=te: c[cl]=c.get(cl,0)+1
        # exits by senders: adversary picks among sender clusters only if distinguishable; background has no cluster label so pick weighted by deposits
        tot=sum(c.values()); 
        if tot==0: continue
        # weighted guess over deposits (best single-deposit guess), success if guessed deposit belongs to true sender
        ok+=c.get(s,0)/tot
    return ok/len(exits)
rng=random.Random(7); out={}
for mode in('once','refund'):
  for B in(0.5,2,10):
    for L in(1,6,24):
        n=400; out[f"{mode} B={B} L={L}"]=round(sum(trial(mode,B,L,rng) for _ in range(n))/n,3)
print(json.dumps(out,indent=1)); json.dump(out,open('/downloads/giling/w1-sim-result.json','w'))
