// v7 setup: 150 depositor keys, 150 stealth keys, 25 independent funder wallets (each funded by its own single-recipient tx, random amount, random gaps)
const fs=require('fs');const {Keypair,Connection,Transaction,SystemProgram,sendAndConfirmTransaction}=require('@solana/web3.js');
const c=new Connection('https://api.devnet.solana.com','confirmed');const W='/downloads/privacy-solana-work/';
const t=Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(W+'devnet-wallet.json'))));
const mk=f=>{const k=Keypair.generate();fs.writeFileSync(W+f,JSON.stringify([...k.secretKey]),{mode:0o600});return k};
for(let i=1;i<=150;i++){mk(`v7/D${i}.json`);mk(`v7/S${i}.json`)}
(async()=>{for(let j=1;j<=25;j++){const k=mk(`v7/F${j}.json`);const amt=80000000+Math.floor(Math.random()*30000000);
 await sendAndConfirmTransaction(c,new Transaction().add(SystemProgram.transfer({fromPubkey:t.publicKey,toPubkey:k.publicKey,lamports:amt})),[t]);await new Promise(r=>setTimeout(r,Math.random()*1500))}
console.log('done',await c.getBalance(t.publicKey))})();
