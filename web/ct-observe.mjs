// Empirical traceability check: parse the devnet CT transactions and show what an observer sees.
import { createSolanaRpc } from '@solana/kit';
const rpc = createSolanaRpc('https://api.devnet.solana.com');
const TXS = {
  'confidential mint 500.00': '2BFdGLp7TWVsr3n4ep1S2uJP2axcx47gT73m1Ba7KL3DZwUeMwEwedFmh43gD1oCPKeeNmtgqM6AswoKMqhFKWUk',
  'confidential transfer 123.45': '5JLP7Ugjrgz8fEtcpmkuHToS3uJ578BGUd7jED1ea2pbUPcyydyGzzmqxVyRLUaFVM9WxC4dfqJGkiKrPpXuM2zL',
  'confidential burn 100.00': '5QjRVSufC3cobZstAzuEvDGDchdQKgfDLKNxeYbLfDX493TQN1YJ9nJNrd5LL4tUaDiBVofcgPHjXnEnntsnMteC',
  'apply pending burn': '4NsG8qJwoXMD1CMhAtBThMHrwUBBcmHbmXzhosCjoDc66kJHmCq1pSkrt7kFTErhV5M5ZW7n5RV6ZSASN8zgVXEh',
};
// the true amounts, known only to us
const TRUTH = { 'confidential mint 500.00': 50000n, 'confidential transfer 123.45': 12345n, 'confidential burn 100.00': 10000n };

for (const [label, sig] of Object.entries(TXS)) {
  const tx = await rpc.getTransaction(sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }).send();
  if (!tx) { console.log(label, ': not found'); continue; }
  const ixs = tx.transaction.message.instructions;
  const meta = tx.meta;
  // scan every byte of instruction data for the true amount (u64 LE)
  let leaked = false;
  const truth = TRUTH[label];
  if (truth) {
    const needle = Buffer.alloc(8); needle.writeBigUInt64LE(truth);
    for (const ix of ixs) {
      const data = ix.data ? Buffer.from(ix.data, 'base64' in ix ? 'base64' : 'utf8') : null;
      const raw = ix.data ? Buffer.from(ix.data, 'base64') : null;
      if (raw && raw.includes(needle)) leaked = true;
    }
  }
  const tokenBal = (meta?.preTokenBalances ?? []).concat(meta?.postTokenBalances ?? [])
    .map((b) => b?.uiTokenAmount?.uiAmountString ?? b?.uiTokenAmount?.uiAmount ?? 'n/a');
  console.log('==', label);
  console.log('  instructions:', ixs.length, '| programs:', [...new Set(ixs.map((i) => i.programId ?? i.program))].join(','));
  console.log('  true amount visible in instruction data:', leaked);
  console.log('  token balance amounts in meta:', tokenBal.length ? tokenBal.join(' | ') : 'NONE RECORDED');
  console.log('  blockTime:', new Date(Number(tx.blockTime) * 1000).toISOString());
  await new Promise((r) => setTimeout(r, 1500));
}
