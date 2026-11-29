#!/usr/bin/env bash
# ATTACK TESTS — double-spend, fake-root, tamper recipient (naive + smart).
# Kontrol positif membuktikan harness sehat; tiap serangan WAJIB ditolak dengan
# error yang sesuai. Validator fresh satu sesi.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
RPC="http://127.0.0.1:8899"
SPC="$ROOT/client/target/release/spc"

echo "==> [0] validator fresh + build + deploy"
pkill -f solana-test-validator 2>/dev/null || true; sleep 1
solana-test-validator --reset > validator.log 2>&1 &
VALIDATOR_PID=$!
trap 'kill $VALIDATOR_PID 2>/dev/null' EXIT
for i in $(seq 1 60); do solana --url $RPC cluster-version >/dev/null 2>&1 && break; sleep 1; done
KEYS="$ROOT/keys-atk"; mkdir -p "$KEYS"
if [ ! -f "$KEYS/payer.json" ]; then solana-keygen new -o "$KEYS/payer.json" --no-bip39-passphrase; fi
solana config set --url $RPC --keypair "$KEYS/payer.json" >/dev/null
solana airdrop 50 >/dev/null 2>&1 || true
if [ ! -f "$ROOT/target/deploy/shielded_pool-keypair.json" ]; then
  solana-keygen new -s -o "$ROOT/target/deploy/shielded_pool-keypair.json" --no-bip39-passphrase
fi
PROG_ID=$(solana-keygen pubkey "$ROOT/target/deploy/shielded_pool-keypair.json")
sed -i "s/^declare_id!(\".*\")/declare_id!(\"$PROG_ID\")/" programs/shielded-pool/src/lib.rs
if [ ! -f circuits/withdraw/target/withdraw.vk ]; then
  (cd circuits/withdraw && nargo compile >/dev/null 2>&1 && sunspot compile target/withdraw.json >/dev/null 2>&1 && sunspot setup target/withdraw.ccs >/dev/null 2>&1)
fi
cp circuits/withdraw/target/withdraw.vk programs/shielded-pool/vk/withdraw.vk
(cd programs/shielded-pool && cargo-build-sbf --tools-version v1.52) || { echo "BUILD FAIL"; exit 1; }
solana program deploy target/deploy/shielded_pool.so --fee-payer "$KEYS/payer.json" || { echo "DEPLOY FAIL"; exit 1; }
export SPC_PROGRAM_ID="$PROG_ID"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"
(cd client && cargo build --release 2>&1 | tail -1)

echo "==> [1] initialize + 3 deposit (N0, N1, N2)"
rm -f "$KEYS/notes.json"
$SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC initialize || { echo "INIT FAIL"; exit 1; }
for j in 0 1 2; do
  $SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC new-note >/dev/null
  $SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC deposit --note $j >/dev/null || { echo "DEPOSIT $j FAIL"; exit 1; }
  echo "  deposit note $j ✓"
done
sleep 3
$SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC sync || { echo "SYNC FAIL"; exit 1; }

REC1=$(solana-keygen pubkey "$KEYS/recipient.json" 2>/dev/null || { solana-keygen new --force -o "$KEYS/recipient.json" --no-bip39-passphrase >/dev/null; solana-keygen pubkey "$KEYS/recipient.json"; })
[ -f "$KEYS/recipient2.json" ] || solana-keygen new --force -o "$KEYS/recipient2.json" --no-bip39-passphrase >/dev/null
REC2=$(solana-keygen pubkey "$KEYS/recipient2.json")
[ -f "$KEYS/recipient3.json" ] || solana-keygen new --force -o "$KEYS/recipient3.json" --no-bip39-passphrase >/dev/null
REC3=$(solana-keygen pubkey "$KEYS/recipient3.json")
PASSED=0; FAILED=0

echo ""
echo "== T0 [kontrol positif]: withdraw note 0 biasa → HARUS SUKSES =="
if $SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC withdraw --note 0 --recipient "$REC1" >/dev/null 2>&1; then
  echo "  ✓ sukses — harness sehat"; PASSED=$((PASSED+1))
else
  echo "  ✗ GAGAL — harness rusak!"; FAILED=$((FAILED+1))
fi

echo ""
echo "== T1 [DOUBLE-SPEND]: withdraw note 0 LAGI (nullifier sama) → WAJIB DITOLAK =="
ERR=$($SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC withdraw --note 0 --recipient "$REC2" 2>&1) \
  && { echo "  ✗ DOUBLE-SPEND DITERIMA — SERIUS!"; FAILED=$((FAILED+1)); } || {
  if echo "$ERR" | grep -qiE "already in use|NullifierSpent"; then
    echo "  ✓ ditolak: nullifier sudah dipakai"; PASSED=$((PASSED+1))
  else
    echo "  ✗ ditolak tapi BUKAN karena nullifier (alasan salah = tes tidak membuktikan apa-apa)"; FAILED=$((FAILED+1))
  fi; }
echo "$ERR" | tail -3 | sed 's/^/    /'

echo ""
echo "== T2 [FAKE ROOT]: root 0x5a… tidak ada di root history → WAJIB DITOLAK StaleRoot =="
ERR=$($SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC withdraw --note 1 --recipient "$REC2" --fake-root 2>&1) \
  && { echo "  ✗ FAKE ROOT DITERIMA — SERIUS!"; FAILED=$((FAILED+1)); } || {
  if echo "$ERR" | grep -qi "StaleRoot"; then
    echo "  ✓ ditolak: StaleRoot ✓"; PASSED=$((PASSED+1))
  else
    echo "  ✗ ditolak tapi BUKAN StaleRoot (alasan salah)"; FAILED=$((FAILED+1))
  fi; }
echo "$ERR" | tail -3 | sed 's/^/    /'

echo ""
echo "== T3a [TAMPER NAIVE]: ganti recipient pubkey tanpa ganti hash → WAJIB DITOLAK RecipientMismatch =="
ERR=$($SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC withdraw --note 2 --recipient "$REC2" --tamper-recipient "$REC3" 2>&1) \
  && { echo "  ✗ TAMPER DITERIMA — SERIUS!"; FAILED=$((FAILED+1)); } || {
  if echo "$ERR" | grep -qi "RecipientMismatch"; then
    echo "  ✓ ditolak: RecipientMismatch ✓"; PASSED=$((PASSED+1))
  else
    echo "  ✗ ditolak tapi BUKAN RecipientMismatch (alasan salah)"; FAILED=$((FAILED+1))
  fi; }
echo "$ERR" | tail -3 | sed 's/^/    /'

echo ""
echo "== T3b [TAMPER SMART]: recipient + hash diganti bareng → WAJIB DITOLAK PiMismatch (binding) =="
ERR=$($SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC withdraw --note 2 --recipient "$REC2" --tamper-recipient-smart "$REC3" 2>&1) \
  && { echo "  ✗ SMART TAMPER DITERIMA — BINDING BOCOR!"; FAILED=$((FAILED+1)); } || {
  if echo "$ERR" | grep -qi "PiMismatch"; then
    echo "  ✓ ditolak: PiMismatch — binding pw↔args bekerja ✓"; PASSED=$((PASSED+1))
  else
    echo "  ✗ ditolak tapi BUKAN PiMismatch (alasan salah)"; FAILED=$((FAILED+1))
  fi; }
echo "$ERR" | tail -3 | sed 's/^/    /'

echo ""
echo "== T4 [kontrol]: note 2 masih utuh setelah 3 serangan → withdraw benar HARUS SUKSES =="
if $SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/notes.json" --rpc $RPC withdraw --note 2 --recipient "$REC3" >/dev/null 2>&1; then
  echo "  ✓ sukses — serangan tidak merusak note"; PASSED=$((PASSED+1))
else
  echo "  ✗ note rusak setelah serangan"; FAILED=$((FAILED+1))
fi

echo ""
echo "=========================================="
echo "HASIL: $PASSED PASS / $FAILED FAIL"
[ $FAILED -eq 0 ] && echo "SEMUA SERANGAN DITOLAK ✓" || echo "ADA SERANGAN YANG lolos — PERBAIKI!"
exit $FAILED
