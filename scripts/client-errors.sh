#!/usr/bin/env bash
mkdir -p ~/privacy-solana/client
rsync -a --delete --exclude target "/mnt/d/privacy solana/client/" ~/privacy-solana/client/
rsync -a "/mnt/d/privacy solana/Cargo.toml" ~/privacy-solana/Cargo.toml 2>/dev/null || true
cd ~/privacy-solana/client
export PATH="$HOME/.cargo/bin:$PATH"
cargo test --release 2>&1 | grep -E "^error(\[|:)|--> src/" | head -80
