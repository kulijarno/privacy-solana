#!/usr/bin/env bash
# E2E PRIVATE SEND via API — server devnet mode. Jumlah 2 SOL = 2 note × 1 SOL.
set -uo pipefail
RPCUI="http://127.0.0.1:3777"
RPCD="https://api.devnet.solana.com"
SOLBIN="$HOME/.local/share/solana/install/active_release/bin"

echo "==> buat wallet B fresh untuk penerima"
if [ ! -f "$HOME/privacy-solana/keys-devnet/walletB.json" ]; then
  "$SOLBIN/solana-keygen" new -o "$HOME/privacy-solana/keys-devnet/walletB.json" --no-bip39-passphrase
fi
B=$("$SOLBIN/solana-keygen" pubkey "$HOME/privacy-solana/keys-devnet/walletB.json")
echo "wallet B: $B"

echo "==> PRIVATE SEND 2 SOL via API (multi-note, multi-depositor)"
curl -s --max-time 300 -X POST "$RPCUI/api/privatesend" -H "Content-Type: application/json" \
  -d "{\"recipient\":\"$B\",\"amount\":2}" | python3 -c "
import json,sys
d=json.load(sys.stdin)
if d.get('ok'):
    print('✓ PRIVATE SEND', d['count'], 'SOL →', d['recipient'])
    for i,x in enumerate(d['results']):
        print(f\"  note {i+1}: dep {x['depositSig'][:16]}… wit {x['withdrawSig'][:16]}…\")
else:
    print('✗', d.get('error'))
"
sleep 15
echo "saldo wallet B: $($SOLBIN/solana --url $RPCD balance "$B")"
