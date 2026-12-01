# Simple UI plan (devnet, branch giling/devnet)
Goal: normal user flow = Connect wallet, paste a normal Solana address (or a Private address), enter amount, Send.
- New layer `simple-ui.js` after ui-extra.js and act-widget.js. It hides the technical parts (funds card, wait select, anonymity line, rxBox, benchmark) behind one collapsed "Advanced" block. It does not remove them, so the tested flows keep working.
- Send tab: recipient, amount, one line with amount / fee / time estimate, ONE privacy indicator (Low / Medium / High from the live independent-people count: B=0 Low, 1-8 Medium, 9+ High; tooltip in plain words), the red honest warning in simple words, and the Send button.
- Send button: if the private balance is too low, add the missing amount from the connected wallet first (one Phantom approval for the deposit), then continue the send.
- Receive tab: "Private address" (was gp1 code) with Copy and a QR code. Created automatically on first open. Backup stays in Advanced.
- Recipient field accepts a normal address or a Private address without explanation.
