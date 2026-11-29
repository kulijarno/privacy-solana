#!/usr/bin/env bash
# MULTI-USER PRIVACY TEST (lokal) — metodologi lengkap tanpa batas faucet:
# 8 depositor, pendanaan masing-masing LANGSUNG dari faucet netral, jeda acak,
# relayer bersama didanai netral, shuffle withdraw, skenario A→B (disiplin vs naive).
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
RPC="http://127.0.0.1:8899"
SPC="$ROOT/client/target/release/spc"

echo "==> [0] validator + build + deploy"
pkill -f solana-test-validator 2>/dev/null || true; sleep 1
solana-test-validator --reset > validator.log 2>&1 &
VALIDATOR_PID=$!
# TANPA trap kill — validator harus tetap hidup selama analisis (restart menghapus
# entri index tx-status tertua → data analyst hilang)
for i in $(seq 1 60); do solana --url $RPC cluster-version >/dev/null 2>&1 && break; sleep 1; done
KEYS="$ROOT/keys-mul"   # workspace multi-user lokal
mkdir -p "$KEYS"
if [ ! -f "$KEYS/payer.json" ]; then solana-keygen new -o "$KEYS/payer.json" --no-bip39-passphrase; fi
solana config set --url "$RPC" --keypair "$KEYS/payer.json" >/dev/null
solana airdrop 100 >/dev/null 2>&1 || true

if [ ! -f "$ROOT/target/deploy/shielded_pool-keypair.json" ]; then
  solana-keygen new -s -o "$ROOT/target/deploy/shielded_pool-keypair.json" --no-bip39-passphrase
fi
PROG_ID=$(solana-keygen pubkey "$ROOT/target/deploy/shielded_pool-keypair.json")
sed -i "s/^declare_id!(\".*\")/declare_id!(\"$PROG_ID\")/" programs/shielded-pool/src/lib.rs
(cd programs/shielded-pool && cargo-build-sbf --tools-version v1.52) || { echo "BUILD FAIL"; exit 1; }
# vk artifacts (dari run sebelumnya bila ada; regenerasi bila tidak)
if [ ! -f circuits/withdraw/target/withdraw.vk ]; then
  (cd circuits/withdraw && nargo compile >/dev/null 2>&1 && sunspot compile target/withdraw.json >/dev/null 2>&1 && sunspot setup target/withdraw.ccs >/dev/null 2>&1)
fi
cp circuits/withdraw/target/withdraw.vk programs/shielded-pool/vk/withdraw.vk
(cd programs/shielded-pool && cargo-build-sbf --tools-version v1.52) || { echo "BUILD2 FAIL"; exit 1; }
solana program deploy target/deploy/shielded_pool.so --fee-payer "$KEYS/payer.json" || { echo "DEPLOY FAIL"; exit 1; }
export SPC_PROGRAM_ID="$PROG_ID"
export SPC_CIRCUIT_DIR="$ROOT/circuits/withdraw"
(cd client && cargo build --release 2>&1 | tail -1)

echo "==> [1] relayer didanai NETRAL (faucet langsung, bukan depositor)"
[ -f "$KEYS/relayer.json" ] || solana-keygen new -o "$KEYS/relayer.json" --no-bip39-passphrase >/dev/null
RELAYER=$(solana-keygen pubkey "$KEYS/relayer.json")
solana --url $RPC airdrop 3 "$RELAYER" >/dev/null && echo "relayer: $RELAYER (3 SOL dari faucet)"

echo "==> [2] initialize pool"
$SPC --wallet "$KEYS/payer.json" --keystore "$KEYS/pool-notes.json" --rpc "$RPC" initialize || { echo "INIT FAIL"; exit 1; }

echo "==> [3] 8 depositor — pendanaan faucet langsung per wallet (terpisah sempurna)"
echo "{" > "$KEYS/truth.json"; FIRST=1
for j in 1 2 3 4 5 6 7 8; do
  [ -f "$KEYS/d$j.json" ] || solana-keygen new -o "$KEYS/d$j.json" --no-bip39-passphrase >/dev/null
  DJ=$(solana-keygen pubkey "$KEYS/d$j.json")
  solana --url $RPC airdrop 2 "$DJ" >/dev/null 2>&1 || solana --url $RPC airdrop 1 "$DJ" >/dev/null 2>&1
  $SPC --wallet "$KEYS/d$j.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" new-note >/dev/null
  DEP=$($SPC --wallet "$KEYS/d$j.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" deposit --note 0 2>&1 | tail -1)
  echo "  deposit D$j ($DJ) ✓"
  [ $FIRST -eq 0 ] && echo "," >> "$KEYS/truth.json"; FIRST=0
  echo "  \"d$j\": {\"wallet\":\"$DJ\",\"leaf\":null}" >> "$KEYS/truth.json"
  sleep $((RANDOM % 31 + 15))   # jitter 15-45 dtk (fase-4: anti timing correlation)
done
echo "}" >> "$KEYS/truth.json"

echo "==> [4] sync semua + handoff note D1 → B"
for j in 1 2 3 4 5 6 7 8; do
  $SPC --wallet "$KEYS/d$j.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" sync >/dev/null 2>&1
done
echo "  phase gap 75 dtk (deposit-window ↔ withdraw-window terpisah)"
sleep 75
cp "$KEYS/notes-d1.json" "$KEYS/notes-B.json"
[ -f "$KEYS/b-known.json" ] || solana-keygen new -o "$KEYS/b-known.json" --no-bip39-passphrase >/dev/null
B_KNOWN=$(solana-keygen pubkey "$KEYS/b-known.json")
[ -f "$KEYS/merchant.json" ] || solana-keygen new -o "$KEYS/merchant.json" --no-bip39-passphrase >/dev/null
MERCHANT=$(solana-keygen pubkey "$KEYS/merchant.json")
echo "B_known=$B_KNOWN  merchant=$MERCHANT"

echo "==> [5] 8 withdraw VIA RELAYER, urutan ACAK (jeda acak)"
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
  sleep $((RANDOM % 31 + 20))   # jitter 20-50 dtk
done

echo "==> [6] skenario A→B: B (note D1) belanja — disiplin vs naive"
X1=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d1']['recipient'])")
N1=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d1']['withdraw_no'])")
X2=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d2']['recipient'])")
N2=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d2']['withdraw_no'])")
echo "  (a) DISIPLIN: X1(D1) → merchant (address tak dikenal)"
solana transfer --from "$KEYS/r$N1.json" "$MERCHANT" 0.99 --allow-unfunded-recipient >/dev/null && echo "    ✓"
echo "  (b) NAIVE: X2(D2) → B_known (co-mingle disengaja)"
solana transfer --from "$KEYS/r$N2.json" "$B_KNOWN" 0.99 --allow-unfunded-recipient >/dev/null && echo "    ✓"

echo "==> [7] ANALYST BATTERY (validator masih hidup — satu sesi)"
sleep 5
export RPC_URL="$RPC"
export PROG_ID="$PROG_ID"
python3 -I /mnt/d/"privacy solana"/scripts/analyst-report.py "$KEYS/truth.json" || echo "(analyst-report error — lihat atas)"
echo ""
echo "==> [8] graph_trace (balance-delta BFS, mixer-terminus) pada 3 recipient sampel"
for RR in 1 4 7; do
  RP=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d'+'$RR' if False else 'd1']['recipient'])" 2>/dev/null || true)
done
R1=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d1']['recipient'])")
R4=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d4']['recipient'])")
R8=$(python3 -c "import json; print(json.load(open('$KEYS/truth.json'))['d8']['recipient'])")
DW=$(python3 -c "import json; print(','.join(json.load(open('$KEYS/truth.json'))[f'd{j}']['wallet'] for j in range(1,9)))")
python3 -I /mnt/d/"privacy solana"/scripts/graph_trace.py --rpc "$RPC" --targets "$R1,$R4,$R8" --seeds "$DW" --depth 3 --min-amount 0.05 --limit 25 2>&1 | tail -25

echo "==> [9] DUST-TRACE (min-amount 0.0005 — edge rent sekecil apapun, uji leak dust/fee):"
python3 -I /mnt/d/"privacy solana"/scripts/graph_trace.py --rpc "$RPC" --targets "$R1,$R4,$R8" --seeds "$DW" --depth 3 --min-amount 0.0005 --limit 25 2>&1 | grep -E "MIXER TERMINUS|seed overlap|mixer terminus reached|SOURCE" | head -14

echo "SELESAI MULTI-USER LOCAL + ANALYSIS."
