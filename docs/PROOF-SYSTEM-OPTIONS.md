# Proof system and trusted setup options

Current: Groth16 (gnark, BN254) verified by a Solana verifier program. Setup is single-party, so whoever ran it could in principle forge proofs. Fine for devnet tests, not for value.

| Option | Setup | Notes |
|---|---|---|
| Groth16 with a multi-party ceremony (Powers of Tau, then a circuit-specific phase 2) | Trusted, but secure if at least one participant is honest | Smallest proofs and cheapest on-chain verify. Needs a public ceremony per circuit version. |
| PLONK-style (universal setup) | One universal ceremony, reusable across circuits | Larger proofs, higher verify cost. |
| Halo2 / IPA | No trusted setup | Verification on Solana would need a custom verifier; cost not measured here. |
| STARK-style | No trusted setup | Large proofs, not practical to verify directly on Solana today. |

Recommendation for this project: keep Groth16, run a public multi-party phase-2 ceremony before any real value, publish transcripts, and re-verify the deployed vk against the ceremony output. We have already checked that the vk embedded in the deployed programs matches ours. None of this has been done beyond that check.
