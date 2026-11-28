#!/usr/bin/env python3
import json, urllib.request, os
RPC = "http://127.0.0.1:8899"
PROG = os.environ.get("PROG_ID", "")
def rpc(m, p):
    req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req))["result"]
sigs = rpc("getSignaturesForAddress", [PROG, {"limit":40, "commitment":"confirmed"}])
print("total sigs:", len(sigs))
for s in reversed(sigs):
    t = rpc("getTransaction", [s["signature"], {"encoding":"jsonParsed","maxSupportedTransactionVersion":0,"commitment":"confirmed"}])
    if not t or "transaction" not in t:
        print("NULL:", s["slot"], s["signature"][:16]); continue
    logs = (t.get("meta") or {}).get("logMessages") or []
    ins = [l for l in logs if "Instruction:" in l]
    if not any("Deposit" in l for l in ins) and not any("Withdraw" in l for l in ins):
        print("UNCLASSIFIED slot", t["slot"], "| instruction logs:", ins[:2], "| first:", (logs[0][:70] if logs else None))
