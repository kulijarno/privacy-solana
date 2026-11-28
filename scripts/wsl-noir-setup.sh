#!/usr/bin/env bash
# Follow-up toolchain: noirup (URL benar) + sunspot v1.0.0 (binary prebuilt) + GNARK_VERIFIER_BIN.
# Jalankan di WSL: bash ~/privacy-solana/scripts/wsl-noir-setup.sh (atau via stdin)
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"

echo "==> [1/3] noirup + nargo 1.0.0-beta.22 (pin versi sunspot)"
mkdir -p "$HOME/.nargo/bin"
curl -LsSf https://raw.githubusercontent.com/noir-lang/noirup/main/install | bash
export PATH="$HOME/.nargo/bin:$PATH"
noirup -v 1.0.0-beta.22 || noirup
nargo --version || echo "NARGO GAGAL"

echo "==> [2/3] sunspot v1.0.0 (binary prebuilt linux amd64)"
cd /tmp
curl -sL -o sunspot.tar.gz https://github.com/reilabs/sunspot/releases/download/v1.0.0/sunspot_1.0.0_linux_amd64.tar.gz
tar xzf sunspot.tar.gz
mv -f sunspot /usr/local/bin/sunspot
sunspot --version 2>/dev/null || sunspot --help | head -5

echo "==> [3/3] GNARK_VERIFIER_BIN (butuh clone repo untuk sunspot deploy)"
if [ ! -d "$HOME/sunspot-repo/gnark-solana/crates/verifier-bin" ]; then
  rm -rf "$HOME/sunspot-repo"
  git clone --depth 1 https://github.com/reilabs/sunspot.git "$HOME/sunspot-repo"
fi
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
grep -q GNARK_VERIFIER_BIN ~/.bashrc 2>/dev/null || \
  echo "export GNARK_VERIFIER_BIN=$HOME/sunspot-repo/gnark-solana/crates/verifier-bin" >> ~/.bashrc
ls "$GNARK_VERIFIER_BIN" || echo "VERIFIER-BIN TIDAK DITEMUKAN"

echo "--- final versions ---"
nargo --version
command -v sunspot && (sunspot --version || true)
anchor --version
solana --version
cargo-build-sbf --version
echo "OK"
