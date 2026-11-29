# Audit triage (external BUG-AUDIT summary, checked against this repo)

Checked by reading the code and by live requests. Devnet only. Status: CONFIRMED, PARTLY, NOT REPRODUCED.
Note: file paths below were written before the restructure. web/ is now server/web-ui/, demo-small-pool/ is server/small-pool/ (deploy/ is unchanged, see docs/CLEANUP.md). Line numbers refer to the code as audited.
The audit summary the user pasted was truncated after the first MEDIUM items; the rest is not triaged here.

## Critical
| Finding | Status | Evidence / action |
|---|---|---|
| /api/send has no auth | CONFIRMED | server/web-ui/server.js:222 transfers from the payer wallet to any address and amount. Server listens on 127.0.0.1 only. FIXED: loopback + Host + Origin guard added to server/web-ui/server.js and server/small-pool/server.js (no DEMO_CODE case); Host evil.com and Origin https://evil.com now 403. |
| bw/secret, bw/restore return secret key | CONFIRMED | server/web-ui/server.js:270 and :333. Now behind the same guard locally; blocked on every public demo (deploy/server.js demo block list, live 403). Real fix for production: no server-side secrets. |
| Web is not a blind server (notes, proving, keystore on server) | CONFIRMED | By design of the web UI. "Proving 100% local" holds for the CLI only. Needs improvement item 5 (client-side proofs). |
| Trusted setup is insecure-test | CONFIRMED | scripts/m3a-sunspot-pipeline.sh:33 and scripts/e2e-local.sh:42 ("insecure-test devnet only"). Whoever ran setup can forge proofs. Devnet only. The committed vk is from it (stated in scripts/sync-vk.sh). |
| build-program.sh builds stub-verifier with no guard | CONFIRMED | scripts/build-program.sh:46 (old). FIXED: refuses without ALLOW_STUB_VERIFIER=1, drops a DO_NOT_DEPLOY marker. |
| graphtrace and analyst return 200 on Render | NOT REPRODUCED | 12/12 and 60/60 requests returned 403 after the 14:37 redeploy, including slash, case and %2F variants. Path normalization now runs before the block list. The user's python3 error body cannot come from the current code. |

## High
| Finding | Status | Evidence / action |
|---|---|---|
| K_MIN default 0, no on-chain gate | CONFIRMED | server.js K_MIN default "0". FIXED: default 10 unless DEVNET_FAST_QUEUE (server/small-pool/server.js, deploy/server.js). On-chain gate written and built: programs/shielded-pool-gated (not deployed, needs about 2.5 SOL). |
| Full pool is dead, no re-init | CONFIRMED | programs/shielded-pool/src/lib.rs:115 returns TreeFull, no re-init instruction exists, yet archive/docs/01-threat-model.md (section 4, item 4) says re-init. Root history is 16 (lib.rs:20). Docs claim is wrong until a re-init or new-pool path is built. |
| Privacy test suite is biased | PARTLY | Not re-run here; scripts/attack-tests.sh had a real flaw, see below. |
| Prover.toml on disk, tmpfs/zeroize claims | PARTLY | CLI: tmpfs is used when /dev/shm exists (client/src/note.rs:121) and mlock + volatile zeroize exist (client/src/proof.rs:33-66). Still true: file-level zeroize is "menyusul" (client/src/main.rs:228), and the web path writes Prover.toml under /tmp (small-pool.mjs). docs/05 marks all as done, which overstates it. |
| Keystore and localStorage plaintext | CONFIRMED | server/web-ui/public/app.js:47-53 stores the browser keypair secret in localStorage; line 235 removes only pp_wallet on disconnect. |
| privatesend delay is short, 1 relayer, 60-180 s | CONFIRMED | Demo config shows relayerCount 1 and 60-180 s. These are devnet-fast test values; real mode needs hour-scale delay and several relayers (improvement item 2). |
| CLI fee is free-form (fingerprint) | CONFIRMED | client/src/main.rs:59 takes any fee; web uses a uniform fee. Fixed fee tiers are improvement item 2. |

## Medium (the part of the list I received)
| Finding | Status | Evidence / action |
|---|---|---|
| Cannot build from a clean clone, vk/ missing | CONFIRMED | programs/shielded-pool/vk/ is absent (target/ is gitignored). FIXED: programs/*/vk/withdraw.vk.hex committed, scripts/sync-vk.sh restores it (round trip identical, 908 bytes). |
| Program ID is a placeholder | CONFIRMED | programs/shielded-pool/src/lib.rs:14 holds the Anchor default id; the scripts rewrite it with sed at build time. Use `anchor keys sync`. |

## Test script
scripts/attack-tests.sh counted T1, T2, T3a and T3b as PASS even when the failure reason was not the expected error ("alasan lain, tetap gagal"). CONFIRMED fake negative. FIXED: each test now passes only on its expected error (nullifier in use, StaleRoot, RecipientMismatch, PiMismatch) and counts FAIL otherwise. Not re-run on a validator in this sandbox.
