# server/small-pool (devnet only, test funds)

Web demo against the 0.01 SOL test pool (program Hga59ez3HtUJ3U8ndqHUgXBRq1u4Ah4TKfPXJ4fg17vS), with real ZK withdraw through a local prover (nargo + sunspot). Devnet only.

Features: any amount (auto-split into 0.01 notes, max 10 per send, remainder stays in the wallet), recipient optional (fresh address), all deposits in ONE transaction (one wallet approval), durable withdraw queue, resume after refresh, clear error messages.

HONEST LIMITS
- The server in this demo generates and stores the note secrets and builds the withdraw proofs. The operator can therefore see sender and recipient and could take unspent notes. It is a test harness, not a privacy product. A trust-minimized design (browser-side notes and proofs, blind relayer) is not built yet.
- Splitting an amount into several notes leaks an amount pattern. sim/split-sim.py is a SIMULATION (not on-chain data) that measures this: at 60 users/hour and 1-3 h delays the attacker top-1 rises from 0.8% (single note) to 18.9% (split), and falls to 7.4% with per-note delay windows widened by 2 h.
- Anonymity set on devnet is tiny. Do not claim untraceability.

Run: see scripts/start-web-devnet.sh for env; required env here: PROG_ID, POOL_NOTE_LAMPORTS=10000000, POOL_FEE_LAMPORTS=1000000, REAL_WITHDRAW=1, DEMO_CODE (access gate), RELAYER_KEYPAIRS (throwaway devnet keys, never commit).
