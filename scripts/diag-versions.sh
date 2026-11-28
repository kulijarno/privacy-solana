#!/usr/bin/env bash
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
echo "== agave =="
solana --version
agave --version 2>/dev/null || true
echo "== sbf =="
cargo-build-sbf --version 2>&1 | head -3
echo "== isi bin dir =="
ls ~/.local/share/solana/install/active_release/bin | head -20
echo "== inverse deps crypto-common 0.2.2 =="
cd ~/privacy-solana
cargo tree -i crypto-common@0.2.2 2>&1 | head -20
echo "== inverse deps getrandom@0.4.3 =="
cargo tree -i getrandom@0.4.3 2>&1 | head -20
echo "== cargo version dipakai platform-tools v1.43 (kalau ada) =="
ls ~/.cache/solana 2>/dev/null | head
find ~/.cache/solana -maxdepth 3 -name "cargo*" 2>/dev/null | head -5
