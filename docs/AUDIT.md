# Self-audit against the goal "private, encrypted, usable" (devnet)

This is a self-review, not a third-party audit. Each row says what was checked and how.

| Area | Result | Evidence |
|---|---|---|
| On-chain checks | Program checks fee cap, stale root, recipient hash and public-input binding | programs/shielded-pool/src/lib.rs (FeeTooHigh, StaleRoot, RecipientMismatch, PiMismatch) |
| Deployed vk | vk in the deployed programs equals ours | byte compare at offset 387072 in the J1yB binary and Hga59 |
| Real withdraw | Works on devnet | e2e tests in docs/E2E-PRIVACY-TEST.md, all withdrawals confirmed |
| k gate | Holds withdraws below k_min and releases after restart | tested: job went awaiting-k at k=115 with kMin=100000, then done |
| Tree capacity | Tree is full at 65,536 deposits with no re-init | lib.rs |
| Encryption at rest | NOT met: CLI keystore is plaintext JSON mode 0600 | client/src/note.rs |
| Server holds secrets | NOT met in demo: server creates notes and proves | see docs/CLIENT-PROVING.md |
| Trusted setup | Single-party | docs/PROOF-SYSTEM-OPTIONS.md |
| Anonymity set | Small: one wallet made almost all test deposits; distinct depositors not measured | docs/E2E-PRIVACY-TEST.md |
| Relayer funding | Depositor link removed; fee-payer chain still visible | docs/E2E-PRIVACY-TEST.md |
| Public routes | Dangerous routes blocked in real mode (10 of 10 returned 403) | tested through the tunnel |
| Third-party pool A2Tb... | Different vk, not ours | reported earlier |
| Viewing keys | None | docs/VIEWING-KEYS.md |

## Verdict
Works on devnet as a test pool. Not "private, encrypted" yet: no encryption at rest, the demo server sees note secrets, setup is single-party, and the anonymity set is tiny. Nothing here is untraceable.

## Backtests of known bug classes (devnet, simulation only)

Script: tools/giling-native/backtest.mjs. Raw result: docs/backtest-result.json.
Method: build one valid deposit proof, then mutate it and run `simulateTransaction` against the live devnet program. Nothing is sent, no funds move. Result: 11/11 behaved as expected (control accepted, every mutation rejected).

| Class | Mutation | Program answer |
|---|---|---|
| control | valid deposit proof | accepted |
| Groth16 public-input binding | public_in +1 | ProofVerificationFailed |
| Groth16 public-input binding | public_out = 1 | ProofVerificationFailed |
| Groth16 public-input binding | output commitment swapped | ProofVerificationFailed |
| Groth16 public-input binding | nullifier swapped | ProofVerificationFailed |
| Relayer tampering | recipient hash altered | RecipientMismatch |
| Relayer tampering | different recipient account, same proof | RecipientMismatch |
| Stale root | random unknown root | StaleRoot |
| Stale root | root from 12 leaves ago (accept window is 4 roots) | StaleRoot |
| Double spend | nullifiers of an already confirmed tx | rejected: nullifier account already in use |
| Double spend | same nullifier twice in one tx | rejected: nullifier account already in use |

Relayer fee tampering: the fee (3,000,000 lamports) is a program constant bound into the proof as a public input. Changing public_in/public_out, which is what shifting the fee would do, fails verification (rows 2-3 of the binding class). The relayer cannot take a bigger fee than the program constant.

Limits: this only tests these known classes against this program version. It is not an audit, not a fuzz run, and says nothing about circuit under-constraint bugs or the single-party setup.

## Invariant checker and outflow cap

- tools/giling-native/invariants-core.mjs (+ invariants.test.mjs, 8 unit tests pass): pool lamports = deposits - withdrawals - fees; each nullifier spent once; root in history; fee matches declared; withdraw <= note.
- invariants-live.mjs runs the same checks over devnet history as a monitor. It detects, it does not prevent.
- Rolling outflow cap: relay refuses to send when exits in the last hour would exceed 1 SOL (env GILING_OUT_CAP_SOL). Relay-side only: the on-chain program has no cap, so someone bypassing our relay is not limited. Tested with captest.mjs (3 SOL refused, 429).

Live monitor run (devnet, 136 program txs): 0 violations. Pool balance 1,093,331,150 lamports equals deposits 1,784,000,000 - exits 287,000,000 - fees 408,000,000 + rent-exempt reserve (4,331,150, from the real 1554-byte account). A first run flagged a 1,277,200 lamport gap; it was my wrong rent size in the checker, fixed, not a pool fault.

## Attack re-run on the current build (2026-12-02, devnet, public chain data only)

Scripts: tools/giling-native/adv6.mjs (fetch) and adv7.mjs (analysis). Raw: docs/adv7-result.json. Read 140 pool txs over 47.5 h: 32 deposits, 45 public exits, 63 in-pool sends.
- Distinct depositor wallets: 3, all ours. There is no independent crowd in this data.
- Amount attack: 20 of 45 exits have an amount equal to some deposit minus the 0.003 SOL fee (17 are 0.007 SOL pieces matching the 0.01 SOL test deposits, 3 are 0.017). Earlier run on an older build: 0 of 42. Small test amounts are matchable.
- Timing attack: median 8 deposits in the hour before an exit (min 1). Guess chance counted per distinct depositor: mean 76%, every exit above 30%.
- Intersection attack: 6 recipients with 2+ exits; after intersecting 24 h candidate depositor sets, 1, 1, 2, 2, 2, 2 depositors remain.
- In-pool sends: 63, no amount or recipient on chain.
Reading: with only our own traffic these attacks work well on public exits. That is the red case, and the traffic light shows red for the same reason. In-pool payments avoid the exit leg entirely, but sender and deposit stay public. No claim of untraceable.

## First-time walkthrough (headless browser, mobile size, devnet)
Script: walk.mjs. Result: docs/walkthrough-result.json. Fresh receiver profile: tabs Send/Bridge/Receive; Receive shows address, Copy, Copy payment link, Check for payments, 0 QR elements. A second fresh browser opened the payment link: Send tab, recipient filled, banner "nothing is sent until you press Send". A junk link filled nothing and showed an error. Send of 0.035 SOL in-pool (auto-added funds, wallet approval, proof) ended "Sent ... inside the pool"; receiver scan showed 0.0350 SOL. Found: the amount field is prefilled 0.035, so a payment link without an amount could be sent at that default; fixed by clearing the field when a link has no amount. Sends stalled while the public devnet RPC returned 429 to this IP; they finished once it recovered, so a slow or limited RPC makes sending hang.
