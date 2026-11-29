#!/usr/bin/env bash
set -uo pipefail
RPCD="https://api.devnet.solana.com"
SOLBIN="$HOME/.local/share/solana/install/active_release/bin"
KEYD="$HOME/privacy-solana/keys-devnet"
RELAYER="$KEYD/relayer.json"
export PATH="$SOLBIN:$PATH"

echo "==> [0] config keypair = relayer (ada 0.198 SOL untuk topup+fee)"
solana config set --url $RPCD --keypair "$RELAYER" >/dev/null
echo "  relayer bal: $(solana balance)"

echo "==> [1] topup 0.002 × 4 recipient (dari relayer)"
for W in "$KEYD/recipientA.json" "$KEYD/recipientB.json" "$KEYD/recipientC.json" "$KEYD/recipient.json"; do
  PK=$(solana-keygen pubkey "$W")
  solana transfer "$PK" 0.002 --allow-unfunded-recipient >/dev/null 2>&1 \
    && echo "  ✓ $PK +0.002" || echo "  ✗ $PK"
  sleep 2
done

echo "==> [2] kembalikan config ke wallet utama + PRIVATE SEND 3 SOL"
KEYW="$KEYD/wallet.json"
solana config set --url $RPCD --keypair "$KEYW" >/dev/null
curl -s --max-time 300 -X POST "http://127.0.0.1:3777/api/privatesend" -H "Content-Type: application/json" \
  -d '{"recipient":"83aE4UrevoXV9ZakEGqAGHoFG3o7Weq2tm6ad7fdv1Hf","amount":3}' | python3 -c "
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
echo "==> [3] saldo wallet B:"
solana --url $RPCD balance 83aE4UrevoXV9ZakEGqAGHoFG3o7Weq2tm6ad7fdv1Hf
