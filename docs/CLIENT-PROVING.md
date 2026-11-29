# Client-side proving: status and plan

Goal: the server (and relayer) never sees a note secret. Today it does: in the demo the server creates notes, stores secret and nullifier, and runs the prover.

## Measured so far
- Native prover (gnark Groth16 via sunspot), withdraw circuit: about 1 s, under 100 MB RSS.
- Join-split prototype circuit (12,757 ACIR opcodes, proof 324 bytes, pk 10.5 MB): native 1.65 s.
- Same join-split circuit, sunspot built to Go js/wasm (29 MB) and run under node: 34.5 s, about 21x slower than native.
- NOT measured: the withdraw circuit in WASM, peak WASM memory, witness generation in a browser (noir_js), anything inside a real browser tab. The withdraw circuit is about half the size of the join-split, so roughly 15 s is an extrapolation, not a result.

## Plan (not built)
1. Browser creates note secret + nullifier locally; stores them encrypted (WebCrypto AES-GCM, key from a user passphrase via PBKDF2/Argon2 in WASM). Nothing secret goes to the server.
2. Browser computes the commitment and sends only the commitment for deposit.
3. For withdraw, the browser fetches the public leaf list, builds the Merkle path, generates the witness (noir_js) and the proof (sunspot WASM, Web Worker), and sends only proof + public inputs (root, nullifier hash, recipient hash, fee) to a relayer.
4. The relayer verifies shape, pays gas, submits. It learns the recipient and the nullifier hash, never the secret.
5. Acceptance test: a browser run on a fresh profile completes a devnet withdraw, with a network log showing no secret leaves the page.

## What would still leak after this
Recipient address and timing are visible to the relayer and on-chain. The proving key (5 MB) and a 30+ MB WASM prover must be downloaded. Mobile browsers may run out of memory or time. The trusted setup is still single-party until a ceremony is run.

## Browser run (measured, 29 Nov)
Headless Chrome (puppeteer-core, tools/browser-prove/) loaded the sunspot WASM prover plus the join-split artifacts (ACIR, witness, ccs, pk) and produced a Groth16 proof entirely in the page.
- Prove time 23.3 s (vs 34.5 s under node WASM, 1.65 s native); the solver took 0.05 s and the Groth16 prover 4.8 s of that, so most of the rest is circuit setup and loading, which could be optimized.
- WASM memory 105 MB at the end of the run (peak not measured).
- Proof 324 bytes; the public witness is byte-identical to the natively made one, and the proof passes native `sunspot verify` against the join-split vk.
- Network log: only the static files were requested; nothing was sent out.
Caveats: this is the join-split prototype circuit, not the deployed withdraw circuit. The witness was precomputed natively with nargo; witness generation in the browser (noir_js) is not done. Headless desktop Chrome only, no mobile. Not wired into the UI.

## Withdraw circuit, full browser run (measured, 29 Nov) - supersedes the join-split caveats above
In headless Chrome (tools/browser-prove/, run.mjs with arg `withdraw`): noir_js 1.0.0-beta.22 (matches nargo) generated the witness for the DEPLOYED withdraw circuit in the page, then the sunspot WASM prover made the Groth16 proof.
- Witness (noir_js) 0.73 s; Groth16 prove 12.3 s; whole run incl. loading 13.6 s; WASM memory 58 MB.
- The browser witness works unchanged with native sunspot too (native prove 0.43 s).
- The browser proof (324 B proof + 140 B public witness) verified against withdraw-deployed.vk with native `sunspot verify`, and was accepted ON-CHAIN through the blind relay: tx 4GkuMVgES82RqBw9FmYwVxsuxmVKaJzjcSFsBeXJ99XbkFw7FkDvxqZ46ahbTdG119wtezmG4ufPNVFmP22LCB9A (devnet). Recipient got 0.009 SOL.
Still NOT done: the inputs (note secret, Merkle path) came from a test file produced by a script, not computed in the browser; the UI does not use this path; headless desktop Chrome only (no phone); the 30 MB prover WASM and 5 MB proving key are downloaded each time (no caching/streaming work done).
