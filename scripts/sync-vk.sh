#!/usr/bin/env bash
# Restore programs/shielded-pool/vk/withdraw.vk from the committed hex (clean-clone build fix).
# WARNING: this is the verifying key of the INSECURE TEST trusted setup (single party).
# Whoever ran the setup can forge proofs. Devnet only. A real deployment needs a multi-party
# ceremony and a fresh vk.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p programs/shielded-pool/vk
xxd -r -p programs/shielded-pool/vk/withdraw.vk.hex > programs/shielded-pool/vk/withdraw.vk
echo "vk restored: $(stat -c%s programs/shielded-pool/vk/withdraw.vk) bytes (expect 908)"
