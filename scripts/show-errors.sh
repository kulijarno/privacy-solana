#!/usr/bin/env bash
cd ~/privacy-solana/programs/shielded-pool
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
cargo-build-sbf --features stub-verifier --tools-version v1.52 2>&1 | grep -E "^error(\[|:)|-->|cannot find|unresolved|expected" | head -60
