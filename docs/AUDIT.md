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
