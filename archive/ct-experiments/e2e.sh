#!/bin/bash
# e2e.sh: one-command DEVNET end-to-end test of the 0.01 SOL test pool (own test deployment, NOT the immutable 1 SOL pool).
# Needs: node + @solana/web3.js, small-pool.mjs + small-pool.json (this repo's web/ct), nargo + sunspot-bin in ~/tools, repo/circuits/withdraw,
#        FUNDER=<keyfile of a DEVNET throwaway wallet with >= 0.05 SOL> and RELAYER=<keyfile of a funded devnet relayer, >= 0.01 SOL>.
# Steps: fresh depositor + stealth recipient -> deposit -> negative tests (simulate only) -> real withdraw via relayer -> verify balances.
set -euo pipefail
: "${FUNDER:?set FUNDER=devnet funder keyfile}"; : "${RELAYER:?set RELAYER=devnet relayer keyfile}"
export NODE_PATH=${NODE_PATH:-$PWD/node_modules}; T=$(mktemp -d); echo "work dir $T (throwaway keys, devnet only)"
node -e "
const {Keypair,Connection,Transaction,SystemProgram,sendAndConfirmTransaction}=require('@solana/web3.js'),fs=require('fs');
const c=new Connection('https://api.devnet.solana.com','confirmed');
const f=Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(process.env.FUNDER))));
for(const n of ['D','S'])fs.writeFileSync('$T/'+n+'.json',JSON.stringify([...Keypair.generate().secretKey]));
const D=Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync('$T/D.json'))));
sendAndConfirmTransaction(c,new Transaction().add(SystemProgram.transfer({fromPubkey:f.publicKey,toPubkey:D.publicKey,lamports:11050000})),[f]).then(s=>console.log('funded depositor',s.slice(0,16)))"
SPUB=$(node -e "const {Keypair}=require('@solana/web3.js');console.log(Keypair.fromSecretKey(new Uint8Array(JSON.parse(require('fs').readFileSync('$T/S.json')))).publicKey.toBase58())")
node small-pool.mjs deposit $T/D.json $T/note.json | tail -1
for m in valid random_proof alt_recipient alt_fee alt_root alt_nullifier; do NEG=$m node small-pool.mjs withdraw $T/note.json $SPUB $RELAYER 1000000 2>&1 | tail -1 | cut -c1-140; done
echo "--- real withdraw (uniform relayer fields by default)"
node small-pool.mjs withdraw $T/note.json $SPUB $RELAYER 1000000 | tail -1
echo "--- reuse must fail (simulate)"; NEG=reuse node small-pool.mjs withdraw $T/note.json $SPUB $RELAYER 1000000 2>&1 | tail -1 | cut -c1-140
node -e "const {Connection,PublicKey}=require('@solana/web3.js');new Connection('https://api.devnet.solana.com').getBalance(new PublicKey('$SPUB')).then(b=>console.log('recipient balance',b,'(expect 9000000 = 10000000 - 1000000 fee)'))"
