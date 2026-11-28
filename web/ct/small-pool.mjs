// small-pool.mjs — devnet toolkit for the 0.01 SOL test pool (own deployment). DEVNET ONLY.
// usage: node small-pool.mjs init | deposit <walletKey.json> <noteOut.json> | withdraw <note.json> <recipientPubkey> <relayerKey.json> [fee]
import fs from 'fs'; import { createHash, randomBytes } from 'crypto'; import { execFileSync } from 'child_process';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, SystemProgram, ComputeBudgetProgram, sendAndConfirmTransaction } from '@solana/web3.js';
const CFG = JSON.parse(fs.readFileSync(process.env.SMALL_CFG || '/downloads/privacy-solana-work/small-pool.json', 'utf8'));
const PROG = new PublicKey(CFG.program); const RPC = 'https://api.devnet.solana.com';
const conn = new Connection(RPC, 'confirmed');
const [POOL] = PublicKey.findProgramAddressSync([Buffer.from('pool')], PROG);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const kp = f => Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(f, 'utf8'))));
const disc = n => createHash('sha256').update('global:' + n).digest().subarray(0, 8);
async function rpc(method, params) { for (let i = 0; i < 10; i++) { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); if (r.status === 429) { await sleep(1500 * (i + 1)); continue; } const j = await r.json(); if (j.error && /Too many|429/i.test(JSON.stringify(j.error))) { await sleep(1500 * (i + 1)); continue; } if (j.error) throw new Error(JSON.stringify(j.error)); return j.result; } throw new Error('rpc 429'); }
const { buildPoseidon } = await import('circomlibjs'); const poseidon = await buildPoseidon(); const F = poseidon.F;
const leToFr = b => F.toObject(F.e(BigInt('0x' + Buffer.from(b).reverse().toString('hex'))));
const frToLe32 = f => Buffer.from(F.toObject(F.e(f)).toString(16).padStart(64, '0'), 'hex').reverse();
const hash2 = (a, b) => frToLe32(poseidon([leToFr(a), leToFr(b)]));
const u64 = v => { const b = Buffer.alloc(32); b.writeBigUInt64LE(BigInt(v)); return b; };
const dec = b => F.toObject(F.e(BigInt('0x' + Buffer.from(b).reverse().toString('hex')))).toString();
const cmd = process.argv[2];
if (cmd === 'init') {
  const a = kp(process.env.HOME + '/pool-small/keys/deployer.json');
  const ix = new TransactionInstruction({ programId: PROG, data: disc('initialize'), keys: [{ pubkey: POOL, isSigner: false, isWritable: true }, { pubkey: a.publicKey, isSigner: true, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }] });
  console.log('init sig', await sendAndConfirmTransaction(conn, new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }), ix), [a]));
} else if (cmd === 'deposit') {
  const w = kp(process.argv[3]); const secret = randomBytes(31), nullifier = randomBytes(31);
  const s32 = Buffer.concat([secret, Buffer.alloc(1)]), n32 = Buffer.concat([nullifier, Buffer.alloc(1)]);
  const commitment = hash2(s32, n32);
  const ix = new TransactionInstruction({ programId: PROG, data: Buffer.concat([disc('deposit'), commitment]), keys: [{ pubkey: POOL, isSigner: false, isWritable: true }, { pubkey: w.publicKey, isSigner: true, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }] });
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }), ix), [w]);
  fs.writeFileSync(process.argv[4], JSON.stringify({ secret_hex: s32.toString('hex'), nullifier_hex: n32.toString('hex'), commitment_hex: commitment.toString('hex'), deposit_sig: sig, depositor: w.publicKey.toBase58() }), { mode: 0o600 });
  console.log('deposit', w.publicKey.toBase58(), sig);
} else if (cmd === 'withdraw') {
  const note = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const RECIP = new PublicKey(process.argv[4]); const relayer = kp(process.argv[5]); const FEE = BigInt(process.argv[6] || 500000);
  const depDisc = createHash('sha256').update('event:DepositEvent').digest().subarray(0, 8);
  let sigs = [], before; for (;;) { const page = await rpc('getSignaturesForAddress', [POOL.toBase58(), before ? { limit: 100, before } : { limit: 100 }]); if (!page.length) break; sigs.push(...page.map(s => s.signature)); before = page[page.length - 1].signature; if (page.length < 100) break; }
  const deposits = new Map(); const CF = '/tmp/small-leaves-cache.json'; const cache = fs.existsSync(CF) ? JSON.parse(fs.readFileSync(CF, 'utf8')) : {};
  for (const s of sigs) { if (!(s in cache)) { await sleep(250); const tx = await rpc('getTransaction', [s, { encoding: 'json', maxSupportedTransactionVersion: 0 }]); cache[s] = null; if (!tx) { delete cache[s]; continue; } if (!tx.meta.err) for (const line of tx.meta.logMessages || []) { if (!line.startsWith('Program data: ')) continue; const raw = Buffer.from(line.slice(14).trim(), 'base64'); if (raw.length < 48 || !raw.subarray(0, 8).equals(depDisc)) continue; cache[s] = [Number(raw.subarray(8).readBigUInt64LE(32)), raw.subarray(8, 40).toString('hex')]; } } if (cache[s]) deposits.set(cache[s][0], Buffer.from(cache[s][1], 'hex')); }
  fs.writeFileSync(CF, JSON.stringify(cache));
  const n = Math.max(...deposits.keys()) + 1; const leaves = []; for (let i = 0; i < n; i++) { if (!deposits.has(i)) throw new Error('missing leaf ' + i); leaves.push(deposits.get(i)); }
  const LEAF = leaves.findIndex(l => Buffer.from(l).toString('hex') === note.commitment_hex); if (LEAF < 0) throw new Error('note not in pool');
  const H = 16; const zeros = [Buffer.alloc(32)]; for (let k = 1; k < H; k++) zeros.push(hash2(zeros[k - 1], zeros[k - 1]));
  let layers = [leaves.map(l => Buffer.from(l))]; for (let k = 0; k < H; k++) { const prev = layers[k], next = []; for (let i = 0; i < Math.max(2, prev.length + (prev.length % 2)); i += 2) next.push(hash2(prev[i] || zeros[k], prev[i + 1] || zeros[k])); layers.push(next); }
  // top layers: pad with zero-chain
  for (let k = 0; k < H; k++) { if (layers[k + 1].length > 1 && k + 1 === H) break; }
  const root = layers[H][0];
  const acc = await rpc('getAccountInfo', [POOL.toBase58(), { encoding: 'base64' }]); const pd = Buffer.from(acc.value.data[0], 'base64');
  if (pd.indexOf(root) < 0) throw new Error('ROOT MISMATCH vs on-chain pool');
  const pe = [], pi = []; let idx = LEAF; for (let k = 0; k < H; k++) { const sib = idx % 2 === 0 ? idx + 1 : idx - 1; pe.push(layers[k][sib] || zeros[k]); pi.push(idx % 2); idx >>= 1; }
  const secret = Buffer.from(note.secret_hex, 'hex'), nullifier = Buffer.from(note.nullifier_hex, 'hex');
  const nh = hash2(nullifier, u64(LEAF)); const { keccak_256 } = await import('@noble/hashes/sha3.js').catch(() => import('@noble/hashes/sha3'));
  const rh = frToLe32(leToFr(Buffer.from(keccak_256(RECIP.toBytes()))));
  const toml = [`secret = "${dec(secret)}"`, `nullifier = "${dec(nullifier)}"`, `root = "${dec(root)}"`, `nullifier_hash = "${dec(nh)}"`, `recipient_hash = "${dec(rh)}"`, `fee = "${FEE}"`, `path_elements = [${pe.map(e => `"${dec(e)}"`).join(', ')}]`, `path_indices = [${pi.join(', ')}]`, ''].join('\n');
  const wd = '/tmp/wc-' + Date.now(); fs.cpSync('/downloads/privacy-solana-work/repo/circuits/withdraw', wd, { recursive: true }); fs.writeFileSync(wd + '/Prover.toml', toml);
  const T = process.env.HOME + '/tools'; execFileSync(T + '/nargo', ['execute'], { cwd: wd, stdio: 'pipe' });
  execFileSync(T + '/sunspot-bin', ['prove', 'target/withdraw.json', 'target/withdraw.gz', 'target/withdraw.ccs', 'target/withdraw.pk'], { cwd: wd, stdio: 'pipe' });
  const proof = fs.readFileSync(wd + '/target/withdraw.proof'), pw = fs.readFileSync(wd + '/target/withdraw.pw'); fs.rmSync(wd, { recursive: true });
  const [nullPda] = PublicKey.findProgramAddressSync([Buffer.from('nullifier'), nh], PROG);
  const packed = Buffer.concat([Buffer.from(new Uint32Array([proof.length]).buffer), proof, pw]); const feeBuf = Buffer.alloc(8); feeBuf.writeBigUInt64LE(FEE);
  const data = Buffer.concat([disc('withdraw'), root, nh, rh, feeBuf, Buffer.from(new Uint32Array([packed.length]).buffer), packed]);
  const ix = new TransactionInstruction({ programId: PROG, data, keys: [{ pubkey: POOL, isSigner: false, isWritable: true }, { pubkey: nullPda, isSigner: false, isWritable: true }, { pubkey: RECIP, isSigner: false, isWritable: true }, { pubkey: relayer.publicKey, isSigner: true, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }] });
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 250000 + Math.floor(Math.random() * 150000) }), ix), [relayer], { commitment: 'confirmed' });
  console.log('withdraw leaf', LEAF, 'to', RECIP.toBase58(), 'relayer', relayer.publicKey.toBase58(), sig);
}
