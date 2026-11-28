#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
RPCD="https://api.devnet.solana.com"

echo "==> [1] sync SEMUA source (client/server/scripts/web)"
rsync -a --delete --exclude target --exclude keys --exclude keys-devnet --exclude keys-atk --exclude keys-mu --exclude keys-mul --exclude keys-web --exclude test-ledger --exclude .git --exclude '*.log' "/mnt/d/privacy solana/" "$ROOT/"

echo "==> [2] rebuild client (commitment_hex fix)"
(cd client && cargo build --release 2>&1 | tail -1)
SPC="$ROOT/client/target/release/spc"

echo "==> [3] reset vault devnet (note lama tanpa commitment dibuang)"
rm -f "$ROOT/web/keys/notes-devnet.json"
pkill -f "[n]ode web/server.js" 2>/dev/null || true; sleep 1

echo "==> [4] restart server devnet"
export RPC_URL="$RPCD"
export NETWORK=devnet
export PROG_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export PAYER="$KEYD/wallet.json"
export RELAYER="$KEYD/relayer.json"
export NOTES="$ROOT/web/keys/notes-devnet.json"
nohup node "$ROOT/web/server.js" > "$ROOT/web/server.log" 2>&1 &
disown
sleep 2

echo "==> [5] uji: new-note harus menyimpan commitment_hex"
curl -s --max-time 15 -X POST http://127.0.0.1:3777/api/note/new -H "Content-Type: application/json" -d '{}' | head -c 300
echo ""
N=$(python3 -c "import json; print(len(json.load(open('$NOTES'))))")
CH=$(python3 -c "import json; d=json.load(open('$NOTES')); print(d[-1].get('commitment_hex','TIDAK ADA')[:20])")
echo "notes: $N | commitment_hex note terakhir: $CH"

echo "==> [6] saldo semua wallet sumber deposit"
for W in "$KEYD/wallet.json" "$KEYD/relayer.json" "$KEYD/recipientA.json" "$KEYD/recipientB.json" "$KEYD/recipientC.json" "$KEYD/recipient.json"; do
  PK=$(solana-keygen pubkey "$W")
  echo "  $(basename $W .json): $PK  $(solana --url $RPCD balance $PK)"
done
echo "SELESAI — server devnet jalan, vault fresh."
