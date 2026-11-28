#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
# Jangan pernah hardcode seed phrase di repo. Isi lewat environment variable.
WORDS="${MNEMONIC:?Set MNEMONIC env var (devnet-only; jangan commit seed phrase)}"
DIR="$HOME/privacy-solana/keys-devnet"
mkdir -p "$DIR"
cd "$DIR"
rm -f wallet.json
# varian 1: relative path + dua newline (words + empty passphrase)
printf '%s\n\n' "$WORDS" | solana-keygen recover --no-bip39-passphrase --force prompt://wallet.json 2>&1 | tail -2
if [ -f wallet.json ]; then
  echo "RECOVERED: $(solana-keygen pubkey wallet.json)"
else
  echo "varian 1 gagal — varian 2: prompt:// + cd"
  printf '%s\n\n' "$WORDS" | solana-keygen recover --no-bip39-passphrase --force prompt:// 2>&1 | tail -3
  ls -la
fi
