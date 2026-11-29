#!/usr/bin/env bash
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
RPC="https://api.devnet.solana.com"
TOTAL=0
for f in ~/privacy-solana/keys-devnet/*.json ~/privacy-solana/keys-mu/*.json; do
  [ -f "$f" ] || continue
  # skip non-keypair json (notes/truth: berisi objek/map, bukan array)
  if ! python3 -c "import json,sys; d=json.load(open('$f')); assert isinstance(d,list) and len(d)==64 and all(isinstance(x,int) for x in d)" 2>/dev/null; then
    continue
  fi
  PK=$(solana-keygen pubkey "$f" 2>/dev/null)
  sleep 1
  B=$(solana --url "$RPC" balance "$PK" 2>/dev/null | awk '{print int($1*1e9)}')
  if [ -n "$B" ] && [ "$B" -gt 0 ]; then
    printf "%-16s %-46s %12.6f SOL\n" "$(basename $f .json)" "$PK" "$(awk "begin{print $B/1e9}")"
    TOTAL=$((TOTAL + B))
  fi
done
echo "-----------------------------------------"
echo "TOTAL LIQUID: $(awk "begin{print $TOTAL/1e9}") SOL ($TOTAL lamports)"
