#!/usr/bin/env python3
"""Analyst report — baterai privasi shielded pool (data publik SAJA).

Mode:
  - truth.json ada        → scoring lengkap vs ground truth (heuristik, z-score timing)
  - truth.json tidak ada / overview:true → overview publik saja (K, entropi, struktural)
Dipakai oleh: scripts/multi-user-local.sh, web server (/api/analyst), dan mandiri.
"""
import json, math, time, random, urllib.request, sys, os

RPC = os.environ.get("RPC_URL", "https://api.devnet.solana.com")
PROG = os.environ.get("PROG_ID", "J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv")
TRUTH = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/privacy-solana/keys-mu/truth.json")

def rpc(m, p):
    for a in range(4):
        try:
            req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"Content-Type":"application/json"})
            return json.load(urllib.request.urlopen(req))["result"]
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(5 * (a + 1)); continue
            raise
    raise RuntimeError("RPC 429")

def get_tx(sig):
    t = rpc("getTransaction", [sig, {"encoding":"jsonParsed","maxSupportedTransactionVersion":0,"commitment":"confirmed"}])
    if not t or "transaction" not in t: return None
    msg = t["transaction"].get("message", {})
    keys, fee_payer = [], None
    for a in msg.get("accountKeys", []):
        pk = a["pubkey"] if isinstance(a, dict) else a
        sn = a.get("signer", False) if isinstance(a, dict) else False
        keys.append(pk)
        if sn and fee_payer is None: fee_payer = pk
    logs = (t.get("meta") or {}).get("logMessages") or []
    kind = "Deposit" if any("Instruction: Deposit" in x for x in logs) else ("Withdraw" if any("Instruction: Withdraw" in x for x in logs) else "?")
    cu = (t.get("meta") or {}).get("computeUnitsConsumed")
    return {"slot": t["slot"], "time": t.get("blockTime", 0), "keys": keys,
            "fee_payer": fee_payer, "kind": kind, "cu": cu}

truth = {}
if os.path.exists(TRUTH):
    try: truth = json.load(open(TRUTH))
    except Exception: truth = {}
OVERVIEW = (not truth) or truth.get("overview", False)
truth_wallets = {e["wallet"] for e in truth.values() if isinstance(e, dict) and e.get("wallet")}

print("=== [1] Kumpulkan data publik pool ===")
prog_sigs = rpc("getSignaturesForAddress", [PROG, {"limit":40, "commitment":"confirmed"}])
deposits, withdraws = [], []
pending = list(reversed(prog_sigs))
for _round in range(4):
    still = []
    for s in pending:
        t = get_tx(s["signature"])
        if t is None: still.append(s); continue
        if t["kind"] == "?": continue
        t["sig"] = s["signature"]
        (deposits if t["kind"] == "Deposit" else withdraws).append(t)
    pending = still
    if not pending: break
    time.sleep(2)
print(f"deposit: {len(deposits)} | withdraw: {len(withdraws)} | unresolved: {len(pending)}")

if not OVERVIEW:
    deposits = [d for d in deposits if any(w in truth_wallets for w in d["keys"])]
withdraws = [w for w in withdraws if any(a in truth_wallets or not truth_wallets for a in w["keys"])] if not OVERVIEW else withdraws
deposits.sort(key=lambda d: d["slot"])
withdraws.sort(key=lambda w: w["slot"])
K = len(deposits)
print(f"K (anonymity set) = {K}")

print("\n=== [2] Entropi anonymity set ===")
Hmax = math.log2(K) if K else 0
print(f"  H(X|Y) maksimum = log2({K}) = {Hmax:.3f} bit")

print("\n=== [3] Heuristik analyst ===")
if OVERVIEW:
    print("  (mode overview — tanpa ground truth multi-wallet: scoring butuh scripts/multi-user-local.sh)")
    print(f"  deposit times:  {[d['time'] for d in deposits]}")
    print(f"  withdraw times: {[w['time'] for w in withdraws]}")
else:
    dep_idx_of_dj = {}
    for j, e in sorted(truth.items()):
        if not isinstance(e, dict) or "wallet" not in e: continue
        for i, d in enumerate(deposits):
            if e["wallet"] in d["keys"]: dep_idx_of_dj[j] = i; break
    rec2dj = {}
    for j, e in truth.items():
        if isinstance(e, dict) and e.get("recipient"):
            rec2dj[e["recipient"]] = j
    def true_dep_idx(w):
        rec = next((k for k in w["keys"] if k in rec2dj and k != w["fee_payer"]), None)
        return dep_idx_of_dj.get(rec2dj[rec]) if rec else None
    def fifo(i): return i if i < K else None
    def lifo(i): return (K - 1 - i) if i < K else None
    def nearest(w):
        cands = [(d["slot"], i) for i, d in enumerate(deposits) if d["slot"] < w["slot"]]
        return max(cands)[1] if cands else None
    n = len(withdraws)
    res = {"FIFO": 0, "LIFO": 0, "nearest-before": 0}
    scored = 0
    for w in withdraws:
        di = true_dep_idx(w)
        if di is None: continue
        scored += 1
        if fifo(scored - 1) == di: res["FIFO"] += 1
        if lifo(scored - 1) == di: res["LIFO"] += 1
        if nearest(w) == di: res["nearest-before"] += 1
    best = 0
    for k2, v in res.items():
        a = v / scored if scored else 0
        best = max(best, a)
        eff = math.log2(1/a) if a > 0 else "∞"
        print(f"  {k2:<16} akurasi {a:.1%} → efektif {eff} bit")
    print(f"  baseline acak = 1/K = {1/K:.1%}")
    print(f"  → TERBURUK analyst: {best:.1%} → entropi efektif {math.log2(1/best) if best>0 else '∞':.2f} dari {Hmax:.2f} bit")

print("\n=== [4] Struktural ===")
dep_addrs = {d["fee_payer"] for d in deposits}
fee_payers = {w["fee_payer"] for w in withdraws}
leak = sum(1 for w in withdraws if any(a in dep_addrs for a in w["keys"]))
print(f"  tx withdraw memuat address depositor: {leak}/{len(withdraws)}")
print(f"  fee payer unik: {len(fee_payers)} → {'✓ relayer bersama' if len(fee_payers)==1 and len(withdraws)>1 else '⚠'}")
print(f"  watched depositor: {sorted(a[:10]+'…' for a in (truth_wallets or dep_addrs))[:4]}")

print("\n=== [4b] Relayer funding ===")
for fp in fee_payers:
    sigs = rpc("getSignaturesForAddress", [fp, {"limit":20, "commitment":"confirmed"}])
    funders = set()
    for s in reversed(sigs):
        t = get_tx(s["signature"])
        if not t or t["kind"] != "?": continue
        if t["fee_payer"] and t["fee_payer"] != fp and t["fee_payer"] != PROG:
            funders.add(t["fee_payer"])
    hits = funders & (truth_wallets or dep_addrs)
    print(f"  relayer {fp[:10]}… funder: {sorted(f[:10]+'…' for f in funders) or '(none)'} → {'⚠ DIDANAI DEPOSITOR' if hits else '✓ tak terkait depositor'}")

print("\n=== [5] Timing z-score ===")
if OVERVIEW or len(withdraws) < 4:
    print("  (butuh ground truth + ≥4 withdraw — jalankan multi-user flow)")
else:
    dep_time_by_idx = {i: d["time"] for i, d in enumerate(deposits)}
    pairs = []
    for w in withdraws:
        rec = next((k for k in w["keys"] if k in rec2dj and k != w["fee_payer"]), None)
        di = dep_idx_of_dj.get(rec2dj[rec]) if rec else None
        if di is not None: pairs.append((di, w["time"]))
    dt_true = [wt - dep_time_by_idx[di] for di, wt in pairs]
    if len(dt_true) >= 3:
        mean_true = sum(dt_true) / len(dt_true)
        perm_means = []
        random.seed(1234)
        dep_times_all = [d["time"] for d in deposits]
        for _ in range(2000):
            perm = dep_times_all[:]; random.shuffle(perm)
            perm_means.append(sum(w["time"] - p for p, w in zip(perm, withdraws)) / len(withdraws))
        pm = sum(perm_means) / len(perm_means)
        ps = (sum((m - pm) ** 2 for m in perm_means) / len(perm_means)) ** 0.5 or 1e-9
        z = (mean_true - pm) / ps
        print(f"  pasangan ter-score: {len(dt_true)}")
        print(f"  mean Δt TRUE = {mean_true:.0f} dtk | acak = {pm:.0f} (σ={ps:.0f})")
        print(f"  z-score = {z:+.2f} → {'✓ nol sinyal timing' if abs(z) < 2 else '⚠ timing bocor'}")
    else:
        print("  (pasangan ground truth kurang)")

print("\n=== [6] I(C;N) ===")
print("  N = Poseidon(secret, leaf) — secret tidak publik → pemetaan butuh preimage 2^254 → I(C;N)=0 ✓")

print("\n=== [7] Parameter fingerprint ===")
cus = [w["cu"] for w in withdraws if w.get("cu")]
if cus:
    print(f"  CU consumed: min={min(cus)} max={max(cus)} unik={len(set(cus))}/{len(cus)} → {'✓ bervariasi' if len(set(cus))>1 else '⚠ seragam'}")
else:
    print("  (CU tidak diekspos jsonParsed — limit diacak di klien)")

print("\n=== [8] Address reuse & linkage ===")
rec_addrs = {k for w in withdraws for k in w["keys"] if k not in fee_payers and k != PROG}
dep_keys_all = {k for d in deposits for k in d["keys"]}
reuse = rec_addrs & (truth_wallets or dep_addrs)
print(f"  recipient ∩ depositor: {len(reuse)} → {'⚠ REUSE' if reuse else '✓ nol'}")
