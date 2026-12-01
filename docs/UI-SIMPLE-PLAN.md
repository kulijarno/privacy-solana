# Simple UI plan (devnet, branch giling/devnet)
Goal: normal user flow = Connect wallet, paste a normal Solana address (or a Private address), enter amount, Send.
- New layer `simple-ui.js` after ui-extra.js and act-widget.js. It hides the technical parts (funds card, wait select, anonymity line, rxBox, benchmark) behind one collapsed "Advanced" block. It does not remove them, so the tested flows keep working.
- Send tab: recipient, amount, one line with amount / fee / time estimate, ONE privacy indicator (Low / Medium / High from the live independent-people count: B=0 Low, 1-8 Medium, 9+ High; tooltip in plain words), the red honest warning in simple words, and the Send button.
- Send button: if the private balance is too low, add the missing amount from the connected wallet first (one Phantom approval for the deposit), then continue the send.
- Receive tab: "Private address" (was gp1 code) with Copy and a QR code. Created automatically on first open. Backup stays in Advanced.
- Recipient field accepts a normal address or a Private address without explanation.

## Next (queued, in order)
1. Receive tab: "Private address" (old gp1 code) with Copy + QR, auto-created on first open. Receive and backup stay in Details until then.
2. In-pool payment path for large sends (green brief, G3 / mitigation 1): pay to a Private address, no public output, so Theorem 1 (V/(V+B)) does not bind. Quote for a plain address whose guess probability is above 10%: show one plain line "For a big amount, ask the receiver for a Private address. It stays inside the pool." Light for in-pool payments uses the same independent-people count. Still public: the sender's deposit (address, amount). Not claimed: untraceable, anything outside attacker class A.
3. Phylax items: invariant checker live run (core and tests pushed), outflow cap (relay-side first, program change needs redeploy), backtests via simulateTransaction in AUDIT.md, THREAT-MODEL.md (upgrade authority 6FW9..., relayer, prover, single-party setup).
