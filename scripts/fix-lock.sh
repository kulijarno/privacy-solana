#!/usr/bin/env bash
# Perbaiki Cargo.lock agar kompatibel dengan cargo 1.79 milik platform-tools sbf
# (crate edition2024 seperti crypto-common 0.2.x tidak bisa di-parse).
cd ~/privacy-solana
export PATH="$HOME/.cargo/bin:$PATH"

echo "== generate-lockfile (cargo 1.100, mendukung edition2024) =="
cargo generate-lockfile 2>&1 | tail -3

echo "== siapa yang menarik crypto-common? =="
cargo tree -i crypto-common 2>&1 | head -25

echo "== pin crypto-common 0.1.6 =="
cargo update -p crypto-common --precise 0.1.6 2>&1 | tail -6 || echo "PIN crypto-common GAGAL"

echo "== cek getrandom (0.3 = edition2024) =="
grep -A1 'name = "getrandom"' Cargo.lock | head -8
cargo update -p getrandom --precise 0.2.15 2>&1 | tail -4 || true

echo "== cek version-skew agave =="
command -v solana && solana --version
command -v cargo-build-sbf && cargo-build-sbf --version 2>&1 | head -2
grep -rn 'edition = "2024"' ~/.cargo/registry/src/*/crypto-common-0.1.6/Cargo.toml 2>/dev/null && echo "MASIH 2024?!" || echo "crypto-common 0.1.6 = edition2021 OK"
echo "DONE"
