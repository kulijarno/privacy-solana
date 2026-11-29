#!/usr/bin/env bash
echo "== crate gnark-solana =="
ls ~/sunspot-repo/gnark-solana/crates/ 2>/dev/null
cat ~/sunspot-repo/gnark-solana/crates/*/Cargo.toml 2>/dev/null | grep -A2 "\[package\]" | head -12
echo "== API pencarian proof/format =="
grep -rn "pub fn\|pub struct\|pub enum" ~/sunspot-repo/gnark-solana/crates/*/src/*.rs 2>/dev/null | grep -iE "proof|solana|format|convert|change" | head -20
echo "== full hexdump proof (324B) =="
xxd ~/privacy-solana/circuits/withdraw/target/withdraw.proof | tail -18
echo "== pw penuh =="
xxd ~/privacy-solana/circuits/withdraw/target/withdraw.pw
