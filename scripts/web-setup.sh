#!/usr/bin/env bash
# Pre-setup untuk web UI: validator fresh + deploy + init + fund web wallets + rebuild client.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
RPC="http://127.0.0.1:8899"
SPC="$ROOT/client/target/release/spc"
KEYW="$ROOT/server/web-ui/keys/payer.json"
mkdir -p "$ROOT/server/web-ui/keys"

echo "==> [0] validator fresh"
pkill -f solana-test-validator 2>/dev/null || true; sleep 1
solana-test-validator --reset > validator-web.log 2>&1 &
for i in $(seq 1 60); do solana --url $RPC cluster-version >/dev/null 2>&1 && break; sleep 1; done
solana --url $RPC cluster-version >/dev/null || { echo "VALIDATOR FAIL"; exit 1; }

if [ ! -f "$KEYW" ]; then solana-keygen new -o "$KEYW" --no-bip39-passphrase; fi
solana config set --url $RPC --keypair "$KEYW" >/dev/null
for i in 1 2 3 4 5 6; do
  B=$(solana balance | awk '{print int($1)}')
  [ "$B" -ge 20 ] && break
  solana airdrop 10 >/dev/null 2>&1; sleep 2
done
echo "payer balance: $(solana balance)"

echo "==> [1] deploy pool"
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
echo "PROG_ID=$PROG_ID"

echo "==> [2] init pool + fund web wallets"
if [ ! -f "$ROOT/server/web-ui/keys/relayer.json" ]; then solana-keygen new -o "$ROOT/server/web-ui/keys/relayer.json" --no-bip39-passphrase; fi
$SPC --wallet "$KEYW" --keystore "$ROOT/server/web-ui/keys/pool-notes.json" --rpc $RPC initialize || { echo "INIT FAIL"; exit 1; }
solana transfer --from "$KEYW" "$(solana-keygen pubkey "$ROOT/server/web-ui/keys/relayer.json")" 2 --allow-unfunded-recipient >/dev/null
echo "relayer funded: 2 SOL"

echo "==> [3] rebuild client (commitment_hex + NoteCommit)"
(cd client && cargo build --release 2>&1 | tail -1)

echo "==> [4] smoke: new-note + deposit via spc"
rm -f "$ROOT/server/web-ui/keys/notes.json"
$SPC --wallet "$KEYW" --keystore "$ROOT/server/web-ui/keys/notes.json" --rpc $RPC new-note >/dev/null
$SPC --wallet "$KEYW" --keystore "$ROOT/server/web-ui/keys/notes.json" --rpc $RPC deposit --note 0 >/dev/null && echo "smoke deposit ✓"
sleep 3
$SPC --wallet "$KEYW" --keystore "$ROOT/server/web-ui/keys/notes.json" --rpc $RPC sync >/dev/null && echo "smoke sync ✓"
echo "SELESAI PRE-SETUP."
