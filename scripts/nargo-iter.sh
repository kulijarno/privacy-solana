#!/usr/bin/env bash
# Iterasi cepat M1: sync circuit → nargo test
mkdir -p ~/privacy-solana/circuits/withdraw
rsync -a --delete "/mnt/d/privacy solana/circuits/withdraw/" ~/privacy-solana/circuits/withdraw/
cd ~/privacy-solana/circuits/withdraw
export PATH="$HOME/.nargo/bin:$PATH"
nargo test 2>&1 | tail -c 6000
