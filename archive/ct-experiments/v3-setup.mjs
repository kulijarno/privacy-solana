// v3 setup (TEST-ONLY decoys): 8 fresh depositor wallets funded by the test wallet (funding graph is visible: decoys are test-only), 3 fresh relayers, 8 stealth recipients.
import fs from 'fs'; import { Keypair, Connection, Transaction, SystemProgram, sendAndConfirmTransaction } from '@solana/web3.js';
const conn = new Connection('https://api.devnet.solana.com', 'confirmed'); const D = '/downloads/privacy-solana-work/v3/';
const tre = Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync('/downloads/privacy-solana-work/devnet-wallet.json'))));
const mk = (n) => { const k = Keypair.generate(); fs.writeFileSync(D + n + '.json', JSON.stringify([...k.secretKey]), { mode: 0o600 }); return k; };
const dep = [...Array(8)].map((_, i) => mk('D' + (i + 1))), rel = [...Array(3)].map((_, i) => mk('REL' + (i + 1))), st = [...Array(8)].map((_, i) => mk('S' + (i + 1)));
const tx = new Transaction(); for (const d of dep) tx.add(SystemProgram.transfer({ fromPubkey: tre.publicKey, toPubkey: d.publicKey, lamports: 20_000_000 })); 
for (const r of rel) tx.add(SystemProgram.transfer({ fromPubkey: tre.publicKey, toPubkey: r.publicKey, lamports: 5_000_000 }));
console.log('fund sig', await sendAndConfirmTransaction(conn, tx, [tre]));
console.log(JSON.stringify({ depositors: dep.map(x => x.publicKey.toBase58()), relayers: rel.map(x => x.publicKey.toBase58()), stealth: st.map(x => x.publicKey.toBase58()) }));
