#!/usr/bin/env python3
import json, urllib.request
RPC = "https://api.devnet.solana.com"
DEP = "84HBUr9SyvJfYbKiohLAEPpzzYR92gdJGF1iDgeabRDc"
def rpc(m, p):
    req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req))["result"]
sigs = rpc("getSignaturesForAddress", [DEP, {"limit":15}])
print(f"tx count untuk {DEP[:12]}…: {len(sigs)}")
for s in sigs:
    t = rpc("getTransaction", [s["signature"], {"encoding":"jsonParsed","maxSupportedTransactionVersion":0}])
    if not t or "transaction" not in t:
        print(f"  slot {s['slot']}: {s['signature'][:16]}… — tx data null (pruned?)"); continue
    meta = t["transaction"]["meta"]
    keys = [a["pubkey"] for a in t["transaction"]["transaction"]["message"]["accountKeys"]]
    deltas = {}
    pre = meta.get("preBalances") or []; post = meta.get("postBalances") or []
    for i, k in enumerate(keys):
        if i < len(pre) and pre[i] != post[i]:
            deltas[k[:12]] = (post[i] - pre[i]) / 1e9
    ins = [l[:40] for l in (meta.get("logMessages") or []) if "Instruction:" in l]
    print(f"  slot {t['slot']}: {ins} | deltas: {deltas}")
