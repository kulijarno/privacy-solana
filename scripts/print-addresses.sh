#!/usr/bin/env bash
echo "== LOCAL K=8 round (test-validator, keys-mul/truth.json) =="
python3 << 'EOF'
import json, os
p = os.path.expanduser("~/privacy-solana/keys-mul/truth.json")
try:
    d = json.load(open(p))
    for j in range(1, 9):
        e = d.get(f"d{j}", {})
        print(f"D{j}: depositor={e.get('wallet','?')}")
        print(f"     leaf={e.get('leaf','?')}  withdraw#{e.get('withdraw_no','?')}  recipient={e.get('recipient','?')}")
    print("relayer: 9VifJwN9MDgQpXL498kmM7Uc3ynU8dVXsY524AWzqToM")
    print("pool program:", os.pexpand if False else "(J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv)")
except Exception as e:
    print("ERR:", e)
EOF
echo ""
echo "== DEVNET (bisa dicek di solscan.io ?cluster=devnet) =="
echo "depositor  : 95oHESHBu6baQNXaDesR2ToxEJ5oWVMQ429QBQtxpn4C"
echo "program    : J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
echo "pool PDA   : FR59oHcVjGuUDhe5NEjbwnqHAuHSvbwqPgomPsWa6uwA"
echo "relayer    : CqnCnMYbfibCvcYG9U9EE4VKJvhao6UgNEk4K69pxDXa"
echo "recipient A: 84HBUr9SyvJfYbKiohLAEPpzzYR92gdJGF1iDgeabRDc  (withdraw LAMA, self-relay)"
echo "recipient B: A6A7B2ZEYvfVFK4me7qgtCFvXAhzDiaDEBWpZ2sm1mEt  (withdraw BARU, self-relay)"
echo "recipient C: AYjvgV2FUTdbDx77WE1HNBjbbytf7RrevD2Gziau836A  (withdraw via relayer TERPISAH)"
