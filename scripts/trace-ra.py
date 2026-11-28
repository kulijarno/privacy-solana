#!/usr/bin/env python3
import json, urllib.request
RPC = "https://api.devnet.solana.com"
DEP = "84HBUr9SyvJfYbKiohLAEPpzzYR92gdJGF1iDgeabRDc"
def rpc(m, p):
    req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req))["result"]
sigs = rpc("getSignaturesForAddress", [DEP, {"limit":15}])
print("tx count:", len(sigs))
for s in sigs:
    t = rpc("getTransaction", [s["signature"], {"encoding":"jsonParsed","maxSupportedTransactionVersion":0}])
    if not t or "transaction" not in t:
        print(f"  slot {s['slot']}: NULL (tx pruned/tidak ada) — sig {s['signature'][:20]}")
        continue
    meta = t["meta"] or {}
    keys = [a["pubkey"] if isinstance(a, dict) else a for a in t["transaction"]["message"]["accountKeys"]]
    pre = meta.get("preBalances") or []
    post = meta.get("postBalances") or []
    deltas = {}
    for i, k in enumerate(keys):
        if i < len(pre) and pre[i] != post[i]:
            deltas[k[:12]] = round((post[i] - pre[i]) / 1e9, 4)
    print(f"  slot {t['slot']}: fee-payer {keys[0][:12]}… | deltas {deltas}")
