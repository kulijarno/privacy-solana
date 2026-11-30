# GILING v2 T1/T2/T5 SIMULATION (synthetic background, labeled). Adversary = posterior w/(w+lambda) with TRUE bg law (strong).
import numpy as np, json, sys
rng=np.random.default_rng(int(sys.argv[1]) if len(sys.argv)>1 else 7)
H=24*10; T0=H/2; L=72.0
SH={1:.05,10:.15,100:.30,500:.50}; RATE=1400.0; V=1000
def dn(h): return 1+0.6*np.cos(2*np.pi*((np.asarray(h)%24)-14)/24)
def bg(d):
    lam=RATE*SH[d]/d
    c=rng.poisson(lam*dn(np.arange(H*4)/4.0)/4.0)
    return np.array([i/4.0+rng.random()/4.0 for i,k in enumerate(c) for _ in range(k)]),lam
# T2 planner
def plan(Vv,shares):
    Z=sum(shares.values()); return {d:max(0,round(Vv*s/Z/d)) for d,s in shares.items()}
# T1 rate estimator: from 7 prior days of public events, hour-of-day histogram, floor
def est_profile(d):
    ev=[]
    for _ in range(1):
        lam=RATE*SH[d]/d
        c=rng.poisson(lam*dn(np.arange(24*7*4)/4.0)/4.0)
        ev=np.array([i/4.0+rng.random()/4.0 for i,k in enumerate(c) for _ in range(k)])
    h=np.bincount((ev%24).astype(int),minlength=24).astype(float)/7.0
    h=np.maximum(h,0.05*max(h.max(),1e-9)+1e-9)   # floor
    return h
def prof_density(t,h):
    inw=(t>=T0)&(t<T0+L); xs=np.arange(T0,T0+L,0.25); Z=h[(xs%24).astype(int)].sum()*0.25
    return np.where(inw,h[(np.asarray(t)%24).astype(int)]/Z,0.0)
def times(n,law,h=None):
    if law=='uniform': return T0+rng.random(n)*L
    if law=='expo': return T0+np.minimum(rng.exponential(L/4.6,n),L)
    out=[]
    while len(out)<n:
        t=T0+rng.random()*L
        if rng.random()<h[int(t%24)]/h.max(): out.append(t)
    return np.array(out)
def dens(t,law,h=None):
    inw=(t>=T0)&(t<T0+L)
    if law=='uniform': return np.where(inw,1.0/L,0.0)
    if law=='expo': D=L/4.6; return np.where(inw,np.exp(-(t-T0)/D)/D/(1-np.exp(-4.6)),0.0)
    return prof_density(t,h)
def trial(pl,law):
    best=-1;bw=0
    for d,n in pl.items():
        if n==0: continue
        b,lam=bg(d); h=est_profile(d) if law=='follow_est' else (np.array([ (dn(x)) for x in range(24)]) if law=='follow_true' else None)
        lw_=law if law in('uniform','expo') else 'prof'
        w=times(n,'prof',h) if lw_=='prof' else times(n,lw_)
        ts=np.concatenate([b,w]); isw=np.r_[np.zeros(len(b)),np.ones(n)]
        lb=lam*dn(ts); lwv=n*(prof_density(ts,h) if lw_=='prof' else dens(ts,lw_))
        post=lwv/(lwv+lb); m=post.max(); c=np.where(post>=m*(1-1e-9))[0]; g=int(rng.choice(c))
        if post[g]>best: best=post[g]; bw=isw[g]
    return bw
res={}
plans={"single 10x100":{100:10},"mirror":plan(V,SH)}
assert plans["mirror"]=={1:50,10:15,100:3,500:1}, plans["mirror"]   # T2 check: planner output == plan
N=int(sys.argv[2]) if len(sys.argv)>2 else 200
for nm,pl in plans.items():
    for law in('uniform','expo','follow_est','follow_true'):
        r=[trial(pl,law) for _ in range(N)]; p=np.mean(r); se=np.sqrt(p*(1-p)/N)
        res[f"{nm}|{law}"]=(p,se); print(f"{nm:14s} {law:12s} top1 {p:.3f} +-{se:.3f} (N={N})",flush=True)
B=RATE*L; print("theory floor mirror V/(V+B)=%.4f ; single100 V/(V+.3B)=%.4f; 1.5x floor=%.4f"%(V/(V+B),V/(V+.3*B),1.5*V/(V+B)))
json.dump(res,open('/downloads/giling/v2_sim_result.json','w'))
# T5 gate log: rho_d(t)=Vrem/(Vrem+Lambda(t,t+hor)), delay grain if rho>target
tg=0.0105;hor=72.0;vrem=V;log=[]
for t in np.arange(0,24,2.0):
    for d in (1,10,100,500):
        Vd=vrem*SH[d]; Lam=sum(RATE*SH[d]*dn(x)/1 for x in np.arange(T0+t,T0+t+hor,0.25))*0.25
        rho=Vd/(Vd+Lam); log.append({"t":float(t),"d":d,"rho":round(float(rho),4),"decision":"release" if rho<=tg else "delay"})
json.dump(log,open('/downloads/giling/v2_gate_log.json','w'),indent=0)
print("T5 gate: ",sum(1 for x in log if x['decision']=='release'),"release /",len(log),"decisions (target",tg,", horizon",hor,"h); sample",log[:4])
