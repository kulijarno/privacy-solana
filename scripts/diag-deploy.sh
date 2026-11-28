#!/usr/bin/env bash
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
solana program deploy --help 2>&1 | grep -iE "fee-payer|--keypair|--buffer|--program-id|with-compute" | head -12
echo "---"
solana program --help 2>&1 | grep -iE "fee-payer" | head -4
