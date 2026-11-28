#!/usr/bin/env bash
# PRIVATE SEND 3 SOL di devnet: topup mikro dari relayer → 4 recipient+relayer jadi depositor
set -uo pipefail
RPCUI="http://127.0.0.1:3777"
RPCD="https://api.devnet.solana.com"
SOLBIN="$HOME/.local/share/solana/install/active_release/bin"
KEYD="$HOME/privacy-solana/keys-devnet"

echo "==> [0] topup mikro 0.002 SOL ke wallet depositor (dari relayer)"
for W in "$KEYD/recipientA.json" "$KEYD/recipientB.json" "$KEYD/recipientC.json" "$KEYD/recipient.json" "$KEYD/relayer.json"; do
  [ -f "$W" ] || continue
  PK=$("$SOLBIN/solana-keygen" pubkey "$W")
  "$SOLBIN/solana" --url $RPCD transfer --from "$KEYD/relayer.json" "$PK" 0.002 --allow-unfunded-recipient >/dev/null 2>&1 && \
    echo "  ✓ $PK topup 0.002" || echo "  ✗ topup gagal $PK"
  sleep 2
done

echo "==> [1] PRIVATE SEND 3 SOL via UI API (multi-note × 1 SOL, multi-depositor)"
curl -s --max-time 300 -X POST "$RPCUI/api/privatesend" -H "Content-Type: application/json" \
  -d "{\"recipient\":\"83aE4UrevoXV9ZakEGqAGHoFG3o7Weq2tm6ad7fdv1Hf\",\"amount\":3}" | python3 -c "
import json,sys
d=json.load(sys.stdin)
if d.get('ok'):
    print('✓ PRIVATE SEND', d['count'], 'SOL →', d['recipient'])
    for i,x in enumerate(d['results']):
        print(f\"  note {i+1}: dep {x['depositSig'][:20]}… wit {x['withdrawSig'][:20]}…\")
else:
    print('✗', d.get('error'))
"
sleep 20
echo "==> [2] saldo wallet B (harus +3 SOL):"
"$SOLBIN/solana" --url $RPCD balance 83aE4UrevoXV9ZakEGqAGHoFG3o7Weq2tm6ad7fdv1Hf
