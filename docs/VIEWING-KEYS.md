# Viewing keys (design, not built)

Purpose: let a user show an auditor their own history without giving spend rights.

Approach used by existing shielded systems: derive a separate viewing key from the user's seed. Notes are encrypted to that key (for example with an ECDH-derived symmetric key and an AEAD cipher) and posted with the deposit or the output. Holding the viewing key decrypts note contents but cannot produce a spend proof, because spending needs the nullifier secret, which is a different key.

For this pool, deposits carry only a commitment, so there is nothing to decrypt on-chain today. Adding viewing keys means adding an encrypted note payload to deposits, which changes the program and needs a redeploy and a new audit. Cost: extra bytes per deposit. Not started.
