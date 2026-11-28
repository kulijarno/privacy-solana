#!/usr/bin/env bash
# E2E lokal (test-validator) — target "software benar-benar jalan" sebelum devnet.
# Jalankan DI DALAM WSL:
#   wsl -d Ubuntu -u root -- bash -c 'export GNARK_VERIFIER_BIN=...; bash /mnt/d/"privacy solana"/scripts/e2e-local.sh'
set -uo pipefail

export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
ROOT="$HOME/privacy-solana"

echo "==> sinkronisasi project dari /mnt/d"
mkdir -p "$ROOT"
rsync -a --delete --exclude target --exclude node_modules --exclude .git --exclude keys "/mnt/d/privacy solana/" "$ROOT/"
cd "$ROOT"

echo "==> [1] start test-validator"
pkill -f solana-test-validator 2>/dev/null || true
sleep 1
solana-test-validator --reset > validator.log 2>&1 &
VALIDATOR_PID=$!
trap 'kill $VALIDATOR_PID 2>/dev/null' EXIT
for i in $(seq 1 60); do
  solana cluster-version >/dev/null 2>&1 && break
  sleep 1
done
solana cluster-version || { echo "validator tidak siap"; exit 1; }
echo "validator di :8899 → $(curl -s localhost:8899 -X POST -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getVersion"}' | head -c 200)"
echo "config RPC → $(solana config get | grep 'RPC URL' || true)"
solana airdrop 500 >/dev/null 2>&1 || solana airdrop 100 >/dev/null 2>&1 || true

echo "==> [2] program id + declare_id sinkron"
mkdir -p target/deploy
if [ ! -f target/deploy/shielded_pool-keypair.json ]; then
  solana-keygen new -s -o target/deploy/shielded_pool-keypair.json --no-bip39-passphrase
fi
PROG_ID=$(solana-keygen pubkey target/deploy/shielded_pool-keypair.json)
echo "program id: $PROG_ID"
sed -i "s/^declare_id!(\".*\")/declare_id!(\"$PROG_ID\")/" programs/shielded-pool/src/lib.rs

echo "==> [3] nargo test (M1 circuit)"
(cd circuits/withdraw && nargo test) || { echo "M1 FAIL"; exit 1; }

echo "==> [3b] pipeline sunspot: compile → setup (insecure-test devnet) → embed VK"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"
cd "$SPC_CIRCUIT_DIR"
nargo compile >/dev/null 2>&1 || { echo "nargo compile FAIL"; exit 1; }
sunspot compile target/withdraw.json >/dev/null 2>&1 || { echo "sunspot compile FAIL"; exit 1; }
sunspot setup target/withdraw.ccs 2>&1 | tail -1
mkdir -p "$ROOT/programs/shielded-pool/vk"
cp target/withdraw.vk "$ROOT/programs/shielded-pool/vk/withdraw.vk"
echo "  vk embedded ($(stat -c%s target/withdraw.vk) bytes)"

echo "==> [4] build program (cargo-build-sbf, VERIFIER NYATA, platform-tools v1.52)"
cd "$ROOT"
(cd programs/shielded-pool && cargo-build-sbf --tools-version v1.52) || { echo "PROGRAM BUILD FAIL"; exit 1; }
ls -la target/deploy/*.so || { echo "NO .SO (cek root target/deploy)"; exit 1; }

echo "==> [5] deploy"
KEYS="$ROOT/keys"
mkdir -p "$KEYS"
if [ ! -f "$KEYS/wallet.json" ]; then
  solana-keygen new -o "$KEYS/wallet.json" --no-bip39-passphrase
fi
# CLI HARUS menunjuk test-validator lokal (bukan devnet) + wallet tes
solana config set --url http://127.0.0.1:8899 --keypair "$KEYS/wallet.json" >/dev/null
for i in $(seq 1 10); do
  BAL=$(solana balance 2>/dev/null | awk '{print int($1)}')
  [ "${BAL:-0}" -ge 5 ] && break
  solana airdrop 10 >/dev/null 2>&1 || true
  sleep 2
done
echo "payer balance: $(solana balance 2>/dev/null || echo 0)"
solana program deploy target/deploy/shielded_pool.so \
  --keypair target/deploy/shielded_pool-keypair.json \
  --fee-payer "$KEYS/wallet.json" || { echo "DEPLOY FAIL"; exit 1; }

echo "==> [6] build client + unit test"
(cd client && cargo test --release && cargo build --release) || { echo "CLIENT FAIL"; exit 1; }
SPC="$ROOT/client/target/release/spc"

echo "==> [7] E2E: initialize → deposit → sync → withdraw (PROOF NYATA)"
export SPC_PROGRAM_ID="$PROG_ID"
export SPC_CIRCUIT_DIR="$SPC_CIRCUIT_DIR"

rm -f "$KEYS/notes.json"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" initialize || { echo "INIT FAIL"; exit 1; }
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" new-note
DEP_OUT=$($SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" deposit --note 0 2>&1) || { echo "$DEP_OUT"; echo "DEPOSIT FAIL"; exit 1; }
echo "$DEP_OUT"
DEP_SIG=$(echo "$DEP_OUT" | tail -1 | grep -oE '[1-9A-HJ-NP-Za-km-z]{87,88}' | tail -1)
sleep 3 # tunggu finalisasi single-node validator

echo "==> diagnosa RPC (sebelum sync)"
WALLET_PK=$(solana-keygen pubkey "$KEYS/wallet.json")
echo "curl getTransaction($DEP_SIG):"
curl -s localhost:8899 -X POST -H "Content-Type: application/json" \
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getTransaction\",\"params\":[\"$DEP_SIG\",{\"encoding\":\"jsonParsed\",\"maxSupportedTransactionVersion\":0}]}" | head -c 1200
echo ""
echo "curl getSignaturesForAddress(program=$PROG_ID):"
curl -s localhost:8899 -X POST -H "Content-Type: application/json" \
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getSignaturesForAddress\",\"params\":[\"$PROG_ID\"]}" | head -c 500
echo ""
echo "curl getSignaturesForAddress(depositor=$WALLET_PK):"
curl -s localhost:8899 -X POST -H "Content-Type: application/json" \
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getSignaturesForAddress\",\"params\":[\"$WALLET_PK\"]}" | head -c 500
echo ""

echo "==> sync"
SYNC_OUT=$($SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" sync 2>&1) || { echo "$SYNC_OUT"; echo "SYNC FAIL"; exit 1; }
echo "$SYNC_OUT"

solana-keygen new --force -o "$KEYS/recipient.json" --no-bip39-passphrase
RECIP=$(solana-keygen pubkey "$KEYS/recipient.json")
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" withdraw --note 0 --recipient "$RECIP" || { echo "WITHDRAW FAIL"; exit 1; }
sleep 1

echo "==> [8] verifikasi saldo penerima (harus 1 SOL)"
BAL=$(solana balance "$RECIP")
echo "saldo recipient: $BAL"
[ "$BAL" = "1 SOL" ] && echo "E2E REAL-PROOF: PASS" || { echo "E2E REAL-PROOF: FAIL (saldo=$BAL)"; exit 1; }

echo "==> [9] PRIVACY VERIFICATION (K=8): asersi struktural + I(C;N) unlinkability"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" verify-privacy --k 8 || { echo "PRIVACY FAIL"; exit 1; }

echo "==> [9b] Uji negatif M3d: proof dikorupsi → program WAJIB menolak"
# note HARUS terdeposit dulu (bug desain uji lama: note tanpa deposit → gagal
# karena alasan salah = false positive)
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" new-note >/dev/null
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" deposit --note 9 >/dev/null || { echo "DEPOSIT FAIL (9b)"; exit 1; }
sleep 3
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" sync >/dev/null
solana-keygen new --force -o "$KEYS/recipient2.json" --no-bip39-passphrase >/dev/null
RECIP2=$(solana-keygen pubkey "$KEYS/recipient2.json")
if $SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" withdraw --note 9 --recipient "$RECIP2" --corrupt-proof >/dev/null 2>&1; then
  echo "✗ FORGERY DITERIMA — verifier bocor!"; exit 1
fi
echo "  ✓ proof palsu ditolak (forgery test)"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" withdraw --note 9 --recipient "$RECIP2" >/dev/null 2>&1 || { echo "✗ note tak bisa dibelanjakan setelah forgery attempt"; exit 1; }
echo "  ✓ note tetap utuh — hanya proof palsu yang ditolak"

echo "==> [10] linkability analyze"
$SPC --wallet "$KEYS/wallet.json" --keystore "$KEYS/notes.json" analyze || true

echo "SELESAI E2E-LOCAL (VERIFIER NYATA)."
