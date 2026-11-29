// Confidential mint/burn prototype — Token-2022 ConfidentialTransferMint + ConfidentialMintBurn on devnet.
// THROWAWAY mint, sandbox keys only, nothing of value. Proof generation via @solana/zk-sdk (wasm);
// instruction plans via @solana-program/token-2022/confidential (official high-level helpers).
import { readFileSync } from 'node:fs';
import {
  address as addrFn,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createKeyPairSignerFromBytes,
  generateKeyPairSigner,
  pipe,
  createTransactionMessage,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  appendTransactionMessageInstructions,
  createTransactionPlanner,
  createTransactionPlanExecutor,
  signTransactionMessageWithSigners,
  sendAndConfirmTransactionFactory,
  getSignatureFromTransaction,
  getAddressDecoder,
  lamports,
} from '@solana/kit';
import {
  TOKEN_2022_PROGRAM_ADDRESS,
  extension,
  getMintSize,
  getPreInitializeInstructionsForMintExtensions,
  getPostInitializeInstructionsForMintExtensions,
  getInitializeMint2Instruction,
  fetchMint,
  fetchToken,
  findAssociatedTokenPda,
  getApplyConfidentialPendingBurnInstruction,
} from '@solana-program/token-2022';
import {
  getCreateConfidentialTransferAccountInstructionPlan,
  getApplyConfidentialPendingBalanceInstructionFromToken,
  getConfidentialMintInstructionPlan,
  getConfidentialTransferInstructionPlan,
  getConfidentialBurnInstructionPlan,
  fetchConfidentialTransferBalance,
  decryptConfidentialMintBurnSupply,
} from '@solana-program/token-2022/confidential';
import { getCreateAccountInstruction } from '@solana-program/system';
import { ElGamalKeypair, AeKey } from '@solana/zk-sdk';

const RPC_URL = 'https://api.devnet.solana.com';
const rpc = createSolanaRpc(RPC_URL);
const rpcSubscriptions = createSolanaRpcSubscriptions('wss://api.devnet.solana.com');
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });
const txLink = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const log = (...a) => console.log(...a);

// payer = existing sandbox test wallet (devnet SOL only)
const payerSecret = new Uint8Array(JSON.parse(readFileSync('/downloads/privacy-solana-work/devnet-wallet.json', 'utf8')));
const payer = await createKeyPairSignerFromBytes(payerSecret);
log('payer:', payer.address);
const bal = await rpc.getBalance(payer.address).send();
log('payer balance:', bal.value.toString(), 'lamports');

async function sendIxs(ixs, label) {
  await sleep(1500);
  const { value: bh } = await withRetry(() => rpc.getLatestBlockhash().send());
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const signed = await signTransactionMessageWithSigners(msg);
  const sig = getSignatureFromTransaction(signed);
  await sendAndConfirm(signed, { commitment: 'confirmed' });
  log(`  [tx] ${label}: ${txLink(sig)}`);
  return sig;
}

// Proper plan runner: the kit planner packs instructions respecting non-divisible
// boundaries (ConfigureAccount + its proof verify instruction MUST share a transaction).
const planner = createTransactionPlanner({
  createTransactionMessage: async () => {
    const { value: bh } = await rpc.getLatestBlockhash().send();
    return pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    );
  },
});
let currentLabel = '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(fn, tries = 6) {
  let wait = 2000;
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const m = JSON.stringify(e?.cause?.message ?? e?.message ?? '');
      if (/already been processed/.test(m)) return undefined; // tx landed; confirmation raced
      const s = JSON.stringify(e?.context?.statusCode ?? e?.cause?.context?.statusCode ?? e?.message ?? '');
      if (i >= tries - 1 || !/429|Too Many/.test(s)) throw e;
      log(`  [rpc] 429 rate limit, retry in ${wait}ms`);
      await sleep(wait);
      wait = Math.min(wait * 2, 30000);
    }
  }
}
const executor = createTransactionPlanExecutor({
  executeTransactionMessage: async (_ctx, msg) => {
    await sleep(1500); // stay under public devnet RPC burst limits
    const signed = await signTransactionMessageWithSigners(msg);
    const signature = getSignatureFromTransaction(signed);
    await withRetry(() => sendAndConfirm(signed, { commitment: 'confirmed' }));
    log(`  [tx] ${currentLabel}: ${txLink(signature)}`);
    return { signature };
  },
});
async function runPlan(plan, label) {
  currentLabel = label;
  const txPlan = await planner(plan);
  return executor(txPlan);
}

// sanity: ZK ElGamal proof program must be live on devnet
const ZK_PROG = 'ZkE1Gama1Proof11111111111111111111111111111';
const zkInfo = await rpc.getAccountInfo(addrFn(ZK_PROG), { encoding: 'base64' }).send();
if (!zkInfo.value?.executable) throw new Error('ZK ElGamal proof program NOT live on this cluster');
log('ZK ElGamal proof program: live');

// --- supply keys (throwaway) ---
const supplyElgamal = new ElGamalKeypair();
const supplyAes = new AeKey();
const supplyPubAddress = getAddressDecoder().decode(supplyElgamal.pubkey().toBytes());
log('supply elgamal pubkey:', supplyPubAddress);

// --- create mint with both extensions ---
const DECIMALS = 2;
const extensions = [
  extension('ConfidentialTransferMint', {
    authority: payer.address,
    autoApproveNewAccounts: true,
    auditorElgamalPubkey: null, // no auditor: nobody can decode amounts
  }),
  extension('ConfidentialMintBurn', {
    // size codec needs the full state shape; instruction builders read only supplyElgamalPubkey/decryptableSupply
    confidentialSupply: new Uint8Array(64),
    decryptableSupply: supplyAes.encrypt(0n).toBytes(),
    supplyElgamalPubkey: supplyPubAddress,
    pendingBurn: new Uint8Array(64),
  }),
];
const mint = await generateKeyPairSigner();
const space = BigInt(getMintSize(extensions));
const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
await sendIxs(
  [
    getCreateAccountInstruction({
      payer,
      newAccount: mint,
      lamports: lamports(rent),
      space,
      programAddress: TOKEN_2022_PROGRAM_ADDRESS,
    }),
    ...getPreInitializeInstructionsForMintExtensions(mint.address, extensions),
    getInitializeMint2Instruction({ mint: mint.address, decimals: DECIMALS, mintAuthority: payer.address, freezeAuthority: null }),
    ...getPostInitializeInstructionsForMintExtensions(mint.address, payer, extensions),
  ],
  'create mint (ConfidentialTransferMint + ConfidentialMintBurn)',
);
log('mint:', mint.address);

// --- two fresh users ---
const userA = await generateKeyPairSigner();
const userB = await generateKeyPairSigner();
const elgA = new ElGamalKeypair();
const aesA = new AeKey();
const elgB = new ElGamalKeypair();
const aesB = new AeKey();
const elgBAddress = getAddressDecoder().decode(elgB.pubkey().toBytes());
log('userA:', userA.address, ' userB:', userB.address);

await runPlan(
  await getCreateConfidentialTransferAccountInstructionPlan({
    payer, owner: userA, mint: mint.address, elgamalKeypair: elgA, aesKey: aesA, rpc,
  }),
  'create+configure confidential ATA (A)',
);
await runPlan(
  await getCreateConfidentialTransferAccountInstructionPlan({
    payer, owner: userB, mint: mint.address, elgamalKeypair: elgB, aesKey: aesB, rpc,
  }),
  'create+configure confidential ATA (B)',
);

const [tokAddrA] = await findAssociatedTokenPda({ owner: userA.address, mint: mint.address, tokenProgram: TOKEN_2022_PROGRAM_ADDRESS });
const [tokAddrB] = await findAssociatedTokenPda({ owner: userB.address, mint: mint.address, tokenProgram: TOKEN_2022_PROGRAM_ADDRESS });
log('ATA A:', tokAddrA, ' ATA B:', tokAddrB);

// --- confidential mint 500.00 to A ---
const MINT_AMOUNT = 50_000n; // 500.00 with 2 decimals
const mintAcct = await fetchMint(rpc, mint.address);
const tokA = await fetchToken(rpc, tokAddrA);
await runPlan(
  await getConfidentialMintInstructionPlan({
    token: tokAddrA,
    mint: mint.address,
    mintAccount: mintAcct.data,
    destinationTokenAccount: tokA.data,
    authority: payer,
    amount: MINT_AMOUNT,
    supplyElgamalKeypair: supplyElgamal,
    supplyAesKey: supplyAes,
    payer,
    rpc,
  }),
  'confidential mint 500.00 -> A (amount encrypted)',
);

// apply pending balance on A
const tokA2 = await fetchToken(rpc, tokAddrA);
await sendIxs(
  [getApplyConfidentialPendingBalanceInstructionFromToken({
    token: tokAddrA, tokenAccount: tokA2.data, authority: userA, elgamalSecretKey: elgA.secret(), aesKey: aesA,
  })],
  'apply pending balance (A)',
);

const balA = await fetchConfidentialTransferBalance({ token: tokAddrA, rpc, elgamalSecretKey: elgA.secret(), aesKey: aesA });
log('A available balance (decrypted):', balA.availableBalance.toString());

// --- confidential transfer 123.45 A -> B ---
const TRANSFER_AMOUNT = 12_345n;
const tokA3 = await fetchToken(rpc, tokAddrA);
const tokB0 = await fetchToken(rpc, tokAddrB);
const mintAcct2 = await fetchMint(rpc, mint.address);
await runPlan(
  await getConfidentialTransferInstructionPlan({
    sourceToken: tokAddrA,
    mint: mint.address,
    mintAccount: mintAcct2.data,
    destinationToken: tokAddrB,
    sourceTokenAccount: tokA3.data,
    destinationTokenAccount: tokB0.data,
    authority: userA,
    amount: TRANSFER_AMOUNT,
    sourceElgamalKeypair: elgA,
    aesKey: aesA,
    payer,
    rpc,
  }),
  'confidential transfer 123.45 A->B (amount encrypted)',
);
const tokB1 = await fetchToken(rpc, tokAddrB);
await sendIxs(
  [getApplyConfidentialPendingBalanceInstructionFromToken({
    token: tokAddrB, tokenAccount: tokB1.data, authority: userB, elgamalSecretKey: elgB.secret(), aesKey: aesB,
  })],
  'apply pending balance (B)',
);
const balB = await fetchConfidentialTransferBalance({ token: tokAddrB, rpc, elgamalSecretKey: elgB.secret(), aesKey: aesB });
log('B available balance (decrypted):', balB.availableBalance.toString());

// --- confidential burn 100.00 from B ---
const BURN_AMOUNT = 10_000n;
const tokB2 = await fetchToken(rpc, tokAddrB);
const mintAcct3 = await fetchMint(rpc, mint.address);
await runPlan(
  await getConfidentialBurnInstructionPlan({
    token: tokAddrB,
    mint: mint.address,
    mintAccount: mintAcct3.data,
    sourceTokenAccount: tokB2.data,
    authority: userB,
    amount: BURN_AMOUNT,
    sourceElgamalKeypair: elgB,
    aesKey: aesB,
    payer,
    rpc,
  }),
  'confidential burn 100.00 from B (amount encrypted)',
);
await sendIxs(
  [getApplyConfidentialPendingBurnInstruction({ mint: mint.address, authority: payer })],
  'apply pending burn',
);

// --- verify: decrypted balances + supply ---
const balA2 = await fetchConfidentialTransferBalance({ token: tokAddrA, rpc, elgamalSecretKey: elgA.secret(), aesKey: aesA });
const balB2 = await fetchConfidentialTransferBalance({ token: tokAddrB, rpc, elgamalSecretKey: elgB.secret(), aesKey: aesB });
const mintAcct4 = await fetchMint(rpc, mint.address);
const supply = decryptConfidentialMintBurnSupply({ mintAccount: mintAcct4.data, supplyElgamalKeypair: supplyElgamal, supplyAesKey: supplyAes });
log('');
log('=== FINAL (decrypted client-side) ===');
log('A available:', balA2.availableBalance.toString(), '(expect', (MINT_AMOUNT - TRANSFER_AMOUNT).toString() + ')');
log('B available:', balB2.availableBalance.toString(), '(expect', (TRANSFER_AMOUNT - BURN_AMOUNT).toString() + ')');
log('confidential supply:', supply?.toString?.() ?? supply, '(expect', (MINT_AMOUNT - BURN_AMOUNT).toString() + ')');
log('mint:', mint.address);
log('DONE');
