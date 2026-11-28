// baseline: 30 plain direct SOL transfers sender wallet -> recipient wallet (no privacy). analyst links by on-chain transfer edge.
const fs=require('fs');const {Keypair,Connection,Transaction,SystemProgram,sendAndConfirmTransaction}=require('@solana/web3.js');
const c=new Connection('https://api.devnet.solana.com','confirmed');const W='/downloads/privacy-solana-work/';
const t=Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(W+'devnet-wallet.json'))));
(async()=>{const S=[],R=[];for(let i=0;i<30;i++){S.push(Keypair.generate());R.push(Keypair.generate())}
for(let i=0;i<30;i+=10){const tx=new Transaction();S.slice(i,i+10).forEach(s=>tx.add(SystemProgram.transfer({fromPubkey:t.publicKey,toPubkey:s.publicKey,lamports:2000000})));await sendAndConfirmTransaction(c,tx,[t])}
const out=[];for(let i=0;i<30;i++){const tx=new Transaction().add(SystemProgram.transfer({fromPubkey:S[i].publicKey,toPubkey:R[i].publicKey,lamports:1000000}));out.push({sender:S[i].publicKey.toBase58(),recipient:R[i].publicKey.toBase58(),sig:await sendAndConfirmTransaction(c,tx,[S[i]])})}
fs.writeFileSync(W+'v6/baseline.json',JSON.stringify(out,null,1));console.log('ok',out.length)})();
