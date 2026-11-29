# shielded-pool-gated (devnet prototype)

Pool with on-chain gate: k-min live notes, epoch-snapshot roots, minimum delay.
Gate logic: programs/pool-gate (6 host tests pass). Built here, NOT deployed, NOT measured on-chain.

Build (tested in a clean copy, SBF platform-tools v1.52, no dependency pins needed):

    bash scripts/sync-vk.sh
    cd programs/shielded-pool-gated
    POOL_DEPOSIT_LAMPORTS=10000000 cargo-build-sbf --tools-version v1.52

Result: shielded_pool_gated.so = 478328 bytes. Program rent-exempt minimum = 2.43 SOL
(`solana rent 478328`), so deploy needs about 2.5 SOL devnet plus fees.

After deploy and initialize, call init_gate ONCE (it cannot be changed afterwards):
  init_gate(k_min >= 2, min_delay_slots, epoch_slots)
Anyone may call close_epoch. deposit() also freezes the pre-deposit root when a new epoch starts.
Withdraw accepts only epoch-frozen roots older than min_delay_slots and only while live notes >= k_min.

Known limits: k counts all unspent notes, not one note's true anonymity; history is 16 epochs;
fixed denomination; vk is from the insecure-test setup (single party).
