#!/usr/bin/env bash
# Jalankan website Kirim Privat (devnet) di PC ini — WSL Ubuntu.
# Pakai: bash start-web-devnet.sh   lalu buka http://127.0.0.1:3777
set -euo pipefail
ROOT="$HOME/privacy-solana"
KEYD="$ROOT/keys-devnet"
export RPC_URL="https://api.devnet.solana.com"
export NETWORK=devnet
export PROG_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export PAYER="$KEYD/wallet.json"
export RELAYER="$KEYD/relayer.json"
export NOTES="$ROOT/server/web-ui/keys/notes-devnet.json"
# CATATAN PENTING: withdraw butuh proving key $ROOT/circuits/withdraw/target/withdraw.pk
# (program on-chain immutable — hanya .pk inilah yang bisa membuat bukti valid).
pkill -f "[n]ode server/web-ui/server.js" 2>/dev/null || true
cd "$ROOT"
echo "Website: http://127.0.0.1:3777  (hanya di PC ini — JANGAN expose ke internet: belum ada auth)"
exec node "$ROOT/server/web-ui/server.js"
