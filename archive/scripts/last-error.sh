#!/usr/bin/env bash
cd ~/privacy-solana/client
export PATH="$HOME/.cargo/bin:$PATH"
cargo test --release 2>&1 | grep -B2 -A14 "E0308" | head -45
