#!/usr/bin/env bash
# M3a-final: prove + verify off-chain, inspeksi artefak bukti.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
CIRC=~/privacy-solana/circuits/withdraw
cd "$CIRC"
ls -la target/

echo "==> sunspot prove"
sunspot prove target/withdraw.json target/withdraw.gz target/withdraw.ccs target/withdraw.pk 2>&1 | tail -5
echo "--- artefak baru:"
find target -newer target/withdraw.pk -type f | head -8

echo "==> sunspot verify (off-chain sanity)"
PROOF=$(find target -newer target/withdraw.pk -type f -name "*proof*" | head -1)
echo "PROOF file: $PROOF"
sunspot verify --help 2>&1 | head -8
