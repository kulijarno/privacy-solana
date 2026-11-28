#!/usr/bin/env bash
# Regenerate lock + verifikasi graph + build program sbf (stub-verifier)
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
ROOT="$HOME/privacy-solana"

echo "== sync =="
rsync -a --delete --exclude target --exclude keys --exclude .git "/mnt/d/privacy solana/" "$ROOT/"
cd "$ROOT"

echo "== regenerate lock dengan solana-program 2.1.0 =="
rm -f Cargo.lock
cargo generate-lockfile 2>&1 | tail -3

echo "== pin blake3 turun sampai crypto-common 0.2 hilang =="
for v in 1.7.2 1.6.1 1.5.5; do
  if cargo update -p blake3 --precise "$v" >/dev/null 2>&1; then
    if grep -A1 'name = "crypto-common"' Cargo.lock | grep -q '0.2.2'; then
      echo "blake3 $v: crypto-common 0.2.2 masih ada — coba versi lebih lama"
    else
      echo "blake3 $v: bersih ✓"
      break
    fi
  else
    echo "blake3 $v: pin gagal — coba versi berikutnya"
  fi
done

echo "== fallback pin crypto-common@0.2.2 =="
cargo update -p crypto-common@0.2.2 --precise 0.1.6 2>&1 | tail -3 || true

echo "== crypto-common versions in lock =="
grep -A1 'name = "crypto-common"' Cargo.lock
echo "== blake3 / digest =="
grep -A1 'name = "blake3"' Cargo.lock | head -4
grep -A1 'name = "digest"' Cargo.lock | head -4
echo "== solana-program =="
grep -A1 'name = "solana-program"' Cargo.lock | head -4
echo "== blake3 / digest =="
grep -A1 'name = "blake3"' Cargo.lock | head -4
grep -A1 'name = "digest"' Cargo.lock | head -4
echo "== solana-program =="
grep -A1 'name = "solana-program"' Cargo.lock | head -4

echo "== build sbf (stub-verifier, platform-tools v1.52 = rustc 1.89, edition2024 ok) =="
(cd programs/shielded-pool && cargo-build-sbf --features stub-verifier --tools-version v1.52) 2>&1 | tail -18
echo "SBF_EXIT=$?"
ls -la programs/shielded-pool/target/deploy/*.so 2>/dev/null || echo "NO .SO"
