#!/usr/bin/env bash
# M3a v2 — pipeline sunspot penuh dengan nilai probe dari client.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"

echo "==> sync project"
mkdir -p ~/privacy-solana
rsync -a --delete --exclude target --exclude keys --exclude .git "/mnt/d/privacy solana/" ~/privacy-solana/
CIRC=~/privacy-solana/circuits/withdraw
ART=/tmp/m3art
rm -rf "$ART" && mkdir -p "$ART"

echo "==> [1] build client (untuk probe)"
(cd ~/privacy-solana/client && cargo build --release 2>&1 | tail -1)
SPC=~/privacy-solana/client/target/release/spc

echo "==> [2] probe → Prover.toml (Poseidon klien)"
$SPC probe | tee "$ART/Prover.toml"

echo "==> [3] nargo compile (ACIR)"
cp "$ART/Prover.toml" "$CIRC/Prover.toml"
cd "$CIRC"
nargo compile 2>&1 | tail -2
ls target/*.json | head -3

echo "==> [4] sunspot compile (ACIR → CCS)"
sunspot compile target/withdraw.json 2>&1 | tail -3
find . /tmp -maxdepth 2 -name "*.ccs" -newer target/withdraw.json 2>/dev/null | head -3
CCS=$(find "$CIRC" /tmp -maxdepth 3 -name "*.ccs" 2>/dev/null | head -1)
echo "CCS: $CCS"

echo "==> [5] sunspot setup (pk+vk, insecure-test devnet only)"
cd "$(dirname "$CCS")"
sunspot setup "$CCS" 2>&1 | tail -3
find "$CIRC" /tmp -maxdepth 3 \( -name "*pk*" -o -name "*vk*" \) -newer "$CCS" 2>/dev/null | grep -v verifier-bin | head -6

echo "==> [6] nargo execute (witness)"
cd "$CIRC"
nargo execute 2>&1 | tail -3
find target -name "*witness*" -o -name "*.tr*" | head -3
WIT=$(find target -name "*.tr*" -o -name "*witness*" 2>/dev/null | head -1)
echo "WIT: $WIT"
echo "==> SELESAI M3a v2"
