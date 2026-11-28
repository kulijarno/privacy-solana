#!/usr/bin/env bash
# MULTI-USER PRIVACY TEST — K=8 depositor independen + shuffle + jeda acak + relayer bersama.
# Metodologi (standar user): pendanaan terpisah per depositor, ≥8 catatan, urutan acak,
# relayer BERSAMA (simulasi jaringan relayer) untuk SEMUA withdraw, recipient fresh acak.
# Skenario A→B: note di-handoff ke B (off-chain), B withdraw → X; X→merchant (disiplin)
# vs X→B_known (naive) — diukur apakah analyst menemukan keduanya.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
export SPC_PROGRAM_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export SPC_CIRCUIT_DIR="$HOME/privacy-solana/circuits/withdraw"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
KEYW="$ROOT/keys-devnet/wallet.json"
DEPOSITOR=$(solana-keygen pubkey "$KEYW")
KEYS="$ROOT/keys-mu"          # workspace wallet multi-user
mkdir -p "$KEYS"
RPC="https://api.devnet.solana.com"
SPC="$ROOT/client/target/release/spc"
TRUTH="$KEYS/truth.json"

echo "==> [0] cek dana (7 recipient-dana: 4×1 SOL recipient lama + main + relayer)"
MAIN_BAL=$(solana balance | awk '{print int($1*1000)}')
echo "main: $(solana balance) | recipient lama: A/B/C + GGVf (masing 1 SOL)"
[ "$MAIN_BAL" -lt 2200 ] && { echo "MAIN KURANG untuk topup fee (butuh ≥2.2 SOL di main)"; exit 2; }

echo "==> [1] topology K=7 (dana tersedia): 4 depositor = recipient lama (re-deposit, diakui jujur),"
echo "    2 depositor via intermediary unik dari main, 1 depositor via relayer. K=8 bila +1 SOL."
gen_kp() { solana-keygen new -o "$1" --no-bip39-passphrase >/dev/null 2>&1; solana-keygen pubkey "$1"; }

declare -A D_WALLET
declare -A D_SRC
REC_OLD=("$KEYS/recipientA.json" "$KEYS/recipientB.json" "$KEYS/recipientC.json" "$KEYS/recipient.json")
N=0
# [1a] 4 recipient lama deposit LANGSUNG (topup fee 0.01 dari main)
for SRC in "${REC_OLD[@]}"; do
  N=$((N+1))
  solana transfer --from "$KEYW" "$SRC" 0.01 --allow-unfunded-recipient >/dev/null && sleep 2
  echo "D$N = $SRC (re-deposit langsung, topup fee 0.01)"
  D_WALLET[$N]="$SRC"
done
# [1b] 2 depositor via main→I→D
for j in 1 2; do
  N=$((N+1))
  IJ=$(gen_kp "$KEYS/i$j.json");  DJ=$(gen_kp "$KEYS/d$j.json")
  solana transfer --from "$KEYW" "$IJ" 1.011 --allow-unfunded-recipient >/dev/null && sleep 2
  solana transfer --from "$KEYS/i$j.json" "$DJ" 1.005 --allow-unfunded-recipient >/dev/null && sleep 2
  echo "D$N ($DJ) ← I$j ← main"
  D_WALLET[$N]="$KEYS/d$j.json"
done
# [1c] 1 depositor via relayer→I→D (sumber non-depositor)
N=$((N+1))
IJ=$(gen_kp "$KEYS/i3.json");  DJ=$(gen_kp "$KEYS/d3.json")
solana transfer --from "$KEYS/relayer.json" "$IJ" 1.011 --allow-unfunded-recipient >/dev/null && sleep 2
solana transfer --from "$KEYS/i3.json" "$DJ" 1.005 --allow-unfunded-recipient >/dev/null && sleep 2
echo "D$N ($DJ) ← I ← relayer (non-depositor)"
D_WALLET[$N]="$KEYS/d3.json"

echo "==> [2] 7 deposit dari 7 wallet BERBEDA (jeda acak 3–12 dtk)"
> "$TRUTH"; echo "{" >> "$TRUTH"
FIRST=1
for j in 1 2 3 4 5 6 7; do
  W="${D_WALLET[$j]}"
  $SPC --wallet "$W" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" new-note >/dev/null
  DEP=$($SPC --wallet "$W" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" deposit --note 0 2>&1 | tail -1)
  SIG=$(echo "$DEP" | grep -oE '[1-9A-HJ-NP-Za-km-z]{87,88}' | tail -1)
  [ $FIRST -eq 0 ] && echo "," >> "$TRUTH"; FIRST=0
  echo "  \"d$j\": {\"dep_sig\":\"$SIG\",\"wallet\":\"$(solana-keygen pubkey "$W")\"}" >> "$TRUTH"
  echo "deposit D$j ✓  $SIG"
  sleep $((RANDOM % 10 + 3))
done
echo "}" >> "$TRUTH"

echo "==> [3] jeda pemisahan window (45 dtk) + sinkronisasi leaf semua depositor"
sleep 45
for j in 1 2 3 4 5 6 7; do
  $SPC --wallet "${D_WALLET[$j]}" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" sync >/dev/null 2>&1 || echo "  sync D$j gagal (diabaikan — fallback sig)"
done

echo "==> [4] handoff note D1 → B (simulasi kirim privat A→B, off-chain)"
cp "$KEYS/notes-d1.json" "$KEYS/notes-B.json"
B_KNOWN=$(gen_kp "$KEYS/b-known.json")   # wallet publik milik B (untuk skenario naive)
MERCHANT=$(gen_kp "$KEYS/merchant.json") # merchant tak dikenal (skenario disiplin)

echo "==> [5] 7 withdraw VIA RELAYER BERSAMA, urutan ACAK, recipient fresh acak"
ORDER=$(python3 -c "import random; print(' '.join(map(str, random.sample(range(1,8), 7))))")
echo "urutan withdraw: $ORDER"
N=0
for j in $ORDER; do
  N=$((N+1))
  RJ=$(gen_kp "$KEYS/r$N.json")
  RPK=$(solana-keygen pubkey "$RJ")
  DELAY=$((RANDOM % 9 + 3))
  OUT=$($SPC --wallet "$KEYS/relayer.json" --keystore "$KEYS/notes-d$j.json" --rpc "$RPC" withdraw --note 0 --recipient "$RPK" 2>&1) || { echo "$OUT"; echo "WITHDRAW D$j FAIL"; exit 1; }
  echo "withdraw #$N ← D$j → R$N ✓ (jeda ${DELAY}s)"
  # catat ground truth
  python3 - "$TRUTH" "$j" "$RPK" "$N" << 'EOF'
import json, sys
p, dj, rpk, n = sys.argv[1:5]
d = json.load(open(p))
d[f"d{dj}"]["recipient"] = rpk
d[f"d{dj}"]["withdraw_no"] = int(n)
json.dump(d, open(p, "w"), indent=1)
EOF
  sleep "$DELAY"
done

echo "==> [6] skenario A→B: B belanja dari X — disiplin vs naive"
# withdraw D5 sudah jadi salah satu dari 8 (recipient R_j). X-nya:
X5=$(python3 -c "import json; print(json.load(open('$TRUTH'))['d5']['recipient'])")
echo "B (note D5) sudah terima 1 SOL di X=$X5"
echo "  (a) DISIPLIN: X → merchant (address tak dikenal) — tanpa co-mingle"
solana transfer --from "$KEYS/r$(python3 -c "import json; print(json.load(open('$TRUTH'))['d5']['withdraw_no'])").json" "$MERCHANT" 0.99 --allow-unfunded-recipient >/dev/null
echo "  (b) NAIVE: X2 → B_known — co-mingle (dari withdraw D1 sebagai contoh kedua)"
X1=$(python3 -c "import json; print(json.load(open('$TRUTH'))['d1']['recipient'])")
N1=$(python3 -c "import json; print(json.load(open('$TRUTH'))['d1']['withdraw_no'])")
solana transfer --from "$KEYS/r$N1.json" "$B_KNOWN" 0.99 --allow-unfunded-recipient >/dev/null
echo "  B_known=$B_KNOWN  merchant=$MERCHANT"

echo "==> SELESAI FLOW. analyst-report berikutnya."
echo "MAIN_BAL_END=$(solana balance | awk '{print $1}')"
