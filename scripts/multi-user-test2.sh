#!/usr/bin/env bash
# RESUME multi-user test — path diperbaiki (recipient*/relayer di keys-devnet),
# top-up adaptif, deposit hanya bila belum punya leaf, truth dibangun ulang dari
# riwayat per-wallet. Withdraw LEBAR: semua D1-D7 via relayer bersama + skenario A→B.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
export SPC_PROGRAM_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export SPC_CIRCUIT_DIR="$HOME/privacy-solana/circuits/withdraw"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
KEYW="$ROOT/keys-devnet/wallet.json"
DEPOSITOR=$(solana-keygen pubkey "$KEYW")
KEYDEV="$ROOT/keys-devnet"
KEYS="$ROOT/keys-mu"
mkdir -p "$KEYS"
RPC="https://api.devnet.solana.com"
SPC="$ROOT/client/target/release/spc"
TRUTH="$KEYS/truth.json"

bal() { solana balance "$1" 2>/dev/null | awk '{print int($1*1e9)}'; }  # lamports int

echo "==> [1] perbaiki funding D1-D7 (top-up adaptif dari main, main jaga 0.05)"
declare -A D_WALLET
D_WALLET[1]="$KEYDEV/recipientA.json"
D_WALLET[2]="$KEYDEV/recipientB.json"
D_WALLET[3]="$KEYDEV/recipientC.json"
D_WALLET[4]="$KEYDEV/recipient.json"
D_WALLET[5]="$KEYS/d5.json"
D_WALLET[6]="$KEYS/d6.json"
D_WALLET[7]="$KEYS/d3.json"
for j in 1 2 3 4 5 6 7; do
  W="${D_WALLET[$j]}"
  B=$(bal "$W")
  NEED=$((1010000 - B))   # target 1.01 SOL
  if [ "$NEED" -gt 5000 ]; then
    AMSOL=$(python3 -c "print($NEED/1e9)")
    solana transfer --from "$KEYW" "$W" "$AMSOL" --allow-unfunded-recipient >/dev/null 2>&1 \
      || echo "  topup D$j gagal (main habis?) — balance $B lamports"
    sleep 2
  fi
  echo "D$j = $(solana-keygen pubkey "$W") balance: $(solana balance "$W")"
done
# relayer wajib punya gas untuk 7 withdraw (fee + rent nullifier)
RB=$(bal "$KEYS/relayer.json")
if [ "$RB" -lt 100000000 ]; then
  solana transfer --from "$KEYW" "$KEYS/relayer.json" 0.1 --allow-unfunded-recipient >/dev/null 2>&1 && echo "relayer topup 0.1"
fi

echo "==> [2] deposit D1-D7 (hanya yang belum punya leaf)"
echo "{" > "$TRUTH"; FIRST=1
for j in 1 2 3 4 5 6 7; do
  W="${D_WALLET[$j]}"
  SYNC_OUT=$($SPC --wallet "$W" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" sync 2>&1)
  LEAF=$(echo "$SYNC_OUT" | grep -oE "leaf_index [0-9]+" | awk '{print $2}' | head -1)
  if [ -z "$LEAF" ]; then
    DEP_OUT=$($SPC --wallet "$W" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" deposit --note 0 2>&1) || { echo "$DEP_OUT"; echo "DEPOSIT D$j FAIL"; exit 1; }
    sleep 3
    $SPC --wallet "$W" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" sync >/dev/null 2>&1
    LEAF=$(echo "$DEP_OUT" | grep -oE 'leaf_index [0-9]+' | awk '{print $2}' | head -1)
    SYNC_OUT=$($SPC --wallet "$W" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" sync 2>&1)
    LEAF=$(echo "$SYNC_OUT" | grep -oE "leaf_index [0-9]+" | awk '{print $2}' | head -1)
  fi
  DEPSIG=""  # ground truth via recipient+leaf (cukup untuk scoring)
  [ $FIRST -eq 0 ] && echo "," >> "$TRUTH"; FIRST=0
  echo "  \"d$j\": {\"wallet\":\"$(solana-keygen pubkey "$W")\",\"leaf\":\"$LEAF\"}" >> "$TRUTH"
  echo "D$j leaf=$LEAF ✓"
  sleep $((RANDOM % 8 + 2))
done
echo "}" >> "$TRUTH"

echo "==> [3] handoff note D1 → B (off-chain) + address B_known & merchant"
cp "$KEYS/notes-d1.json" "$KEYS/notes-B.json"
[ -f "$KEYDEV/b-known.json" ] || solana-keygen new -o "$KEYDEV/b-known.json" --no-bip39-passphrase >/dev/null
B_KNOWN=$(solana-keygen pubkey "$KEYDEV/b-known.json")
[ -f "$KEYDEV/merchant.json" ] || solana-keygen new -o "$KEYDEV/merchant.json" --no-bip39-passphrase >/dev/null
MERCHANT=$(solana-keygen pubkey "$KEYDEV/merchant.json")

echo "==> [4] 7 withdraw VIA RELAYER BERSAMA, urutan ACAK (jeda 3-10 dtk)"
ORDER=$(python3 -c "import random; print(' '.join(map(str, random.sample(range(1,8), 7))))")
echo "urutan: $ORDER"
N=0
for j in $ORDER; do
  N=$((N+1))
  [ -f "$KEYS/r$N.json" ] || solana-keygen new -o "$KEYS/r$N.json" --no-bip39-passphrase >/dev/null
  RPK=$(solana-keygen pubkey "$KEYS/r$N.json")
  OUT=$($SPC --wallet "$KEYS/relayer.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" withdraw --note 0 --recipient "$RPK" 2>&1) || { echo "$OUT"; echo "WITHDRAW D$j FAIL"; exit 1; }
  echo "withdraw #$N ← D$j → R$N ✓"
  python3 - "$TRUTH" "$j" "$RPK" "$N" << 'PYEOF'
import json, sys
p, dj, rpk, n = sys.argv[1:5]
d = json.load(open(p))
d[f"d{dj}"]["recipient"] = rpk
d[f"d{dj}"]["withdraw_no"] = int(n)
json.dump(d, open(p, "w"), indent=1)
PYEOF
  sleep $((RANDOM % 8 + 3))
done

echo "==> [5] skenario A→B: B belanja — disiplin vs naive"
X1=$(python3 -c "import json; print(json.load(open('$TRUTH'))['d1']['recipient'])")
N1=$(python3 -c "import json; print(json.load(open('$TRUTH'))['d1']['withdraw_no'])")
echo "  (a) DISIPLIN: X(D1) → merchant"
solana transfer --from "$KEYS/r$N1.json" "$MERCHANT" 0.99 --allow-unfunded-recipient >/dev/null && echo "    ✓ terkirim"
echo "  (b) NAIVE: X2(D2) → B_known (co-mingle disengaja)"
X2=$(python3 -c "import json; print(json.load(open('$TRUTH'))['d2']['recipient'])")
N2=$(python3 -c "import json; print(json.load(open('$TRUTH'))['d2']['withdraw_no'])")
solana transfer --from "$KEYS/r$N2.json" "$B_KNOWN" 0.99 --allow-unfunded-recipient >/dev/null && echo "    ✓ terkirim"
echo "  B_known=$B_KNOWN  merchant=$MERCHANT"

echo "SELESAI FLOW-MU. analyst-report + graph_trace berikutnya."
