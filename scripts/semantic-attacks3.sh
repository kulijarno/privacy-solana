#!/usr/bin/env bash
# Semantic attacks — SESI DETERMINISTIK: reset → deploy → init → deposit → 5 uji + 2 kontrol.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
RPC="http://127.0.0.1:8899"
SPC="$ROOT/client/target/release/spc"
KEYA="$ROOT/keys-atk"
KEYW="$KEYA/payer.json"
mkdir -p "$KEYA"

echo "==> [0] validator fresh"
pkill -f solana-test-validator 2>/dev/null || true; sleep 1
solana-test-validator --reset > validator-atk.log 2>&1 &
VALIDATOR_PID=$!
trap 'kill $VALIDATOR_PID 2>/dev/null' EXIT
for i in $(seq 1 60); do solana --url $RPC cluster-version >/dev/null 2>&1 && break; sleep 1; done
if [ ! -f "$KEYW" ]; then solana-keygen new -o "$KEYW" --no-bip39-passphrase; fi
solana config set --url $RPC --keypair "$KEYW" >/dev/null
solana airdrop 50 >/dev/null 2>&1; solana airdrop 20 >/dev/null 2>&1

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
solana program deploy target/deploy/shielded_pool.so --fee-payer "$KEYW" || { echo "DEPLOY FAIL"; exit 1; }
export SPC_PROGRAM_ID="$PROG_ID"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"
(cd client && cargo build --release 2>&1 | tail -1)

echo "==> [1] init + 3 deposit"
rm -f "$KEYA/notes.json"
$SPC --wallet "$KEYW" --keystore "$KEYA/notes.json" --rpc $RPC initialize || { echo "INIT FAIL"; exit 1; }
for j in 0 1 2; do
  $SPC --wallet "$KEYW" --keystore "$KEYA/notes.json" --rpc $RPC new-note >/dev/null
  $SPC --wallet "$KEYW" --keystore "$KEYA/notes.json" --rpc $RPC deposit --note $j >/dev/null || { echo "DEPOSIT $j FAIL"; exit 1; }
  echo "  deposit note $j ✓"
done
sleep 3
$SPC --wallet "$KEYW" --keystore "$KEYA/notes.json" --rpc $RPC sync || { echo "SYNC FAIL"; exit 1; }

echo "==> [2] SEMANTIC ATTACK SUITE"
python3 -I /mnt/d/"privacy solana"/scripts/semantic-attacks.py 2>&1 | tail -c 3000
PYEXIT=${PIPESTATUS[0]}
echo "PYTHON_EXIT=$PYEXIT"
exit $PYEXIT
