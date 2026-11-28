#!/usr/bin/env bash
pkill -f "node web/server.js" 2>/dev/null || true
sleep 1
cd ~/privacy-solana
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
export SPC_PROGRAM_ID="$(solana-keygen pubkey target/deploy/shielded_pool-keypair.json)"
export SPC_CIRCUIT_DIR="$HOME/privacy-solana/circuits/withdraw"
nohup node web/server.js > web/server.log 2>&1 &
disown
sleep 2
curl -s --max-time 8 http://127.0.0.1:3777/api/status | head -c 400
