#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
CIRC=~/privacy-solana/circuits/withdraw
cd "$CIRC"
echo "==> sunspot verify off-chain"
sunspot verify target/withdraw.vk target/withdraw.proof target/withdraw.pw 2>&1 | tail -3

echo "==> ukuran & format"
for f in target/withdraw.proof target/withdraw.pw target/withdraw.vk; do
  echo "--- $f: $(stat -c%s $f) bytes"
  xxd "$f" | head -3
done
