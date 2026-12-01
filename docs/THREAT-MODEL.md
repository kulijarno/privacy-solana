# Threat model (devnet prototype)

Status: prototype on Solana devnet with test funds. Not audited. Not for real funds.
This file states what is hidden because of math, what is hidden only by policy or luck, and what leaks.
It makes no claim of "undetectable", "untraceable" or "no backdoor".

## 1. What the design hides, and why

| Property | Mechanism | Holds if |
|---|---|---|
| A withdraw cannot be tied to one specific deposit by the proof alone | Groth16 zero-knowledge over a Merkle membership statement. The note is C = Poseidon(secret, nullifier). The proof shows C is in the tree under a public root. The public nullifier hash N = Poseidon(nullifier, leaf_index) does not reveal the leaf. | The setup was honest (see 2.1), Poseidon is collision and preimage resistant, and the proof system is sound and zero-knowledge. |
| A note cannot be spent twice | The program stores N and rejects a repeat. | The program logic is correct and N is unique per note. |
| A relayer cannot change the recipient or fee after the proof | recipient hash and fee are public inputs bound by the proof. | The verifier and the vk are the intended ones. |
| Fee cannot overflow in the field | 64-bit range check on the fee in the circuit. | The circuit is correct. |

These are conditional statements. They are about the circuit and the standard assumptions, not about the whole system.

## 2. What does NOT hold, or is only conditionally true

2.1 Setup is single-party and insecure-test. Whoever has the setup randomness ("toxic waste") can forge proofs and drain the pool. The vk in this repo comes from that kind of setup. A real deployment needs a multi-party ceremony or a different proof system (see docs on proof-system options).

2.2 Deposits are public. The depositor address and the amount are on-chain. The pool hides the link to the withdraw only. A fixed denomination hides the amount of a withdraw only if every deposit has the same size.

2.3 Anonymity set is small. The set is the number of unspent notes. On devnet it is tiny. The on-chain k gate counts all unspent notes, not the anonymity of one note. An attacker can fill the pool with their own deposits (Sybil), which makes k look large while the real set stays small. k is a guard against trivial cases, not a proof of privacy.

2.4 Timing. A withdraw soon after a deposit, or a deposit and withdraw with matching amounts and times, is linkable by observation. The delay and epoch batching in the gated program reduce this. They do not remove it.

2.5 Amount patterns. Splitting a transfer into several notes leaves a visible pattern (count, sum and timing). Hidden-amount notes (join-split) are only a feasibility prototype and are not integrated.

2.6 Network metadata. A relayer sees the client IP and the request time. The RPC provider sees reads. Fee payers on relayed transactions are public. Use of one relayer links all its withdraws to one operator. Only the demo server has more than one.

2.7 Server-held secrets in the web demo. The demo server generates and holds note secrets so one click can work. That is a custodial shortcut and breaks the privacy model against the server operator. A real client must build notes and proofs locally and send only the proof to a blind relayer.

2.8 Browser storage. The web UI keeps secrets in localStorage in plain text. Anyone with access to the browser profile can spend those notes.

2.9 Program control. The deployed programs on devnet have an upgrade authority. An upgrade authority holder can replace the program. "No backdoor" cannot be claimed while upgrades are enabled. Removing the authority makes the code immutable, which helps only if the deployed bytes match reviewed source (verify the hash).

2.10 Not reviewed. No independent audit. Known audit findings are tracked in docs/AUDIT-TRIAGE.md. Findings not yet triaged are listed as unknown, not as fixed.

## 3. Out of scope

Mainnet use, real funds, legal or compliance questions, and any claim that a chain analyst cannot find a link.

## 4. How to read results in this repo

Every number in the docs should come from a measured run, with the tx or command that produced it. Simulated parts are labeled as simulated. If a statement here conflicts with code, the code and the measurement win and the statement is a bug in the docs.

## Who holds power (governance)

- Upgrade authority: program 6dkhSc98ubQ3L4qeFsbY3jYrxZk82ZBsYHj4ZRezQi17 is upgradeable by ONE key, 6FW9hSuAP3eKAGXLJX1MvFEa3QNQNreKsgaVYJ4Er5UU (read from programdata DPvLt3F8WywQPGLjo9h6fnZihehoBT5BxbW2HSoX52yQ on devnet). Whoever holds it can replace the program logic. No multisig, no timelock.
- Relayer: 3 rotating relayer keys, funded by our own root wallets. The relayer sees the proof, the recipient and the timing, and can refuse or delay a send. It cannot change amount, fee or recipient (proof binding, see AUDIT.md backtests). Its funding chain is public.
- Prover: runs in the user's browser; the proving key is shipped from zk/giling2.pk. The server never sees note secrets.
- Trusted setup: single-party, test only. Whoever ran it could have kept the toxic waste and forge proofs. Not acceptable for real money.
- Outflow cap: relay-side 1 SOL/hour. Not enforced on-chain.
- Invariant checker: a monitor that detects violations after the fact. It does not stop them.
