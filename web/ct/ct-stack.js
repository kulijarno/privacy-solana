// ct-stack.js — lapisan confidential-amount (Token-2022 ConfidentialMintBurn) untuk demo Kirim Privat.
// DEVNET ONLY. Mint percobaan tanpa nilai; kunci di web/keys/ct-*.json. Treasury = model demo:
// di produksi, mint authority harus program PDA tanpa trust (lihat README riset).
'use strict';
const fs = require('fs');
const path = require('path');

let K = null; // kit + token2022 + zk-sdk handles (lazy require agar server tetap jalan tanpa paket)
function libs() {
  if (K) return K;
  const kit = require('@solana/kit');
  const t22 = require('@solana-program/token-2022');
  const conf = require('@solana-program/token-2022/confidential');
  const sys = require('@solana-program/system');
  const zk = require('@solana/zk-sdk');
  K = { kit, t22, conf, sys, zk };
  return K;
}

const DECIMALS = 2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function hexToU8(h) { return new Uint8Array(Buffer.from(h, 'hex')); }
function u8ToHex(u) { return Buffer.from(u).toString('hex'); }

// State persisten: mint + supply keys + treasury keys
function loadState(keysDir) {
  const mintFile = path.join(keysDir, 'ct-mint.json');
  const treFile = path.join(keysDir, 'ct-treasury.json');
  const mint = fs.existsSync(mintFile) ? JSON.parse(fs.readFileSync(mintFile, 'utf8')) : null;
  const tre = fs.existsSync(treFile) ? JSON.parse(fs.readFileSync(treFile, 'utf8')) : null;
  return { mintFile, treFile, mint, tre };
}
function saveState(file, obj) { fs.writeFileSync(file, JSON.stringify(obj, null, 2), { mode: 0o600 }); }

async function makeCtx(rpcUrl, payerPath) {
  const { kit } = libs();
  const rpc = kit.createSolanaRpc(rpcUrl);
  const rpcSubscriptions = kit.createSolanaRpcSubscriptions(rpcUrl.replace('https://', 'wss://').replace('http://', 'ws://'));
  const payerSecret = new Uint8Array(JSON.parse(fs.readFileSync(payerPath, 'utf8')));
  const payer = await kit.createKeyPairSignerFromBytes(payerSecret);
  const sendAndConfirm = kit.sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });
  let currentLabel = '';
  async function withRetry(fn, tries = 6) {
    let wait = 2000;
    for (let i = 0; ; i++) {
      try { return await fn(); }
      catch (e) {
        const m = JSON.stringify((e && e.cause && e.cause.message) || (e && e.message) || '');
        if (/already been processed/.test(m)) return undefined;
        const s = JSON.stringify((e && e.context && e.context.statusCode) || (e && e.cause && e.cause.context && e.cause.context.statusCode) || (e && e.message) || '');
        if (i >= tries - 1 || !/429|Too Many/.test(s)) throw e;
        await sleep(wait); wait = Math.min(wait * 2, 30000);
      }
    }
  }
  const planner = kit.createTransactionPlanner({
    createTransactionMessage: async () => {
      const { value: bh } = await withRetry(() => rpc.getLatestBlockhash().send());
      return kit.pipe(
        kit.createTransactionMessage({ version: 0 }),
        (m) => kit.setTransactionMessageFeePayerSigner(payer, m),
        (m) => kit.setTransactionMessageLifetimeUsingBlockhash(bh, m),
      );
    },
  });
  const sigs = [];
  const executor = kit.createTransactionPlanExecutor({
    executeTransactionMessage: async (_ctx, msg) => {
      await sleep(1500); // pacing RPC publik
      const signed = await kit.signTransactionMessageWithSigners(msg);
      const signature = kit.getSignatureFromTransaction(signed);
      await withRetry(() => sendAndConfirm(signed, { commitment: 'confirmed' }));
      sigs.push({ label: currentLabel, signature });
      return { signature };
    },
  });
  async function runPlan(plan, label) { currentLabel = label; const tp = await planner(plan); return executor(tp); }
  return { rpc, payer, runPlan, sigs, withRetry };
}

// Setup sekali: mint percobaan + akun confidential treasury + isi saldo treasury.
async function setupTreasury({ rpcUrl, payerPath, keysDir, fundAmountRaw }) {
  const { kit, t22, conf, sys, zk } = libs();
  const ctx = await makeCtx(rpcUrl, payerPath);
  const st = loadState(keysDir);
  if (st.mint && st.tre) return { already: true, mint: st.mint.mint, treasury: ctx.payer.address };
  // supply keys
  const supplyElgamal = new zk.ElGamalKeypair();
  const supplyAes = new zk.AeKey();
  const supplyPubAddress = kit.getAddressDecoder().decode(supplyElgamal.pubkey().toBytes());
  const extensions = [
    t22.extension('ConfidentialTransferMint', { authority: ctx.payer.address, autoApproveNewAccounts: true, auditorElgamalPubkey: null }),
    t22.extension('ConfidentialMintBurn', {
      confidentialSupply: new Uint8Array(64),
      decryptableSupply: supplyAes.encrypt(0n).toBytes(),
      supplyElgamalPubkey: supplyPubAddress,
      pendingBurn: new Uint8Array(64),
    }),
  ];
  const mint = await kit.generateKeyPairSigner();
  const space = BigInt(t22.getMintSize(extensions));
  const rent = await ctx.rpc.getMinimumBalanceForRentExemption(space).send();
  {
    const { value: bh } = await ctx.rpc.getLatestBlockhash().send();
    const msg = kit.pipe(
      kit.createTransactionMessage({ version: 0 }),
      (m) => kit.setTransactionMessageFeePayerSigner(ctx.payer, m),
      (m) => kit.setTransactionMessageLifetimeUsingBlockhash(bh, m),
      (m) => kit.appendTransactionMessageInstructions([
        sys.getCreateAccountInstruction({ payer: ctx.payer, newAccount: mint, lamports: kit.lamports(rent), space, programAddress: t22.TOKEN_2022_PROGRAM_ADDRESS }),
        ...t22.getPreInitializeInstructionsForMintExtensions(mint.address, extensions),
        t22.getInitializeMint2Instruction({ mint: mint.address, decimals: DECIMALS, mintAuthority: ctx.payer.address, freezeAuthority: null }),
        ...t22.getPostInitializeInstructionsForMintExtensions(mint.address, ctx.payer, extensions),
      ], m),
    );
    const signed = await kit.signTransactionMessageWithSigners(msg);
    const sendAndConfirm = kit.sendAndConfirmTransactionFactory({ rpc: ctx.rpc, rpcSubscriptions: kit.createSolanaRpcSubscriptions(rpcUrl.replace('https://', 'wss://')) });
    await sendAndConfirm(signed, { commitment: 'confirmed' });
  }
  // treasury confidential account (owner = payer)
  const treElg = new zk.ElGamalKeypair();
  const treAes = new zk.AeKey();
  await ctx.runPlan(
    await conf.getCreateConfidentialTransferAccountInstructionPlan({
      payer: ctx.payer, owner: ctx.payer, mint: mint.address, elgamalKeypair: treElg, aesKey: treAes, rpc: ctx.rpc,
    }),
    'setup: configure treasury',
  );
  const [treAta] = await t22.findAssociatedTokenPda({ owner: ctx.payer.address, mint: mint.address, tokenProgram: t22.TOKEN_2022_PROGRAM_ADDRESS });
  // isi treasury via confidential mint
  const mintAcct = await t22.fetchMint(ctx.rpc, mint.address);
  const treTok = await t22.fetchToken(ctx.rpc, treAta);
  await ctx.runPlan(
    await conf.getConfidentialMintInstructionPlan({
      token: treAta, mint: mint.address, mintAccount: mintAcct.data, destinationTokenAccount: treTok.data,
      authority: ctx.payer, amount: BigInt(fundAmountRaw), supplyElgamalKeypair: supplyElgamal, supplyAesKey: supplyAes,
      payer: ctx.payer, rpc: ctx.rpc,
    }),
    'setup: fund treasury (confidential mint)',
  );
  const treTok2 = await t22.fetchToken(ctx.rpc, treAta);
  await ctx.runPlan(
    { kind: 'single', instruction: conf.getApplyConfidentialPendingBalanceInstructionFromToken({
      token: treAta, tokenAccount: treTok2.data, authority: ctx.payer, elgamalSecretKey: treElg.secret(), aesKey: treAes }) },
    'setup: apply pending (treasury)',
  );
  saveState(st.mintFile, { mint: mint.address, supplyElgamal: u8ToHex(supplyElgamal.secret().toBytes()), supplyAes: u8ToHex(treAesToBytes(supplyAes)), decimals: DECIMALS });
  saveState(st.treFile, { ata: treAta, elgamal: u8ToHex(treElg.secret().toBytes()), aes: u8ToHex(treAesToBytes(treAes)) });
  return { already: false, mint: mint.address, treasury: ctx.payer.address, treasuryAta: treAta, sigs: ctx.sigs };
}

function treAesToBytes(aesKey) {
  // AeKey serialisasi: toBytes tidak terekspos di semua versi; coba toBytes lalu fallback ke encrypt-known probe
  if (typeof aesKey.toBytes === 'function') return aesKey.toBytes();
  throw new Error('AeKey.toBytes tidak tersedia di zk-sdk ini');
}

async function loadKeys(rpcUrl, payerPath, keysDir) {
  const { zk } = libs();
  const st = loadState(keysDir);
  if (!st.mint || !st.tre) return null;
  const supplyElgamal = zk.ElGamalKeypair.fromSecretKey(zk.ElGamalSecretKey.fromBytes(hexToU8(st.mint.supplyElgamal)));
  const supplyAes = zk.AeKey.fromBytes(hexToU8(st.mint.supplyAes));
  const treElg = zk.ElGamalKeypair.fromSecretKey(zk.ElGamalSecretKey.fromBytes(hexToU8(st.tre.elgamal)));
  const treAes = zk.AeKey.fromBytes(hexToU8(st.tre.aes));
  return { st, supplyElgamal, supplyAes, treElg, treAes };
}

async function status({ rpcUrl, payerPath, keysDir }) {
  const loaded = await loadKeys(rpcUrl, payerPath, keysDir).catch(() => null);
  if (!loaded) return { ready: false };
  return { ready: true, mint: loaded.st.mint.mint, decimals: loaded.st.mint.decimals, treasuryAta: loaded.st.tre.ata };
}

// Kirim amount (unit mentah, 2 desimal) dari treasury ke recipient ATA.
// Recipient HARUS sudah configure confidential account (sekali, oleh wallet-nya sendiri).
async function send({ rpcUrl, payerPath, keysDir, toOwner, amountRaw }) {
  const { kit, t22, conf } = libs();
  const loaded = await loadKeys(rpcUrl, payerPath, keysDir);
  if (!loaded) throw new Error('CT belum di-setup (jalankan setupTreasury dulu)');
  const ctx = await makeCtx(rpcUrl, payerPath);
  const mintAddr = loaded.st.mint.mint;
  const [destAta] = await t22.findAssociatedTokenPda({ owner: kit.address(toOwner), mint: kit.address(mintAddr), tokenProgram: t22.TOKEN_2022_PROGRAM_ADDRESS });
  const info = await ctx.rpc.getAccountInfo(destAta, { encoding: 'base64' }).send();
  if (!info.value) throw new Error('recipient belum punya ATA untuk mint ini — configure dulu (sekali, oleh penerima)');
  const treAta = loaded.st.tre.ata;
  const mintAcct = await t22.fetchMint(ctx.rpc, mintAddr);
  const srcTok = await t22.fetchToken(ctx.rpc, treAta);
  const dstTok = await t22.fetchToken(ctx.rpc, destAta);
  ctx.sigs.length = 0;
  await ctx.runPlan(
    await conf.getConfidentialTransferInstructionPlan({
      sourceToken: treAta, mint: mintAddr, mintAccount: mintAcct.data,
      destinationToken: destAta, sourceTokenAccount: srcTok.data, destinationTokenAccount: dstTok.data,
      authority: ctx.payer, amount: BigInt(amountRaw), sourceElgamalKeypair: loaded.treElg, aesKey: loaded.treAes,
      payer: ctx.payer, rpc: ctx.rpc,
    }),
    'ct-send ' + amountRaw,
  );
  return { sigs: ctx.sigs.slice(), destAta, mint: mintAddr };
}

// Setup akun confidential untuk wallet milik kita (tes multi-penerima; di produksi
// dilakukan wallet penerima sendiri, satu kali).
async function configureAccount({ rpcUrl, payerPath, keysDir, ownerSecret }) {
  const { kit, conf, zk } = libs();
  const loaded = await loadKeys(rpcUrl, payerPath, keysDir);
  if (!loaded) throw new Error('CT belum di-setup');
  const ctx = await makeCtx(rpcUrl, payerPath);
  let owner = await kit.createKeyPairSignerFromBytes(new Uint8Array(ownerSecret));
  if (owner.address === ctx.payer.address) owner = ctx.payer; // self-paid: same signer instance
  const elg = new zk.ElGamalKeypair();
  const aes = new zk.AeKey();
  await ctx.runPlan(
    await conf.getCreateConfidentialTransferAccountInstructionPlan({
      payer: ctx.payer, owner, mint: loaded.st.mint.mint, elgamalKeypair: elg, aesKey: aes, rpc: ctx.rpc,
    }),
    'configure recipient ' + owner.address.slice(0, 8),
  );
  const { t22 } = libs();
  const [ata] = await t22.findAssociatedTokenPda({ owner: owner.address, mint: kit.address(loaded.st.mint.mint), tokenProgram: t22.TOKEN_2022_PROGRAM_ADDRESS });
  return { owner: owner.address, ata, elgamalSecret: u8ToHex(elg.secret().toBytes()), aes: u8ToHex(treAesToBytes(aes)), sigs: ctx.sigs.slice() };
}

// Baca saldo confidential recipient (butuh kunci ElGamal + AE recipient).
async function balanceOf({ rpcUrl, ownerAddress, elgamalSecretHex, aesHex }) {
  const { kit, t22, conf, zk } = libs();
  const st = null;
  const rpc = kit.createSolanaRpc(rpcUrl);
  // mint dari arg
  const mintAddr = arguments[0].mint;
  const [ata] = await t22.findAssociatedTokenPda({ owner: kit.address(ownerAddress), mint: kit.address(mintAddr), tokenProgram: t22.TOKEN_2022_PROGRAM_ADDRESS });
  const elgSecret = zk.ElGamalSecretKey.fromBytes(hexToU8(elgamalSecretHex));
  const aes = zk.AeKey.fromBytes(hexToU8(aesHex));
  return conf.fetchConfidentialTransferBalance({ token: ata, rpc, elgamalSecretKey: elgSecret, aesKey: aes });
}

async function burnMint({ rpcUrl, payerPath, keysDir, toOwner, amountRaw }) {
  const { kit, t22, conf } = libs();
  const L = await loadKeys(rpcUrl, payerPath, keysDir);
  const ctx = await makeCtx(rpcUrl, payerPath);
  const mintAddr = L.st.mint.mint; const treAta = L.st.tre.ata;
  const [destAta] = await t22.findAssociatedTokenPda({ owner: kit.address(toOwner), mint: kit.address(mintAddr), tokenProgram: t22.TOKEN_2022_PROGRAM_ADDRESS });
  ctx.sigs.length = 0;
  // 1) encrypted burn from treasury (sender side)
  let mintAcct = await t22.fetchMint(ctx.rpc, mintAddr); let src = await t22.fetchToken(ctx.rpc, treAta);
  await ctx.runPlan(await conf.getConfidentialBurnInstructionPlan({ token: treAta, mint: mintAddr, mintAccount: mintAcct.data, sourceTokenAccount: src.data, authority: ctx.payer, amount: BigInt(amountRaw), sourceElgamalKeypair: L.treElg, aesKey: L.treAes, payer: ctx.payer, rpc: ctx.rpc }), 'burn ' + amountRaw);
  await ctx.runPlan({ kind: 'single', instruction: t22.getApplyConfidentialPendingBurnInstruction({ mint: mintAddr, authority: ctx.payer }) }, 'apply pending burn');
  // 2) encrypted mint to fresh stealth recipient (ZK supply proof inside plan)
  mintAcct = await t22.fetchMint(ctx.rpc, mintAddr); const dst = await t22.fetchToken(ctx.rpc, destAta);
  await ctx.runPlan(await conf.getConfidentialMintInstructionPlan({ token: destAta, mint: mintAddr, mintAccount: mintAcct.data, destinationTokenAccount: dst.data, authority: ctx.payer, amount: BigInt(amountRaw), supplyElgamalKeypair: L.supplyElgamal, supplyAesKey: L.supplyAes, payer: ctx.payer, rpc: ctx.rpc }), 'mint ' + amountRaw);
  return { sigs: ctx.sigs.slice(), destAta };
}
module.exports = { burnMint, libs, setupTreasury, status, send, configureAccount, balanceOf, loadState, DECIMALS };
