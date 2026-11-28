#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
export SPC_PROGRAM_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export SPC_CIRCUIT_DIR="$HOME/privacy-solana/circuits/withdraw"
cd ~/privacy-solana
KEYW="$HOME/privacy-solana/keys-devnet/wallet.json"
KEYS="$HOME/privacy-solana/keys-devnet"
RPC="https://api.devnet.solana.com"
SPC="$HOME/privacy-solana/client/target/release/spc"

echo "==> deposit note 0 (1 SOL, commitment → tree on-chain devnet)"
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
DEP_OUT=$($SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 0 2>&1) || { echo "$DEP_OUT"; echo "DEPOSIT FAIL"; exit 1; }
echo "$DEP_OUT" | tail -1
sleep 15
echo "==> sync"
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" sync || { echo "SYNC FAIL"; exit 1; }

echo "==> withdraw (proving lokal → verifikasi pairing on-chain devnet)"
solana-keygen new --force -o "$KEYS/recipient.json" --no-bip39-passphrase >/dev/null
RECIP=$(solana-keygen pubkey "$KEYS/recipient.json")
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 0 --recipient "$RECIP" || { echo "WITHDRAW FAIL"; exit 1; }
sleep 15
BAL=$(solana balance "$RECIP")
echo "saldo recipient devnet: $BAL"
[ "$BAL" = "1 SOL" ] && echo "DEVNET REAL-PROOF: PASS" || echo "DEVNET REAL-PROOF: SALDO TIDAK SESUAI ($BAL)"

echo "==> forgery test di devnet"
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 1 >/dev/null || { echo "DEPOSIT2 FAIL"; exit 1; }
sleep 15
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" sync >/dev/null
if $SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 1 --recipient "$RECIP" --corrupt-proof >/dev/null 2>&1; then
  echo "✗ FORGERY DITERIMA DI DEVNET — verifier bocor!"; exit 1
fi
echo "✓ forgery ditolak di devnet"
echo "SELESAI E2E-DEVNET."
