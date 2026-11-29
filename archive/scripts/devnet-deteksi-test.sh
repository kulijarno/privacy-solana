#!/usr/bin/env bash
# UJI DETEKSI: deposit baru → 2 withdraw ke address fresh (urutan disilang) → analyst view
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
DEPOSITOR=$(solana-keygen pubkey "$KEYW")

echo "=== SETUP: deposit note baru (analyst melihat deposit ini publik) ==="
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 2 || { echo "DEPOSIT FAIL"; exit 1; }
sleep 15
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" sync

echo "=== WITHDRAW A: note 1 (deposit LAMA) → recipient A ==="
solana-keygen new --force -o "$KEYS/recipientA.json" --no-bip39-passphrase >/dev/null
RA=$(solana-keygen pubkey "$KEYS/recipientA.json")
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 1 --recipient "$RA" || { echo "WA FAIL"; exit 1; }
sleep 15

echo "=== WITHDRAW B: note 2 (deposit BARU) → recipient B ==="
solana-keygen new --force -o "$KEYS/recipientB.json" --no-bip39-passphrase >/dev/null
RB=$(solana-keygen pubkey "$KEYS/recipientB.json")
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 2 --recipient "$RB" || { echo "WB FAIL"; exit 1; }
sleep 15

echo "=== SALDO (bukti dana sampai) ==="
echo "recipientA: $(solana balance "$RA")  recipientB: $(solana balance "$RB")"
echo "DEPOSITOR=$DEPOSITOR"
echo "RECIPIENT_A=$RA"
echo "RECIPIENT_B=$RB"
