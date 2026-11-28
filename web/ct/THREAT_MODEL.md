# Private send: threat model, measured results and honest limits (DEVNET ONLY)

Scope: the 0.01 SOL test pool (own upgradeable devnet deployment `Hga59ez3HtUJ3U8ndqHUgXBRq1u4Ah4TKfPXJ4fg17vS`, built from the same circuit as the 1 SOL pool), relayers, stealth recipients, and the Token-2022 confidential-transfer (CT) prototype. Throwaway wallets, devnet funds. Nothing here is audited. **No claim of absolute untraceability.**

## One unified send flow (layers)
1. Sender deposits a fixed denomination (0.01 SOL) into the pool (commitment is public, link to sender is public).
2. Wait a random delay (uniform window; the test used U(30,70) deposit-steps, a SIMULATED time scale of seconds; real use needs hours).
3. A relayer (random of N) submits the withdraw with a Groth16 proof. The tx fields are identical for every relayer by default: 300000 CU, priority 1000 microlamports, legacy tx, no durable nonce.
4. Funds go to a one-time stealth recipient wallet.
5. Token path (prototype): confidential burn -> mint to a stealth recipient, using the same relayers/uniform fields/delay. CT alone hides amounts only and was measured 100% linkable (single treasury fee payer/ATA link recipients). The CT layer was NOT included in the v6 batch below, so the combined token path has no measured number yet.

## Measured (v6 batch, on-chain, n=37 links, 80 deposits, 3 relayers)
Live (unspent) set at each withdraw: mean 58.4, min 44. Chance = 1.7% (1/live set).

| Attack (public data only) | top-1 success | 95% CI (Wilson) |
|---|---|---|
| random | 2.7% (1/37) | 0.5-13.8% |
| FIFO | 0% | 0-9.4% |
| LIFO | 0% | 0-9.4% |
| nearest to expected delay | 0% | 0-9.4% |
| policy-aware (knows delay window, mean window set 40.4) | 0% | 0-9.4% |
| amount matching | no information (all recipients got exactly 9,000,000 lamports) | n/a |
| relayer identification from tx fields | 40.5% = majority baseline 40.5% (1 field signature); with heterogeneous fields it was 100% | n/a |
| plain direct SOL transfer baseline | 100% (30/30) | 88.6-100% |

"90% untraceable" is defined here as: best analyst top-1 <= 10%. The batch is consistent with it, but n=37 cannot prove much below ~9.4% (upper CI bound at 0 hits). K=24 alone has a floor of 1/24 = 4.2% for an uninformed attacker, so 10% is reachable with K>=24, but not when the live set is small (the last withdraws of a drained pool have set 1) or when delays are short on sparse traffic (labeled simulation: 30-84% top-1).

## Verifier negative tests (simulation of real withdraw txs, nothing spent)
Valid proof: accepted. Rejected: random proof (ProofVerificationFailed, Groth16 pairing), recipient swapped (RecipientMismatch), fee changed (FeeTooHigh), unknown root (StaleRoot), altered nullifier hash (PiMismatch, public witness binding), reused nullifier (nullifier PDA already exists, system program error 0x0). The stub verifier feature is off in the deployed build (random proofs are rejected).

## Binding and logs
root, nullifier_hash, recipient_hash = keccak256(recipient) and fee are bound to the proof public witness, so a relayer cannot swap the recipient or fee. The relayer pubkey is not bound (it only submits and earns the fee). Program logs emit only: Deposit {commitment, leaf_index}; Withdraw {nullifier_hash, fee}. No secret, recipient or amount-by-user appears (the amount is the fixed denomination).

## What an attacker or a human investigator can still see
- Deposits and withdraws are public events; the sender wallet of each deposit and the recipient of each withdraw are public.
- Anonymity set = live unspent notes only; thin pools and the last withdrawals leak.
- Timing: short delays on sparse traffic are attackable. Hour-boundary crossing does not fix entropy.
- Relayer fee payers are public (3 addresses here). Uniform fields remove field fingerprints, not the address.
- Funding clusters: if one wallet funds many depositors or recipients, they cluster (true of the v6 test, test-only artifact).
- Recipient behavior afterwards (spending to a known address or an exchange) re-links.
- RPC provider sees the IP of whoever submits. Use your own relayer or a trusted one.
- Fixed denomination only; combining notes or splitting amounts is a leak.
- Devnet traffic is the author's own: a real anonymity set needs many independent users.
- The 1 SOL pool (`J1yB5VQ...`) is immutable and is not covered by the tuning above. 
- Token-2022 ZK ElGamal proof program status on mainnet is UNVERIFIED by this work. Do not assume the CT layer is usable on mainnet.

## Selective disclosure / viewing key (design, NOT implemented or tested)
Today's disclosure: reveal one note (secret, nullifier) to an auditor: they recompute the commitment and nullifier_hash and see the deposit, the spend and the fee. This also lets them spend if unspent, so do it only after the spend.
Proposed: derive per-note values from two keys: `nullifier_i = HKDF(view_key, i)` and `secret_i = HKDF(spend_key, i)`. Giving an auditor the view_key lets them recompute nullifier_hash for each leaf index and match WithdrawEvents (see which notes were spent and when) without spend power, because the withdraw proof needs the secret. Limits: they cannot recompute commitments without the secret, so they must be given the leaf indexes, and the recipient is only disclosed if the owner reveals the stealth address. A circuit change is not needed for this, but the derivation must be added to the client and reviewed before any use.

## Reproduce
`FUNDER=<devnet keyfile> RELAYER=<devnet keyfile> ./e2e.sh` (needs nargo and sunspot in ~/tools, the circuit under repo/circuits/withdraw). `node v6-run.js` and `node analyst3.js` rerun the batch and the analysis.
