#!/usr/bin/env bash
# Menunggu faucet devnet (retry tiap 8 menit, maks 15×), lalu auto-jalankan E2E devnet.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
solana config set --url https://api.devnet.solana.com >/dev/null
WALLET="$ROOT/keys-devnet/wallet.json"
[ -f "$WALLET" ] || { mkdir -p "$ROOT/keys-devnet"; solana-keygen new -o "$WALLET" --no-bip39-passphrase; }
solana config set --keypair "$WALLET" >/dev/null
PK=$(solana-keygen pubkey "$WALLET")

for i in $(seq 1 15); do
  BAL=$(solana balance 2>/dev/null | awk '{print int($1)}')
  echo "[$(date +%H:%M)] try $i: ${BAL:-0} SOL"
  if [ "${BAL:-0}" -ge 6 ]; then
    echo "FUNDED — menjalankan e2e-devnet.sh"
    bash /mnt/d/"privacy solana"/scripts/e2e-devnet.sh
    echo "DEVNET_E2E_EXIT=$?"
    exit 0
  fi
  solana airdrop 5 >/dev/null 2>&1 || true
  sleep 480
done
echo "STILL_UNFUNDED setelah 15 percobaan (~2 jam) — faucet masih menolak"
