#!/usr/bin/env bash
# Restore vk/withdraw.vk for every program crate from the committed hex (clean-clone build fix).
# WARNING: this is the verifying key of the INSECURE TEST trusted setup (single party).
# Whoever ran the setup can forge proofs. Devnet only. A real deployment needs a multi-party
# ceremony and a fresh vk.
set -euo pipefail
cd "$(dirname "$0")/.."
for d in programs/shielded-pool programs/shielded-pool-gated; do
  [ -f "$d/vk/withdraw.vk.hex" ] || continue
  xxd -r -p "$d/vk/withdraw.vk.hex" > "$d/vk/withdraw.vk"
  echo "$d: vk restored, $(stat -c%s "$d/vk/withdraw.vk") bytes (expect 908)"
done
