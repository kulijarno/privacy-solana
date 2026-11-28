#!/usr/bin/env bash
# M4 — E2E di DEVNET sungguhan (bukan test-validator): deploy + 2 note + forgery test.
# Faucet devnet rate-limited (~2 req/jam) → airdrop dengan retry; kalau balance
# kurang, script berhenti dengan status jujur.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"

echo "==> sync project"
rsync -a --delete --exclude target --exclude keys --exclude keys-devnet --exclude .git "/mnt/d/privacy solana/" "$ROOT/"
cd "$ROOT"

echo "==> [1] config devnet + wallet"
solana config set --url https://api.devnet.solana.com >/dev/null
KEYS="$ROOT/keys-devnet"
mkdir -p "$KEYS"
if [ ! -f "$KEYS/wallet.json" ]; then
  solana-keygen new -o "$KEYS/wallet.json" --no-bip39-passphrase
fi
solana config set --keypair "$KEYS/wallet.json" >/dev/null

echo "==> [2] airdrop (retry — faucet rate-limited)"
for i in $(seq 1 6); do
  BAL=$(solana balance 2>/dev/null | awk '{print int($1)}')
  echo "  attempt $i: balance = ${BAL:-0} SOL"
  [ "${BAL:-0}" -ge 6 ] && break
  solana airdrop 5 >/dev/null 2>&1 || true
  sleep 20
done
BAL=$(solana balance 2>/dev/null | awk '{print int($1)}')
if [ "${BAL:-0}" -lt 5 ]; then
  echo "FAUCET_LIMITED: balance ${BAL:-0} SOL < 5 — coba lagi nanti (faucet ~2 req/jam)"
  exit 2
fi
echo "balance cukup: $(solana balance)"

echo "==> [3] program id + build + deploy"
mkdir -p target/deploy
if [ ! -f target/deploy/devnet-keypair.json ]; then
  solana-keygen new -s -o target/deploy/devnet-keypair.json --no-bip39-passphrase
fi
PROG_ID=$(solana-keygen pubkey target/deploy/devnet-keypair.json)
echo "program id: $PROG_ID"
sed -i "s/^declare_id!(\".*\")/declare_id!(\"$PROG_ID\")/" programs/shielded-pool/src/lib.rs
# vk: pakai artefak dari e2e-local (target/withdraw.vk) — regenerate bila tak ada
if [ ! -f circuits/withdraw/target/withdraw.vk ]; then
  export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"
  (cd "$SPC_CIRCUIT_DIR" && nargo compile >/dev/null 2>&1 && sunspot compile target/withdraw.json >/dev/null 2>&1 && sunspot setup target/withdraw.ccs >/dev/null 2>&1)
fi
cp circuits/withdraw/target/withdraw.vk programs/shielded-pool/vk/withdraw.vk
(cd programs/shielded-pool && cargo-build-sbf --tools-version v1.52) || { echo "PROGRAM BUILD FAIL"; exit 1; }
solana program deploy target/deploy/shielded_pool.so \
  --keypair target/deploy/devnet-keypair.json --fee-payer "$KEYS/wallet.json" \
  --with-compute-unit-price 10000 || { echo "DEPLOY FAIL"; exit 1; }
export SPC_PROGRAM_ID="$PROG_ID"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"

echo "==> [4] build client"
(cd client && cargo build --release 2>&1 | tail -1)
SPC="$ROOT/client/target/release/spc"

echo "==> [5] E2E devnet: initialize → 2×(deposit→sync) → withdraw → forgery"
rm -f "$KEYS/notes.json"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com initialize || { echo "INIT FAIL"; exit 1; }
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com new-note >/dev/null
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com deposit --note 0 || { echo "DEPOSIT FAIL"; exit 1; }
sleep 5
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com sync || { echo "SYNC FAIL"; exit 1; }
solana-keygen new --force -o "$KEYS/recipient.json" --no-bip39-passphrase >/dev/null
RECIP=$(solana-keygen pubkey "$KEYS/recipient.json")
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com withdraw --note 0 --recipient "$RECIP" || { echo "WITHDRAW FAIL"; exit 1; }
sleep 5
BAL=$(solana balance "$RECIP")
echo "saldo recipient devnet: $BAL"
[ "$BAL" = "1 SOL" ] && echo "DEVNET REAL-PROOF: PASS" || echo "DEVNET REAL-PROOF: SALO TIDAK SESUAI ($BAL)"

echo "==> [6] forgery test di devnet"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com new-note >/dev/null
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com deposit --note 1 >/dev/null || { echo "DEPOSIT2 FAIL"; exit 1; }
sleep 5
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com sync >/dev/null
if $SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" --rpc https://api.devnet.solana.com withdraw --note 1 --recipient "$RECIP" --corrupt-proof >/dev/null 2>&1; then
  echo "✗ FORGERY DITERIMA DI DEVNET — verifier bocor!"; exit 1
fi
echo "✓ forgery ditolak di devnet"

echo "SELESAI E2E-DEVNET."
