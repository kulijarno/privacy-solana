#!/usr/bin/env bash
# Deploy devnet yang deterministik: keypair konvensi + sed declare_id + rebuild + deploy + E2E.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"

KEYS="$ROOT/keys-devnet"
RPC="https://api.devnet.solana.com"
solana config set --url "$RPC" --keypair "$KEYS/wallet.json" >/dev/null

echo "==> [3] keypair konvensi + sed + rebuild + deploy"
KP="$ROOT/target/deploy/shielded_pool-keypair.json"
mkdir -p "$ROOT/target/deploy"
if [ ! -f "$KP" ]; then
  solana-keygen new -s -o "$KP" --no-bip39-passphrase
fi
PROG_ID=$(solana-keygen pubkey "$KP")
echo "program id (konvensi): $PROG_ID"
sed -i "s/^declare_id!(\".*\")/declare_id!(\"$PROG_ID\")/" programs/shielded-pool/src/lib.rs
grep declare_id programs/shielded-pool/src/lib.rs
(cd programs/shielded-pool && cargo-build-sbf --tools-version v1.52) || { echo "PROGRAM BUILD FAIL"; exit 1; }
echo "balance payer: $(solana balance)"
DEPLOY_OUT=$(solana program deploy target/deploy/shielded_pool.so --fee-payer "$KEYS/wallet.json" 2>&1) || { echo "$DEPLOY_OUT"; echo "DEPLOY FAIL"; exit 1; }
echo "$DEPLOY_OUT" | grep -E "Program Id|Signature"
REPORTED=$(echo "$DEPLOY_OUT" | grep -oE "Program Id: [1-9A-HJ-NP-Za-km-z]{32,44}" | awk '{print $3}')
if [ "$REPORTED" != "$PROG_ID" ]; then
  echo "ID MISMATCH: reported=$REPORTED expected=$PROG_ID"; exit 1
fi
export SPC_PROGRAM_ID="$PROG_ID"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"

echo "==> [4] build client"
(cd client && cargo build --release 2>&1 | tail -1)
SPC="$ROOT/client/target/release/spc"

echo "==> [5] E2E devnet: initialize → deposit → sync → withdraw (PROOF NYATA)"
rm -f "$KEYS/notes.json"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" initialize || { echo "INIT FAIL"; exit 1; }
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
DEP_OUT=$($SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 0 2>&1) || { echo "$DEP_OUT"; echo "DEPOSIT FAIL"; exit 1; }
echo "$DEP_OUT" | tail -1
sleep 12
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" sync || { echo "SYNC FAIL"; exit 1; }
solana-keygen new --force -o "$KEYS/recipient.json" --no-bip39-passphrase >/dev/null
RECIP=$(solana-keygen pubkey "$KEYS/recipient.json")
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 0 --recipient "$RECIP" || { echo "WITHDRAW FAIL"; exit 1; }
sleep 12
BAL=$(solana balance "$RECIP")
echo "saldo recipient devnet: $BAL"
[ "$BAL" = "1 SOL" ] && echo "DEVNET REAL-PROOF: PASS" || echo "DEVNET REAL-PROOF: SALDO TIDAK SESUAI ($BAL)"

echo "==> [6] forgery test di devnet"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 1 >/dev/null || { echo "DEPOSIT2 FAIL"; exit 1; }
sleep 12
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" sync >/dev/null
if $SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 1 --recipient "$RECIP" --corrupt-proof >/dev/null 2>&1; then
  echo "✗ FORGERY DITERIMA DI DEVNET — verifier bocor!"; exit 1
fi
echo "✓ forgery ditolak di devnet"

echo "SELESAI E2E-DEVNET."
