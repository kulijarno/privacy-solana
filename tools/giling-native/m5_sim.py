# M5 SIMULATION (simulated independence): repeated payments from one sender S to one recipient R.
# Each payment: sender deposit hidden among K other equal deposits in the window (K ~ Poisson(B*L)). Adversary intersects candidate depositors across the n payments
# (background depositors are fresh random wallets each time, so a wallet recurring in all n windows is S). Metric: P(adversary names S).
import random,json,math
def pois(l,r):
    L=math.exp(-l);k=0;p=1
    while True:
        p*=r.random()
        if p<=L:return k
        k+=1
        if k>200:return k
r=random.Random(3);out={}
pool=40  # distinct active background wallets (finite population => recurrence by chance)
for B,L in((0.5,6),(2,6),(10,6)):
  for n in(1,2,3,5,10):
    ok=0;T=1000
    for _ in range(T):
        cand=None
        for i in range(n):
            k=pois(B*L,r);s={'S'}|{r.randrange(pool) for _ in range(k)}
            cand=s if cand is None else cand&s
        ok+= 1/len(cand)
    out[f"B={B} L={L} n={n}"]=round(ok/T,3)
print(json.dumps(out,indent=1));json.dump(out,open('/downloads/giling/m5-sim-result.json','w'))
