# Blind relay path (devnet, measured once)

New endpoint `POST /api/relay` (deploy/server.js). It accepts ONLY: root, nullifier_hash, recipient, recipient_hash, fee, proof. No note secret, no note index, no keystore access. The relayer (random one of the set) pays gas and submits. The client picks when to call it, so the delay is client-side.

Checks on the server: field shapes, fee equals pool fee, recipient is not a depositor or relayer wallet, recipient has no prior on-chain history. The program still verifies the proof, root, nullifier and recipient binding on-chain.

## Test (29 Nov, devnet)
1. A separate "client" process made its own note (secret kept only in /tmp/clientnote.json on the client side) and deposited it.
2. The client built the proof locally (small-pool.mjs with PROVE_OUT, 5 s) and wrote a bundle. Grep confirmed neither the note secret nor the nullifier secret appears in the bundle.
3. The bundle was POSTed to /api/relay on the tunnel demo. Result: ok, tx 3DivPJH3aDjdpyaAR6pSwyMKnvXXhj7PmF8Yq3FYD8hvsRiYZvuCgPqF73vefymef9SsXiS4p9yTvcr4Wi4aEx7r. The fresh recipient 3S9hJHiUnCJw8DDqo4A8BKXSyaLN2BFAykEqZaYY3z87 received 0.009 SOL (0.01 note minus the 0.001 fee).

## What this is NOT
- Proving happened in a native process, not in a browser. The browser proof demo (docs/CLIENT-PROVING.md) was for the join-split circuit with a precomputed witness; the withdraw witness in the browser is not done, and the UI still uses the older server-side path for its Send button.
- The relayer still sees the recipient, the nullifier hash and the request IP, and can correlate request time with its own submit time. No Tor or padding yet.
- Relayer addresses are still funded through the earlier fee-payer chain.
- The Rust CLI got the same `relay` and `--prove-out` additions (compiles); the demo actually runs the JS toolchain in tools/devnet-shim/, which is what was tested.
