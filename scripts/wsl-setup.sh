#!/usr/bin/env bash
# Setup toolchain full di dalam WSL2 Ubuntu — stack: Noir (sunspot) + Solana CLI + Anchor.
# Jalankan DI DALAM Ubuntu (atau via: wsl -d Ubuntu -u root -- bash -c "..."):
#   bash "/mnt/d/privacy solana/scripts/wsl-setup.sh"
# Idempotent: aman dijalankan ulang.
set -uo pipefail

echo "==> [1/6] Base deps"
sudo apt-get update -qq
sudo apt-get install -y -qq build-essential pkg-config libssl-dev libudev-dev git curl ca-certificates

echo "==> [2/6] Rustup (stable)"
export PATH="$HOME/.cargo/bin:$PATH"
if ! command -v rustc >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable
fi
rustup update stable

echo "==> [3/6] Solana CLI (agave) — termasuk cargo-build-sbf"
if ! command -v solana >/dev/null 2>&1; then
  sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
fi
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

echo "==> [4/6] Noir (nargo) — PIN 1.0.0-beta.22 (versi yang di-pin sunspot)"
export PATH="$HOME/.nargo/bin:$PATH"
if ! command -v noirup >/dev/null 2>&1; then
  mkdir -p "$HOME/.nargo/bin"
  curl -L https://raw.githubusercontent.com/noir-lang/noir/main/noirup/install | bash
fi
noirup -v 1.0.0-beta.22 || noirup || echo "noirup gagal — install manual sebelum M1"

echo "==> [5/6] Sunspot (Noir -> Groth16 -> Solana verifier)"
if ! command -v sunspot >/dev/null 2>&1; then
  cargo install --git https://github.com/reilabs/sunspot sunspot --locked \
    || echo "sunspot gagal di-install via cargo — cek https://github.com/reilabs/sunspot (releases)"
fi

echo "==> [6/6] Anchor (opsional) + konfigurasi devnet + verifikasi"
if ! command -v anchor >/dev/null 2>&1; then
  cargo install --git https://github.com/coral-xyz/anchor avm --locked || true
  avm install 0.31.1 2>/dev/null && avm use 0.31.1 2>/dev/null || true
fi
solana config set --url https://api.devnet.solana.com

echo "--- versions ---"
rustc --version
cargo --version
solana --version
command -v nargo >/dev/null 2>&1 && nargo --version || echo "nargo: BELUM ADA"
command -v sunspot >/dev/null 2>&1 && sunspot --help | head -3 || echo "sunspot: BELUM ADA"
command -v anchor >/dev/null 2>&1 && anchor --version || echo "anchor: tidak terpasang (opsional)"

echo "==> Selesai. Keygen: solana-keygen new -o ~/.config/solana/devnet.json"
