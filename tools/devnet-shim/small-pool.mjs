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
const RPCS = (process.env.RPC_URLS || (RPC + ',https://devnet.rpcpool.com')).split(',').map((x) => x.trim()).filter(Boolean);
async function rpc(method, params) { let last; for (let i = 0; i < 14; i++) { const url = RPCS[i % RPCS.length]; try { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) }); if (r.status === 429 || r.status >= 500) { last = 'http ' + r.status; await sleep(600 * (1 + (i >> 1)) + Math.random() * 400); continue; } const j = await r.json(); if (j.error && /Too many|429|rate/i.test(JSON.stringify(j.error))) { last = 'rate'; await sleep(600 * (1 + (i >> 1)) + Math.random() * 400); continue; } if (j.error) throw new Error(JSON.stringify(j.error)); return j.result; } catch (e) { if (/^Error: \{/.test(String(e))) throw e; last = String(e.message || e); await sleep(500 + Math.random() * 500); } } throw new Error('rpc failed after retries: ' + last); }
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
} else if (cmd === 'relay') {
  const B = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const relayer = kp(process.argv[4]); const RECIP = new PublicKey(B.recipient);
  const root = Buffer.from(B.root, 'hex'), nh = Buffer.from(B.nullifier_hash, 'hex'), rh = Buffer.from(B.recipient_hash, 'hex'), packed = Buffer.from(B.proof, 'hex');
  const { keccak_256 } = await import('@noble/hashes/sha3.js').catch(() => import('@noble/hashes/sha3'));
  if (Buffer.compare(rh, Buffer.from(frToLe32(leToFr(Buffer.from(keccak_256(RECIP.toBytes())))))) !== 0) throw new Error('recipient_hash does not match recipient');
  const [nullPda] = PublicKey.findProgramAddressSync([Buffer.from('nullifier'), nh], PROG);
  const feeBuf = Buffer.alloc(8); feeBuf.writeBigUInt64LE(BigInt(B.fee));
  const data = Buffer.concat([disc('withdraw'), root, nh, rh, feeBuf, Buffer.from(new Uint32Array([packed.length]).buffer), packed]);
  const ix = new TransactionInstruction({ programId: PROG, data, keys: [{ pubkey: POOL, isSigner: false, isWritable: true }, { pubkey: nullPda, isSigner: false, isWritable: true }, { pubkey: RECIP, isSigner: false, isWritable: true }, { pubkey: relayer.publicKey, isSigner: true, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }] });
  const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: 300000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }), ix];
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [relayer], { commitment: 'confirmed' });
  console.log('relay to', RECIP.toBase58(), 'relayer', relayer.publicKey.toBase58(), sig);
} else if (cmd === 'leaves') {
  const depDisc = createHash('sha256').update('event:DepositEvent').digest().subarray(0, 8);
  let sigs = [], before; for (;;) { const page = await rpc('getSignaturesForAddress', [POOL.toBase58(), before ? { limit: 100, before } : { limit: 100 }]); if (!page.length) break; sigs.push(...page.map(s => s.signature)); before = page[page.length - 1].signature; if (page.length < 100) break; }
  const deposits = new Map(); const CF = '/tmp/small-leaves-cache2.json'; const cache = fs.existsSync(CF) ? JSON.parse(fs.readFileSync(CF, 'utf8')) : {};
  let ncnt = 0; for (const s of sigs) { if (!(s in cache)) { await sleep(250); if (++ncnt % 25 === 0) fs.writeFileSync(CF, JSON.stringify(cache)); const tx = await rpc('getTransaction', [s, { encoding: 'json', maxSupportedTransactionVersion: 0 }]); cache[s] = null; if (!tx) { delete cache[s]; continue; } if (!tx.meta.err) for (const line of tx.meta.logMessages || []) { if (!line.startsWith('Program data: ')) continue; const raw = Buffer.from(line.slice(14).trim(), 'base64'); if (raw.length < 48 || !raw.subarray(0, 8).equals(depDisc)) continue; (cache[s] = cache[s] || []).push([Number(raw.subarray(8).readBigUInt64LE(32)), raw.subarray(8, 40).toString('hex')]); } } for (const e of (cache[s] || [])) deposits.set(e[0], Buffer.from(e[1], 'hex')); }
  fs.writeFileSync(CF, JSON.stringify(cache));
  const n = Math.max(...deposits.keys()) + 1; const leaves = []; for (let i = 0; i < n; i++) { if (!deposits.has(i)) throw new Error('missing leaf ' + i); leaves.push(deposits.get(i)); }
  console.log(JSON.stringify(leaves.map(l => Buffer.from(l).toString('hex'))));
} else if (cmd === 'withdraw') {
  const note = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const RECIP = new PublicKey(process.argv[4]); const relayer = kp(process.argv[5]); const FEE = BigInt(process.argv[6] || 500000);
  const depDisc = createHash('sha256').update('event:DepositEvent').digest().subarray(0, 8);
  let sigs = [], before; for (;;) { const page = await rpc('getSignaturesForAddress', [POOL.toBase58(), before ? { limit: 100, before } : { limit: 100 }]); if (!page.length) break; sigs.push(...page.map(s => s.signature)); before = page[page.length - 1].signature; if (page.length < 100) break; }
  const deposits = new Map(); const CF = '/tmp/small-leaves-cache2.json'; const cache = fs.existsSync(CF) ? JSON.parse(fs.readFileSync(CF, 'utf8')) : {};
  let ncnt = 0; for (const s of sigs) { if (!(s in cache)) { await sleep(250); if (++ncnt % 25 === 0) fs.writeFileSync(CF, JSON.stringify(cache)); const tx = await rpc('getTransaction', [s, { encoding: 'json', maxSupportedTransactionVersion: 0 }]); cache[s] = null; if (!tx) { delete cache[s]; continue; } if (!tx.meta.err) for (const line of tx.meta.logMessages || []) { if (!line.startsWith('Program data: ')) continue; const raw = Buffer.from(line.slice(14).trim(), 'base64'); if (raw.length < 48 || !raw.subarray(0, 8).equals(depDisc)) continue; (cache[s] = cache[s] || []).push([Number(raw.subarray(8).readBigUInt64LE(32)), raw.subarray(8, 40).toString('hex')]); } } for (const e of (cache[s] || [])) deposits.set(e[0], Buffer.from(e[1], 'hex')); }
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
  const wd = '/tmp/wc-' + Date.now(); fs.cpSync('/downloads/privacy-solana-work/repo/circuits/withdraw', wd, { recursive: true }); fs.writeFileSync(wd + '/Prover.toml', toml); if (process.env.TOML_OUT) fs.writeFileSync(process.env.TOML_OUT, toml);
  const T = process.env.HOME + '/tools'; execFileSync(T + '/nargo', ['execute'], { cwd: wd, stdio: 'pipe' });
  execFileSync(T + '/sunspot-bin', ['prove', 'target/withdraw.json', 'target/withdraw.gz', 'target/withdraw.ccs', 'target/withdraw.pk'], { cwd: wd, stdio: 'pipe' });
  const proof = fs.readFileSync(wd + '/target/withdraw.proof'), pw = fs.readFileSync(wd + '/target/withdraw.pw'); fs.rmSync(wd, { recursive: true });
  if (process.env.PROVE_OUT) { const pk0 = Buffer.concat([Buffer.from(new Uint32Array([proof.length]).buffer), proof, pw]); fs.writeFileSync(process.env.PROVE_OUT, JSON.stringify({ root: Buffer.from(root).toString('hex'), nullifier_hash: Buffer.from(nh).toString('hex'), recipient: RECIP.toBase58(), recipient_hash: Buffer.from(rh).toString('hex'), fee: Number(FEE), proof: pk0.toString('hex') })); console.log('bundle written (public inputs + proof only, no secrets)'); process.exit(0); }
  const [nullPda] = PublicKey.findProgramAddressSync([Buffer.from('nullifier'), nh], PROG);
  const packed = Buffer.concat([Buffer.from(new Uint32Array([proof.length]).buffer), proof, pw]); const feeBuf = Buffer.alloc(8); feeBuf.writeBigUInt64LE(FEE);
  const data = Buffer.concat([disc('withdraw'), root, nh, rh, feeBuf, Buffer.from(new Uint32Array([packed.length]).buffer), packed]);
  const ix = new TransactionInstruction({ programId: PROG, data, keys: [{ pubkey: POOL, isSigner: false, isWritable: true }, { pubkey: nullPda, isSigner: false, isWritable: true }, { pubkey: RECIP, isSigner: false, isWritable: true }, { pubkey: relayer.publicKey, isSigner: true, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }] });
  // DEFAULT is now 'uniform'; set WD_PROFILE=legacy for the old random-CU behavior.
  // WD_PROFILE=uniform: every relayer uses IDENTICAL compute limit, priority fee, legacy tx, no durable nonce (anti-fingerprint).
  // WD_PROFILE=hetero: per-relayer differing settings (what independent relayer software looks like) -- used only to measure the fingerprint.
  // default (unset): previous behaviour (random CU limit).
  const prof = process.env.WD_PROFILE || 'uniform'; const rIdx = Number(process.env.WD_RELAYER_IDX || 0);
  const HET = [{ cu: 260000, price: 1000, v0: false }, { cu: 380000, price: 0, v0: true }, { cu: 300000, price: 50000, v0: false }];
  const cfg = prof === 'uniform' ? { cu: 300000, price: 1000, v0: false } : prof === 'hetero' ? HET[rIdx % 3] : { cu: 250000 + Math.floor(Math.random() * 150000), price: 0, v0: false, nopri: true };
  const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: cfg.cu })]; if (!cfg.nopri) ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: cfg.price })); ixs.push(ix);
  let sig;
  if (process.env.NEG) { // NEGATIVE TESTS: simulate only, never sends. NEG=valid|random_proof|alt_recipient|alt_fee|alt_root|alt_nullifier|reuse(use a spent note)
    const mode = process.env.NEG; const rnd = (n) => randomBytes(n);
    let r_ = root, nh_ = nh, rh_ = rh, fee_ = Buffer.from(feeBuf), pk_ = Buffer.from(packed), recip_ = RECIP;
    if (mode === 'random_proof') pk_ = Buffer.concat([Buffer.from(new Uint32Array([proof.length]).buffer), rnd(proof.length), pw]);
    if (mode === 'alt_recipient') recip_ = Keypair.generate().publicKey;
    if (mode === 'alt_fee') fee_.writeBigUInt64LE(FEE + 1n);
    if (mode === 'alt_root') r_ = rnd(32);
    if (mode === 'alt_nullifier') nh_ = rnd(32);
    const [np_] = PublicKey.findProgramAddressSync([Buffer.from('nullifier'), nh_], PROG);
    const d_ = Buffer.concat([disc('withdraw'), r_, nh_, rh_, fee_, Buffer.from(new Uint32Array([pk_.length]).buffer), pk_]);
    const ix_ = new TransactionInstruction({ programId: PROG, data: d_, keys: [{ pubkey: POOL, isSigner: false, isWritable: true }, { pubkey: np_, isSigner: false, isWritable: true }, { pubkey: recip_, isSigner: false, isWritable: true }, { pubkey: relayer.publicKey, isSigner: true, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }] });
    const t_ = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }), ix_); t_.feePayer = relayer.publicKey; t_.recentBlockhash = (await conn.getLatestBlockhash()).blockhash; t_.sign(relayer);
    const sim = await conn.simulateTransaction(t_); console.log('NEG', mode, sim.value.err ? 'REJECTED ' + JSON.stringify(sim.value.err) : 'ACCEPTED', '|', (sim.value.logs || []).filter(l => !l.includes('invoke') ).slice(-3).join(' // ').slice(0, 300)); process.exit(0);
  }
  if (cfg.v0) { const { TransactionMessage, VersionedTransaction } = await import('@solana/web3.js'); const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash(); const m = new TransactionMessage({ payerKey: relayer.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(); const vt = new VersionedTransaction(m); vt.sign([relayer]); sig = await conn.sendTransaction(vt); await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed'); }
  else sig = await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [relayer], { commitment: 'confirmed' });
  console.log('withdraw leaf', LEAF, 'to', RECIP.toBase58(), 'relayer', relayer.publicKey.toBase58(), sig);
}
