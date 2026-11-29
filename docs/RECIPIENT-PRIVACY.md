# Recipient privacy (receive code, "a-lite")

Sender enters a receive code (spc1...) instead of an address. The sender deposits a note, encrypts {secret, nullifier, commitment} to the recipient's P-256 key and posts it to /api/mailbox (ciphertext only). The recipient's page decrypts it client-side and withdraws via the blind relay to a fresh address.

Tested on devnet (browser sender, browser recipient, one run): deposit 5hNCpGZT..., recipient withdrew 9,000,000 lamports to a fresh address. The recipient's wallet stayed at 0 and never appeared on-chain.

Observer CAN see: the sender's deposit (address, fixed 0.01 SOL), a later withdraw to a fresh address, timing.
Observer CANNOT see by chain data: recipient's known wallet, the receive code, any link sender -> recipient.
Still visible: final withdraw address and amount; mailbox host sees IP, ciphertext, stable mailbox id per code; relayer sees recipient address and IP at withdraw.
Caveat: the sender knows the note secret and can redeem it first (cancel the payment). Tiny anonymity set remains.
True in-pool join-split transfer needs a new on-chain instruction, new vk, redeploy and audit. Not done.
