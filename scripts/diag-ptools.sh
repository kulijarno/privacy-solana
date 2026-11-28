#!/usr/bin/env bash
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
echo "== cargo di platform-tools yang ada di cache =="
for d in ~/.cache/solana/*/; do
  echo "--- $d"
  "$d/bin/cargo" --version 2>/dev/null || echo "(no cargo)"
  "$d/bin/rustc" --version 2>/dev/null || echo "(no rustc)"
done
echo "== sbf flags terkait platform-tools =="
cargo-build-sbf --help 2>&1 | grep -i -B1 -A2 "platform-tools\|toolchain" | head -20
echo "== isi v1.46.1 =="
ls ~/.cache/solana/v1.46.1/bin 2>/dev/null | head
