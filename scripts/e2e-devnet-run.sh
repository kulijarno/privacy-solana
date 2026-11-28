#!/usr/bin/env bash
# E2E devnet — program SUDAH ter-deploy (J1yB..., kode identik). Langsung [4]-[6].
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"

export SPC_PROGRAM_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"
KEYS="$ROOT/keys-devnet"
RPC="https://api.devnet.solana.com"
solana config set --url "$RPC" --keypair "$KEYS/wallet.json" >/dev/null

echo "==> build client"
(cd client && cargo build --release 2>&1 | tail -1)
SPC="$ROOT/client/target/release/spc"

echo "==> [5] E2E devnet: initialize → deposit → sync → withdraw (PROOF NYATA)"
rm -f "$KEYS/notes.json"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" initialize || { echo "INIT FAIL"; exit 1; }
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
DEP_OUT=$($SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 0 2>&1) || { echo "$DEP_OUT"; echo "DEPOSIT FAIL"; exit 1; }
echo "$DEP_OUT" | tail -1
sleep 10
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" sync || { echo "SYNC FAIL"; exit 1; }
solana-keygen new --force -o "$KEYS/recipient.json" --no-bip39-passphrase >/dev/null
RECIP=$(solana-keygen pubkey "$KEYS/recipient.json")
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 0 --recipient "$RECIP" || { echo "WITHDRAW FAIL"; exit 1; }
sleep 10
BAL=$(solana balance "$RECIP")
echo "saldo recipient devnet: $BAL"
[ "$BAL" = "1 SOL" ] && echo "DEVNET REAL-PROOF: PASS" || echo "DEVNET REAL-PROOF: SALDO TIDAK SESUAI ($BAL)"

echo "==> [6] forgery test di devnet"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 1 >/dev/null || { echo "DEPOSIT2 FAIL"; exit 1; }
sleep 10
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" sync >/dev/null
if $SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 1 --recipient "$RECIP" --corrupt-proof >/dev/null 2>&1; then
  echo "✗ FORGERY DITERIMA DI DEVNET — verifier bocor!"; exit 1
fi
echo "✓ forgery ditolak di devnet"

echo "SELESAI E2E-DEVNET."
