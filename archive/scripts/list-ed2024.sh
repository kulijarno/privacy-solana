#!/usr/bin/env bash
echo "== semua manifest edition2024 yang sudah ter-download =="
for f in /root/.cargo/registry/src/*/*/Cargo.toml; do
  if grep -q '^edition = "2024"' "$f" 2>/dev/null; then
    echo "$(basename $(dirname $f))"
  fi
done | sort -u
echo "== selesai =="
