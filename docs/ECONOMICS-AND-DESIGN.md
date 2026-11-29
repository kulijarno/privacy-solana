# Economics and design: no admin-funded pool

Scope: Solana devnet test funds. Nothing here claims untraceability.

## Intent
- Anyone deposits their own funds. No admin seeds the pool.
- The user pays the relayer fee out of the withdrawal. The relayer needs only a small gas float, not a funded balance.

## Does the fee cover the relayer? Measured
Withdraw tx on pool Hga59 (0.01 SOL notes, fee 1,000,000 lamports), signature uCRWzKn9Y1zpHRR2xnMurefs2TztP8dkw1ot94M17ivKMzuiH9ajbdWvAPH6feTscn9ftbXgRUVo7GjbECc5oH5 (devnet):

| Item | Lamports |
|---|---|
| Fee received by relayer | +1,000,000 |
| Nullifier account rent (41 bytes, paid by relayer, never refunded) | -858,520 |
| Transaction fee | -5,300 |
| Net relayer balance change | +136,180 |

- The relayer's net change matches the on-chain balance diff (+136,180).
- The nullifier account must stay forever to block double spends, so the rent is a real cost, not a deposit.
- Margin is thin (about 14% of the fee). Rent is a fixed 858,520 lamports per withdraw, so the fee floor is about 0.00087 SOL. With priority fees or retries the margin can go negative.
- Fee per note is fixed at 0.001 SOL on a 0.01 SOL note, which is 10%. That is a high cost for users. On larger notes a flat fee is a smaller share.
- Gas float: a relayer needs the rent plus tx fee up front for each withdraw (about 0.00086 SOL), and gets the fee back in the same transaction. A float of 0.01 SOL covers about 11 concurrent withdraws.

## Who seeds the anonymity set
Only users. With no admin deposits, the first users have a tiny set and little privacy. The pool enforces nothing about this on-chain. The server has a k gate (POOL_K_MIN) that holds withdrawals until k notes are unspent, but it is 0 in the current demo. With k small, timing and amounts link deposit to withdrawal easily. Realistic privacy needs many independent users over time. We do not have that.

## What blocks "anyone can use it"
1. Trusted setup is single-party. Whoever ran it could in principle forge proofs. A real multi-party setup is needed before any value.
2. In this demo the server creates notes and holds their secrets, and proves the withdrawal. The operator can see and steal notes. Fix: client-side proving. Measured: browser WASM is about 21x slower than native (joinsplit circuit 34.5 s vs 1.65 s); the withdraw circuit is smaller but is not measured in a browser.
3. Devnet only. The programs are not audited by a third party.
4. Few relayers and one operator: relayer fee payers are visible on-chain and RPC sees IPs.
5. Fixed note size: amounts must be multiples of the note, which limits use.
6. Keystores are plaintext on disk (CLI mode 0600). No encryption at rest yet.

## Residual leaks (stay true even when all of the above is fixed)
Deposits and recipients are public. Timing, a small pool, relayer behavior and network metadata can still link them.
