#!/bin/bash
export PATH=$HOME/tools/agave/bin:$PATH
W=/downloads/privacy-solana-work
for i in 1 2 3 4 5 6 7 8; do
 solana program deploy /tmp/ps/target/deploy/giling_pool2.so --buffer $W/giling2-buffer-keypair.json --program-id $W/giling2-program-keypair.json --keypair $W/devnet-wallet.json --url devnet --max-sign-attempts 30 >>/tmp/deploy2.log 2>&1 && { echo DEPLOYED >>/tmp/deploy2.log; break; }
 sleep 5
done
