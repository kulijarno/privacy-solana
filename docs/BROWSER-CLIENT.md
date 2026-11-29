# In-browser client path (devnet, one full run, 29 Nov)

Page: /vendor/client/ on the demo server (test harness, not the anime UI). Code: tools/browser-client/.

What ran in the page (headless Chrome, driven by tools/browser-client/client-e2e.mjs), against the tunnel demo:
1. Note secret and nullifier created in the browser (crypto.getRandomValues); commitment by Poseidon in JS.
2. Note stored encrypted in localStorage (AES-GCM, key from passphrase via PBKDF2 310k). The check confirmed the plaintext secret does not appear in localStorage and decrypts back.
3. Deposit tx signed in the page by a throwaway depositor keypair (a wallet provider can sign the same transaction) and sent straight to the Solana RPC.
4. Public leaves fetched from /api/leaves; Merkle path and root built in the page.
5. noir_js witness 1.3 s, WASM Groth16 prove 15.3 s.
6. Bundle (public inputs + proof only) POSTed to /api/relay; accepted, relay call 4.6 s. Recipient (fresh key generated in the page) received 0.009 SOL.
Network log: the page contacted only the demo host (/api/leaves, /api/relay and static files) and api.devnet.solana.com. The server never received the note secret or nullifier secret.

What still leaks / not done:
- The anime UI Send button is NOT wired to this; the old server-side path is still the default and stays as the fallback. This page is a separate harness.
- Depositor was funded by a public transfer from the test wallet, which links it on-chain (a real user would fund it themselves).
- The relayer and the demo host see IP, recipient, nullifier hash and request timing. No Tor, no padding.
- Desktop headless Chrome only. The page downloads about 40 MB (prover WASM 29 MB, proving key 5 MB, bundle 4.5 MB) every time.
- Real wallet-adapter signing (Phantom) is untested; the page accepts any object with signTransaction but only the Keypair path ran.
- Tiny anonymity set: the pool still has very few distinct depositors.
