#!/usr/bin/env bash
# ROUND 2 — jitter PROPER (fase-4 metodologi) + battery lengkap + dust-trace.
# Validator LOKAL masih hidup (lanjut pool yang sama, leaf 8-15).
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
RPC="http://127.0.0.1:8899"
SPC="$ROOT/client/target/release/spc"
KEYS="$ROOT/keys-mul2"
mkdir -p "$KEYS"
PROG_ID=$($HOME/.local/share/solana/install/active_release/bin/solana-keygen pubkey "$ROOT/target/deploy/shielded_pool-keypair.json")
export SPC_PROGRAM_ID="$PROG_ID"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"
KEYW="$ROOT/keys-devnet/wallet.json"

echo "==> [1] rebuild client (CU randomization fix)"
(cd client && cargo build --release 2>&1 | tail -1)

echo "==> [2] relayer gas check"
RELAYER=$(solana-keygen pubkey "$KEYS/relayer.json" 2>/dev/null || true)
if [ -z "$RELAYER" ] || [ -z "$(solana --url $RPC balance "$RELAYER" 2>/dev/null | awk '$1>0.05')" ]; then
  [ -f "$KEYS/relayer.json" ] || solana-keygen new -o "$KEYS/relayer.json" --no-bip39-passphrase >/dev/null
  RELAYER=$(solana-keygen pubkey "$KEYS/relayer.json")
  solana --url $RPC airdrop 3 "$RELAYER" >/dev/null 2>&1
fi
echo "relayer: $RELAYER (balance $(solana --url $RPC balance "$RELAYER"))"

echo "==> [3] initialize pool round-2 (tree lanjut di leaf 8)"
$SPC --wallet "$KEYS/payer2.json" --keystore "$KEYS/pool-notes.json" --rpc "$RPC" initialize 2>/dev/null \
  || $SPC --wallet "$ROOT/keys-mul/payer.json" --keystore "$KEYS/pool-notes.json" --rpc "$RPC" initialize 2>/dev/null \
  || echo "  (pool sudah init — lanjut)"

echo "==> [4] 8 depositor baru, pendanaan faucet langsung, jeda 15-45 dtk"
echo "{" > "$KEYS/truth.json"; FIRST=1
for j in 1 2 3 4 5 6 7 8; do
  [ -f "$KEYS/d$j.json" ] || solana-keygen new -o "$KEYS/d$j.json" --no-bip39-passphrase >/dev/null
  DJ=$(solana-keygen pubkey "$KEYS/d$j.json")
  BAL=$(solana --url $RPC balance "$DJ" 2>/dev/null | awk '{print int($1*1e9)}')
  if [ "${BAL:-0}" -lt 1005000 ]; then
    solana --url $RPC airdrop 2 "$DJ" >/dev/null 2>&1 || solana --url $RPC airdrop 1 "$DJ" >/dev/null 2>&1
  fi
  $SPC --wallet "$KEYS/d$j.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" new-note >/dev/null
  DEP=$($SPC --wallet "$KEYS/d$j.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" deposit --note 0 2>&1 | tail -1)
  echo "  deposit D$j ($DJ) — $DEP"
  [ $FIRST -eq 0 ] && echo "," >> "$KEYS/truth.json"; FIRST=0
  echo "  \"d$j\": {\"wallet\":\"$DJ\",\"leaf\":null}" >> "$KEYS/truth.json"
  sleep $((RANDOM % 31 + 15))
done
echo "}" >> "$KEYS/truth.json"

echo "==> [5] sync semua"
for j in 1 2 3 4 5 6 7 8; do
  $SPC --wallet "$KEYS/d$j.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" sync >/dev/null 2>&1
done

echo "==> [6] handoff D1-note → B (off-chain) + alamat B_known/merchant"
cp "$KEYS/notes-d1.json" "$KEYS/notes-B2.json"
[ -f "$KEYS/b-known.json" ] || solana-keygen new -o "$KEYS/b-known.json" --no-bip39-passphrase >/dev/null
B_KNOWN=$(solana-keygen pubkey "$KEYS/b-known.json")
[ -f "$KEYS/merchant.json" ] || solana-keygen new -o "$KEYS/merchant.json" --no-bip39-passphrase >/dev/null
MERCHANT=$(solana-keygen pubkey "$KEYS/merchant.json")

echo "==> [7] 8 withdraw VIA RELAYER, urutan ACAK, jeda 20-50 dtk"
ORDER=$(python3 -c "import random; print(' '.join(map(str, random.sample(range(1,9), 8))))")
echo "urutan: $ORDER"
N=0
for j in $ORDER; do
  N=$((N+1))
  [ -f "$KEYS/r$N.json" ] || solana-keygen new -o "$KEYS/r$N.json" --no-bip39-passphrase >/dev/null
  RPK=$(solana-keygen pubkey "$KEYS/r$N.json")
  OUT=$($SPC --wallet "$KEYS/relayer.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" withdraw --note 0 --recipient "$RPK" 2>&1) || { echo "$OUT"; echo "WITHDRAW D$j FAIL"; exit 1; }
  echo "withdraw #$N ← D$j → R$N ✓"
  python3 - "$KEYS/truth.json" "$j" "$RPK" "$N" << 'PYEOF'
import json, sys
p, dj, rpk, n = sys.argv[1:5]
d = json.load(open(p))
d[f"d{dj}"]["recipient"] = rpk
d[f"d{dj}"]["withdraw_no"] = int(n)
json.dump(d, open(p, "w"), indent=1)
PYEOF
  sleep $((RANDOM % 31 + 20))
done

echo "==> [8] skenario A→B"
X1=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d1']['recipient'])")
N1=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d1']['withdraw_no'])")
X2=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d2']['recipient'])")
N2=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d2']['withdraw_no'])")
echo "  (a) disiplin: X1(D1) → merchant"; solana transfer --from "$KEYS/r$N1.json" "$MERCHANT" 0.99 --allow-unfunded-recipient >/dev/null && echo "    ✓"
echo "  (b) naive: X2(D2) → B_known"; solana transfer --from "$KEYS/r$N2.json" "$B_KNOWN" 0.99 --allow-unfunded-recipient >/dev/null && echo "    ✓"
echo "  B_known=$B_KNOWN merchant=$MERCHANT"

echo "==> [9] ANALYST BATTERY (semua heuristik + dust-trace)"
sleep 5
export RPC_URL="$RPC"
export PROG_ID="$PROG_ID"
python3 -I /mnt/d/"privacy solana"/scripts/analysis/analyst-report.py "$KEYS/truth.json" || echo "(report error)"
echo ""
echo "==> [10] dust-trace (min-amount 0.0005 — edge rent sekecil apapun):"
DW=$(python3 -c "import json; print(','.join(json.load(open('$KEYS/truth.json'))[f'd{j}']['wallet'] for j in range(1,9)))")
R1=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d1']['recipient'])")
R5=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d5']['recipient'])")
R8=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d8']['recipient'])")
python3 -I /mnt/d/"privacy solana"/scripts/analysis/graph_trace.py --rpc "$RPC" --targets "$R1,$R5,$R8" --seeds "$DW" --depth 3 --min-amount 0.0005 --limit 30 2>&1 | grep -E "MIXER|seed overlap|mixer terminus|SOURCE" | head -14

echo "SELESAI ROUND-2 + BATTERY."
