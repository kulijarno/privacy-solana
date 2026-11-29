# SIMULATION (bukan data on-chain): efek split-note pada anonymity. Parameter = parameter web yang sebenarnya.
import random, statistics, sys
def run(rate_per_hr, wmin, wmax, split, hours=24, seed=1, maxn=10, spread=0):
    rnd=random.Random(seed); T=hours*3600
    users=[]; t=0
    while True:
        t+=rnd.expovariate(rate_per_hr/3600)
        if t>T: break
        if split:
            r=rnd.random(); n=1 if r<.45 else 2 if r<.65 else 3 if r<.77 else rnd.randint(4,maxn)
        else: n=1
        deps=[]; tt=t
        for k in range(n):
            deps.append(tt); tt+=rnd.uniform(5,20)
        wds=sorted(deps[k]+rnd.uniform(wmin,wmax+spread*(n-1))+(0 if spread else k*rnd.uniform(15,45)) for k in range(n))
        users.append((deps,wds))
    hits=0; tot=0; cand_sizes=[]
    for i,(deps,wds) in enumerate(users):
        m=len(wds)
        # attacker kenal m (jumlah withdraw ke 1 alamat) + waktu; kandidat: user dgn n==m, semua withdraw >= deposit terakhir+wmin, <= deposit pertama+wmax+m*45+20
        cands=[j for j,(d,_) in enumerate(users) if len(d)==m and wds[0]>=d[-1]+wmin-1 and wds[-1]<=d[0]+wmax+spread*(m-1)+(0 if spread else m*45)+m*20]
        if i not in cands: continue
        cand_sizes.append(len(cands)); tot+=1
        # tebakan terbaik: kandidat dengan selisih waktu rata2 paling dekat ke tengah jendela
        mid=(wmin+wmax)/2
        score=lambda j: abs(sum(wds[k]-users[j][0][k] for k in range(m))/m-mid)
        best=min(cands,key=score)
        hits+= (best==i)
    return tot,hits/tot if tot else 0,statistics.median(cand_sizes),min(cand_sizes)
import sys
if len(sys.argv)>1: pass
print("rate/jam | delay | mode | users | top1 | median_kandidat")
if len(sys.argv)>1:
  print("MITIGASI spread (menit tambahan per note) | rate | top1 | median_kandidat  [delay 1-3 jam, split]")
  for sp in (0,1800,3600,7200):
    for rate in (60,300):
      n,t1,med,mn=run(rate,3600,10800,True,spread=sp); print(f"{sp//60:4d} mnt | {rate:4d}/jam | {t1*100:5.1f}% | {med}")
else:
  for rate in (10,60,300):
    for (wmin,wmax,lab) in ((60,180,'60-180s'),(3600,10800,'1-3 jam')):
      for split in (False,True):
          n,top1,med,mn=run(rate,wmin,wmax,split)
          print(f"{rate:4d} | {lab:8s} | {'split' if split else '1-note'} | {n:5d} | {top1*100:5.1f}% | {med}")
  
