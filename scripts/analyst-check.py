#!/usr/bin/env python3
import json, time, urllib.request
RPC = "https://api.devnet.solana.com"
DEP = "95oHESHBu6baQNXaDesR2ToxEJ5oWVMQ429QBQtxpn4C"
PROG = "J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"

def rpc(m, p):
    for attempt in range(5):
        try:
            req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"Content-Type":"application/json"})
            return json.load(urllib.request.urlopen(req))["result"]
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(5 * (attempt + 1))
                continue
            raise
    raise RuntimeError("RPC 429 terus")

def get_tx(sig):
    t = rpc("getTransaction", [sig, {"encoding":"jsonParsed","maxSupportedTransactionVersion":0,"commitment":"confirmed"}])
    if not t or "transaction" not in t:
        return None
    inner = t["transaction"]
    msg = inner.get("message", {})
    keys = []
    for a in msg.get("accountKeys", []):
        if isinstance(a, dict):
            keys.append((a["pubkey"], bool(a.get("signer"))))
        else:
            keys.append((a, False))
    logs = (t.get("meta") or {}).get("logMessages") or []
    return keys, logs

prog_sigs = rpc("getSignaturesForAddress", [PROG, {"limit":15,"commitment":"confirmed"}])
rows = []
for s in reversed(prog_sigs):
    time.sleep(1.2)
    got = get_tx(s["signature"])
    if not got:
        continue
    keys, logs = got
    fee_payer = next((p for p, sn in keys if sn), keys[0][0])
    kind = "Deposit" if any("Instruction: Deposit" in x for x in logs) else ("Withdraw" if any("Instruction: Withdraw" in x for x in logs) else "?")
    rows.append((s["slot"], kind, fee_payer, any(p == DEP for p, _ in keys)))

print(f"{'slot':>10} {'jenis':<9} {'fee-payer (relayer)':<12} {'depositor ikut?'}")
leak_self = n_self = leak_sep = n_sep = 0
for slot, kind, fp, has_dep in rows:
    if kind == "?":
        continue
    if kind == "Withdraw":
        if has_dep: n_self += 1; leak_self += 1
        else: n_sep += 1
    print(f"{slot:>10} {kind:<9} {fp[:10]+'…':<12} {'YA — BOCOR (self-relay)' if has_dep else 'TIDAK ✓'}")
print()
print(f"SELF-RELAY       : {leak_self}/{n_self} withdraw memuat address depositor → TERDETEKSI")
print(f"RELAYER TERPISAH : {leak_sep}/{n_sep} withdraw memuat address depositor → TIDAK terdeteksi")
