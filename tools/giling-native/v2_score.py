import json,math,sys
W='/downloads/privacy-solana-work/'
ev=json.load(open(W+'giling-adv5-events.json')); st=json.load(open(W+'giling-adv5-state.json')); gt=json.load(open(W+'giling-adv5-gt.json'))[0]
dep=[e for e in ev if e['type']=='deposit']; ex=[e for e in ev if e['type']=='exit']
dtx={e['tx']:e for e in dep}
truth={}   # exit tx -> deposit tx (ground truth from state; adversary never sees it)
for a in st['actors']: truth[a['done']['exit']['sig']]=a['done']['dep']['sig']
whale=set(gt['whale_exit_txs'])
sh=sum(1 for e in st['sched'] if True)
def score(post_fn,name):
    P=[];H=[];top=[];wP=[];wtop=[]
    for x in ex:
        cands=[d for d in dep if d['ts']<x['ts']]
        w=[post_fn(x,d) for d in cands]; Z=sum(w)
        if Z==0: w=[1]*len(cands);Z=len(cands)
        p={d['tx']:wi/Z for d,wi in zip(cands,w)}
        pt=p.get(truth[x['tx']],0.0); P.append(pt)
        H.append(2**(-sum(v*math.log2(v) for v in p.values() if v>0)))
        best=max(p.values()); tops=[k for k,v in p.items() if v>=best*(1-1e-9)]
        hit=(truth[x['tx']] in tops)/len(tops) if tops else 0; top.append(hit)
        if x['tx'] in whale: wP.append(pt); wtop.append(hit)
    n=len(P); print(f"{name:42s} mean P(true dep) {sum(P)/n:.4f} | whale {sum(wP)/len(wP):.4f} | top1 {sum(top)/n:.3f} (whale {sum(wtop)/len(wtop):.2f}) | eff candidates {sum(H)/n:.1f} | random 1/{len(dep)}={1/len(dep):.4f}")
score(lambda x,d:1,'timing-blind')
score(lambda x,d:1.0 if 300<=x['ts']-d['ts']<=1800 else 1e-3,'timing, true law (tolerant 1e-3)')
score(lambda x,d:1.0 if 300<=x['ts']-d['ts']<=1800 else 0.0,'timing, true law (strict)')
# root-cluster adversary: weight deposits from the same funding root as the exit's relayer funder
rootof={e['funder']:e['root'] for e in dep}
n_in=sum(1 for x in ex if 300<=x['ts']-dtx[truth[x['tx']]]['ts']<=1800)
print('exits with delay inside 300..1800 s:',n_in,'of',len(ex))
print('deposit direct funders distinct:',len({d['funder'] for d in dep}),'of',len(dep),'; exit relayers distinct:',len({x['signer'] for x in ex}),'; relayer funders distinct:',len({x['funder'] for x in ex}))
print('relayer funder == any deposit funder/signer:',sum(1 for x in ex if x['funder'] in {d['funder'] for d in dep}|{d['signer'] for d in dep}))
from collections import Counter
print('deposits per funding root:',dict(Counter(d['root'] for d in dep)),'; whale deposits per root:',dict(Counter(dtx[t]['root'] for t in gt['whale_deposit_txs'])))
print('all deposit amounts equal:',len({d['amount_lamports'] for d in dep})==1,'; all exit amounts equal:',len({x['amount_lamports'] for x in ex})==1,'; relayer exit counts:',sorted(Counter(x['signer'] for x in ex).values()))
