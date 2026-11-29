#!/usr/bin/env bash
# Devnet demo launcher (Render). Builds the layout server.js expects under $HOME.
set -e
APP="$(cd "$(dirname "$0")" && pwd)"
R="$HOME/privacy-solana"
mkdir -p "$R/web/keys" "$R/client/target/release" "$HOME/.local/share/solana/install/active_release/bin"
cp "$APP/server.js" "$R/web/server.js"
rm -rf "$R/web/public"; cp -r "$APP/public" "$R/web/public"
# web3 browser bundle (fetched at start so it is not stored in the repo)
if [ ! -s "$R/web/public/vendor/solana-web3.js" ]; then
  cp "$APP/node_modules/@solana/web3.js/lib/index.iife.min.js" "$R/web/public/vendor/solana-web3.js"
fi
mk() { printf '#!/bin/sh\nSHIM_TOOL=%s exec node %s/shim/toolchain.mjs "$@"\n' "$1" "$APP" > "$2"; chmod +x "$2"; }
mk spc "$R/client/target/release/spc"
mk solana "$HOME/.local/share/solana/install/active_release/bin/solana"
mk solana-keygen "$HOME/.local/share/solana/install/active_release/bin/solana-keygen"
export NODE_PATH="$APP/node_modules"
export RPC_URL="${RPC_URL:-https://api.devnet.solana.com}"
export NETWORK=devnet
export PROG_ID="${PROG_ID:-J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv}"
export DEVNET_FAST_QUEUE=1
export PORT="${PORT:-3777}"
cd "$R"
exec node web/server.js
