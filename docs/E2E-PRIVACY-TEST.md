# Devnet end-to-end send test and what an observer can link

Devnet, own wallet (6FW9...), pool Hga59 (0.01 SOL notes, fee 0.001 SOL), through the public demo API. All numbers below are from on-chain data.

## Round 1 (before fixes)
- Send A (auto-created recipient, 1 note), Send B (given recipient, 1 note), Send C (given recipient, 2 notes): all withdrawals confirmed, recipients got 0.009, 0.009 and 0.018 SOL.
- Leak 1: all three relayers were first funded by the SAME wallet that made the deposits. An observer links relayer to depositor by funding history.
- Leak 2: Send C put two commitments in ONE deposit transaction, then withdrew twice to one recipient. That ties the two notes together.
- Leak 3 (not fixable by code here): one wallet made all test deposits, so the real number of independent depositors is small. The "K" shown in the UI counts notes, not people. Distinct depositors in the pool were NOT measured.

## Fixes
1. New relayers (RELB1-3) are funded through a pool withdrawal, not a transfer from a depositor wallet. The devnet faucet RPC is closed (HTTP 410), so a faucet airdrop was not possible.
2. One deposit transaction per note, in random order, with random gaps (Phantom signs all in one approval).

## Round 2 (after fixes), same checks
- Send A2 (1 note) and C2 (2 notes): all withdrawals confirmed, recipients got 0.009 and 0.018 SOL.
- Relayers used (Ae9ZNL..., F4mCt7...): first transaction is a pool withdraw, not a transfer from 6FW9. fundedByDepositorWallet = false.
- C2 deposits were two separate transactions, each with one commitment.
- Recipients have only the withdraw transaction in their history. Every withdraw pays exactly 9,000,000 lamports to the recipient, and the relayer nets +136,180 each, so amounts do not tell withdrawals apart.

## What still leaks (honest list)
- The funding withdrawals for RELB1-3 were submitted (fee paid) by the old relayers, which were funded by the depositor wallet. That is a second-hop link through the fee payer.
- Deposits are public and come from one wallet. Link strength depends on how many other depositors share the pool, which here is almost only me.
- Timing: the test queue uses 60 to 180 s delays. Withdrawals land 1.5 to 2.5 minutes after deposit, which is easy to match when few deposits happen. Real use needs hour-scale delays.
- C2: two withdrawals to one recipient by the same relayer within about one minute are visibly related.
- The demo server holds note secrets and proves for you. Its operator, Cloudflare and the RPC see your traffic and IP.
- The k gate was not exercised (POOL_K_MIN=0, pool K is above any small k). Not tested.
