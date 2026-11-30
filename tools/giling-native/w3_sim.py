# W3: exit-delay law, follow-the-background-rate vs uniform delay. SIMULATION (labelled), my own adversary.
# Background exits of the SAME grain arrive as an inhomogeneous Poisson process with a diurnal profile.
# Adversary sees the user's deposit time t0 and all exits of that grain in the window, computes the posterior
# P(exit e is the user's) proportional to f_user(t_e - t0) / lambda_bg(t_e) for the law the user may use (known to adversary = worst case),
# and guesses the argmax. Also a timing-blind adversary (uniform guess). >=1000 trials per cell.
import numpy as np,json,sys
rng=np.random.default_rng(20261130)
def lam_profile(h):  # relative hourly rate, 24h cycle, peak/trough ratio ~4
    return 1.0+0.6*np.sin(2*np.pi*(h-14)/24)
def run(law,Bmean_per_h,L,trials=2000,known_law=True,t0_h=None):
    grid=np.linspace(0,L,2001);dt=grid[1]-grid[0]
    hits=0;blind_hits=0;ns=[]
    for _ in range(trials):
        t0=rng.uniform(0,24) if t0_h is None else t0_h
        lam=Bmean_per_h*lam_profile((t0+grid)%24)       # bg rate at each offset
        if law=='follow': f=lam/np.trapz(lam,grid)       # user delay density proportional to bg rate
        else: f=np.ones_like(grid)/L
        # sample bg exits
        n_bg=rng.poisson(np.trapz(lam,grid)); 
        cdf=np.cumsum(lam);cdf/=cdf[-1]
        tb=np.interp(rng.random(n_bg),cdf,grid) if n_bg else np.array([])
        cdfu=np.cumsum(f);cdfu/=cdfu[-1];tu=np.interp(rng.random(),cdfu,grid)
        times=np.concatenate([[tu],tb]);ns.append(len(times))
        lamat=np.interp(times,grid,lam);fat=np.interp(times,grid,f)
        post=fat/np.maximum(lamat,1e-12)               # likelihood ratio user vs bg at each exit
        best=np.flatnonzero(post==post.max());g=rng.choice(best)
        hits+=(g==0);blind_hits+=(rng.integers(len(times))==0)
    return hits/trials,blind_hits/trials,float(np.mean(ns))
out={}
for B in (0.5,2.0,10.0):
    for L in (1,6,24):
        r={law:run(law,B,L) for law in ('follow','uniform')}
        out[f'B={B}/h L={L}h']={k:{'adv_guess':round(v[0],4),'timing_blind':round(v[1],4),'mean_exits_in_window':round(v[2],1)} for k,v in r.items()}
        print(f'B={B}/h L={L:2d}h  follow {r["follow"][0]:.3f}  uniform {r["uniform"][0]:.3f}  blind {r["follow"][1]:.3f}  1/(1+E[n_bg]) floor ~{1/(1+r["follow"][2]-1):.3f}')
json.dump({'label':'SIMULATION (simulated independence); 2000 trials per cell; own adversary with known law (worst case)','cells':out},open('/downloads/giling/w3-sim-result.json','w'),indent=1)
