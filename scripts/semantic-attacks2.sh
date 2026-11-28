#!/usr/bin/env bash
# Semantic attacks — versi resumable dengan keystore FRESH (keys-atk dibackup ke D:\).
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
ROOT="$HOME/privacy-solana"
cd "$ROOT"
RPC="http://127.0.0.1:8899"
SPC="$ROOT/client/target/release/spc"
KEYA="$ROOT/keys-atk"
KEYW="$KEYA/payer.json"
mkdir -p "$KEYA"

echo "==> [0] validator (resume bila mati)"
if ! solana --url $RPC cluster-version >/dev/null 2>&1; then
  nohup solana-test-validator > /tmp/validator-atk.log 2>&1 &
  for i in $(seq 1 30); do sleep 1; solana --url $RPC cluster-version >/dev/null 2>&1 && break; done
fi
solana config set --url $RPC >/dev/null

echo "==> [1] payer + funding"
if [ ! -f "$KEYW" ]; then solana-keygen new -o "$KEYW" --no-bip39-passphrase; fi
PAYER=$(solana-keygen pubkey "$KEYW")
B=$(solana balance "$PAYER" | awk '{print int($1)}')
[ "$B" -lt 5 ] && { solana airdrop 10 "$PAYER" >/dev/null 2>&1; sleep 2; solana airdrop 10 "$PAYER" >/dev/null 2>&1; }
echo "payer $PAYER: $(solana balance "$PAYER")"
[ "$(solana balance "$PAYER" | awk '{print int($1)}')" -lt 4 ] && { echo "FUND FAIL"; exit 2; }

echo "==> [2] keystore fresh: 3 note + deposit (leaf 3,4,5 — tree lanjut)"
if [ ! -f "$KEYA/notes.json" ]; then
  rm -f "$KEYA/notes.json"
  for j in 0 1 2; do
    $SPC --wallet "$KEYW" --keystore "$KEYA/notes.json" --rpc $RPC new-note >/dev/null
    $SPC --wallet "$KEYW" --keystore "$KEYA/notes.json" --rpc $RPC deposit --note $j >/dev/null || { echo "DEPOSIT $j FAIL"; exit 1; }
    echo "  deposit note $j ✓"
    sleep 3
  done
  cp -r "$KEYA" "/mnt/d/privacy solana/keys-atk-backup/" 2>/dev/null || mkdir -p "/mnt/d/privacy solana/keys-atk-backup" && cp "$KEYA/notes.json" "/mnt/d/privacy solana/keys-atk-backup/notes.json"
fi
$SPC --wallet "$KEYW" --keystore "$KEYA/notes.json" --rpc $RPC sync
echo "==> [3] jalankan semantic-attacks.py (T1-T4)"
python3 -I /mnt/d/"privacy solana"/scripts/semantic-attacks.py 2>&1 | tail -c 3000
