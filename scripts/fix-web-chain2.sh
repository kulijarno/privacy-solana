#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
KEYD="$ROOT/keys-devnet"
cd "$ROOT"
RPCD="https://api.devnet.solana.com"

echo "==> [4] restart server devnet"
export RPC_URL="$RPCD"
export NETWORK=devnet
export PROG_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export PAYER="$KEYD/wallet.json"
export RELAYER="$KEYD/relayer.json"
export NOTES="$ROOT/web/keys/notes-devnet.json"
pkill -f "[n]ode web/server.js" 2>/dev/null || true; sleep 1
nohup node "$ROOT/web/server.js" > "$ROOT/web/server.log" 2>&1 &
disown
sleep 2

echo "==> [5] uji: new-note harus menyimpan commitment_hex"
curl -s --max-time 15 -X POST http://127.0.0.1:3777/api/note/new -H "Content-Type: application/json" -d '{}' | head -c 200
echo ""
CH=$(python3 -c "import json; d=json.load(open('$NOTES')); print(d[-1].get('commitment_hex','TIDAK ADA')[:24])")
echo "commitment_hex note terakhir: $CH"

echo "==> [6] saldo semua wallet sumber deposit"
for W in "$KEYD/wallet.json" "$KEYD/relayer.json" "$KEYD/recipientA.json" "$KEYD/recipientB.json" "$KEYD/recipientC.json" "$KEYD/recipient.json"; do
  PK=$(solana-keygen pubkey "$W")
  echo "  $(basename $W .json): $PK  $(solana --url $RPCD balance $PK)"
done
echo "SELESAI."
