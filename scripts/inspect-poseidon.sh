#!/usr/bin/env bash
SRC=/root/nargo/github.com/noir-lang/poseidon/v0.4.0
echo "== Nargo.toml =="; cat "$SRC/Nargo.toml"
echo "== src tree =="; find "$SRC/src" -name "*.nr" | head -30
echo "== pub mod / pub fn =="
grep -rn "^pub mod\|^mod \|pub fn hash\|pub mod" "$SRC/src" | head -40
