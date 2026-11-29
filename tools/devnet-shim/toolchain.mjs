// Shim for solana / solana-keygen / spc against real devnet — sandbox test of privacy-solana web UI.
import { Connection, PublicKey, Keypair, Transaction, SystemProgram, TransactionInstruction, ComputeBudgetProgram, sendAndConfirmTransaction } from '@solana/web3.js';
import { execFileSync } from 'child_process';
import { buildPoseidon } from 'circomlibjs';
import { createHash, randomBytes, webcrypto } from 'crypto';
import fs from 'fs';
import path from 'path';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (buf) => { let n = BigInt('0x' + Buffer.from(buf).toString('hex')); let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (const b of buf) { if (b === 0) s = '1' + s; else break; } return s; };
const args = process.argv.slice(2);
const tool = process.env.SHIM_TOOL;
const poseidon = await buildPoseidon();
const F = poseidon.F;
const le2fr = (b) => { let n = 0n; for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]); return n % F.p; };
const fr2le = (f) => { let n = BigInt(F.toString(f)); const o = Buffer.alloc(32); for (let i = 0; i < 32; i++) { o[i] = Number(n & 255n); n >>= 8n; } return o; };
const H2 = (a, b) => fr2le(poseidon([le2fr(a), le2fr(b)]));
const PROG = new PublicKey(process.env.SPC_PROGRAM_ID || 'J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv');
const [poolPda] = PublicKey.findProgramAddressSync([Buffer.from('pool')], PROG);
const ixDisc = (n) => createHash('sha256').update(`global:${n}`).digest().slice(0, 8);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const rpcUrl = opt('--url') || opt('--rpc') || process.env.RPC_URL || 'https://api.devnet.solana.com';
const conn = new Connection(rpcUrl, 'confirmed');
const CMDS = ['new-note', 'notes', 'sync', 'deposit', 'withdraw', 'note-commit', 'relay', 'leaves'];

async function newKeypair(file) {
  const kp = await webcrypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const pkcs8 = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', kp.privateKey));
  const pub = new Uint8Array(await webcrypto.subtle.exportKey('raw', kp.publicKey));
  fs.writeFileSync(file, JSON.stringify(Array.from(new Uint8Array([...pkcs8.slice(-32), ...pub]))), { mode: 0o600 });
  return b58(pub);
}

if (tool === 'solana-keygen') {
  if (args[0] === 'new') { console.log(await newKeypair(opt('-o'))); }
  else if (args[0] === 'pubkey') { console.log(b58(JSON.parse(fs.readFileSync(args[1])).slice(32))); }
  process.exit(0);
}

if (tool === 'solana') {
  const cmd = CMDS.includes(args[0]) ? null : args.find((a, i) => i > 0 && !a.startsWith('-') && args[i - 1] !== '--url');
  if (cmd === 'cluster-version') { await conn.getVersion(); console.log('shim-ok'); process.exit(0); }
  if (cmd === 'balance') { const b = await conn.getBalance(new PublicKey(args[args.indexOf('balance') + 1])); console.log((b / 1e9) + ' SOL'); process.exit(0); }
  if (cmd === 'airdrop') { console.error('airdrop: RPC faucet closed on devnet (410) - fund via faucet.solana.com'); process.exit(1); }
  if (cmd === 'getLatestBlockhash') { console.log('Blockhash: ' + (await conn.getLatestBlockhash()).blockhash); process.exit(0); }
  if (cmd === 'transfer') {
    const from = opt('--from'); const to = args[args.indexOf('transfer') + 1]; const amt = parseFloat(args[args.indexOf('transfer') + 2]);
    const kp = Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(from))));
    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: new PublicKey(to), lamports: Math.round(amt * 1e9) }));
    console.log('Signature: ' + await sendAndConfirmTransaction(conn, tx, [kp])); process.exit(0);
  }
  console.error('solana shim: unsupported ' + cmd); process.exit(1);
}

// ---- spc ----
const walletPath = opt('--wallet'), keystorePath = opt('--keystore');
const cmd = args.find(a => CMDS.includes(a));
const loadKs = () => fs.existsSync(keystorePath) ? JSON.parse(fs.readFileSync(keystorePath)) : [];
const saveKs = (n) => { fs.mkdirSync(path.dirname(keystorePath), { recursive: true }); fs.writeFileSync(keystorePath, JSON.stringify(n, null, 1), { mode: 0o600 }); };

async function fetchLeaves() {
  const depDisc = createHash('sha256').update('event:DepositEvent').digest().slice(0, 8);
  const sigs = await conn.getSignaturesForAddress(PROG, { limit: 100 }, 'confirmed');
  const leaves = [];
  for (const s of sigs.reverse()) {
    await new Promise(r => setTimeout(r, 450));
    const tx = await conn.getTransaction(s.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
    for (const l of (tx?.meta?.logMessages || [])) {
      if (l.startsWith('Program data: ')) { const raw = Buffer.from(l.slice(14), 'base64'); if (raw.slice(0, 8).equals(depDisc)) leaves.push({ leafIndex: Number(raw.readBigUInt64LE(40)), commitment: raw.slice(8, 40).toString('hex') }); }
    }
  }
  return leaves;
}

if (cmd === 'new-note') {
  const ks = loadKs(); const cnt = Math.max(1, Math.min(20, parseInt(opt('--count') || '1')));
  for (let i = 0; i < cnt; i++) {
    const secret = Buffer.concat([randomBytes(31), Buffer.alloc(1)]), nullifier = Buffer.concat([randomBytes(31), Buffer.alloc(1)]);
    const commitment = H2(secret, nullifier);
    ks.push({ secret_hex: secret.toString('hex'), nullifier_hex: nullifier.toString('hex'), leaf_index: null, commitment_hex: commitment.toString('hex'), deposit_sig: null });
    console.log(`note #${ks.length - 1} dibuat\n  commitment: 0x${commitment.toString('hex')}`);
  }
  saveKs(ks);
  process.exit(0);
}
if (cmd === 'sync') { console.log('sync: leaf lookup is done at withdraw time (small pool)'); process.exit(0); }
if (cmd === 'deposit') {
  const idx = parseInt(opt('--note'));
  const ks = loadKs(); const n = ks[idx];
  if (!n) { console.error('note tidak ada'); process.exit(1); }
  const kp = Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(walletPath))));
  const data = Buffer.concat([ixDisc('deposit'), Buffer.from(n.commitment_hex, 'hex')]);
  const ix = new TransactionInstruction({ programId: PROG, keys: [
    { pubkey: poolPda, isSigner: false, isWritable: true },
    { pubkey: kp.publicKey, isSigner: true, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }], data });
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }), ix), [kp]);
  ks[idx].deposit_sig = sig; saveKs(ks);
  console.log(`deposit note #${idx} -> 1 SOL\n✓ deposit: ${sig}`);
  process.exit(0);
}
if (cmd === 'leaves') {
  try { const out = execFileSync('node', ['/downloads/privacy-solana-work/small-pool.mjs', 'leaves'], { encoding: 'utf8', cwd: '/downloads/privacy-solana-work', env: { ...process.env, NODE_PATH: '/downloads/privacy-solana-work/node_modules' } }); console.log(out.trim().split('\n').pop()); process.exit(0); }
  catch (e) { console.error(String(e.stderr || e.message).slice(-300)); process.exit(1); }
}
if (cmd === 'relay') {
  try {
    const out = execFileSync('node', ['/downloads/privacy-solana-work/small-pool.mjs', 'relay', opt('--bundle'), walletPath], { encoding: 'utf8', cwd: '/downloads/privacy-solana-work', env: { ...process.env, NODE_PATH: '/downloads/privacy-solana-work/node_modules' } });
    const last = out.trim().split('\n').pop().trim().split(/\s+/).pop();
    console.log('✓ withdraw: ' + last); process.exit(0);
  } catch (e) { console.error(String(e.stderr || e.message).slice(-600)); process.exit(1); }
}
if (cmd === 'withdraw') {
  const idx = parseInt(opt('--note')); const recip = opt('--recipient'); const ks = loadKs(); const n = ks[idx];
  if (!n) { console.error('note tidak ada'); process.exit(1); }
  const tmp = '/tmp/note-' + n.commitment_hex.slice(0, 12) + '.json';
  fs.writeFileSync(tmp, JSON.stringify({ secret_hex: n.secret_hex, nullifier_hex: n.nullifier_hex, commitment_hex: n.commitment_hex }), { mode: 0o600 });
  try {
    const out = execFileSync('node', ['/downloads/privacy-solana-work/small-pool.mjs', 'withdraw', tmp, recip, walletPath, (opt('--fee') || process.env.POOL_FEE_LAMPORTS || '1000000')], { encoding: 'utf8', cwd: '/downloads/privacy-solana-work', env: { ...process.env, NODE_PATH: '/downloads/privacy-solana-work/node_modules' }, maxBuffer: 1 << 24 });
    const last = out.trim().split('\n').pop().trim().split(/\s+/).pop();
    console.log('✓ withdraw: ' + last); process.exit(0);
  } catch (e) { console.error(String(e.stderr || e.message).slice(-600)); process.exit(1); } finally { try { fs.unlinkSync(tmp); } catch {} }
}
console.error('spc shim: unsupported ' + cmd); process.exit(1);
