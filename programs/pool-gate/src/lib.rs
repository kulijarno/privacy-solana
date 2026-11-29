//! Withdraw gate for the shielded pool (devnet prototype logic, unit-tested host-side).
//! Wired into the Anchor program by gate-integration.md. NOT yet deployed or measured on-chain.
//!
//! Rules enforced at withdraw:
//!  1. k-min: live notes (deposited - withdrawn) must be >= k_min BEFORE this withdraw.
//!  2. Epoch batch: only roots snapshotted at an epoch boundary are accepted, so the
//!     leaf of a note is never usable in the epoch it was deposited in.
//!  3. Min delay: the snapshot must be at least min_delay_slots old.
//! Config is fixed at initialize (no per-request choice, no admin setter).

pub const EPOCH_HISTORY: usize = 16;

#[derive(Debug, PartialEq, Eq)]
pub enum GateError {
    BelowKMin,
    RootNotSnapshotted,
    DelayNotElapsed,
    BadConfig,
}

#[derive(Clone, Copy, Debug)]
pub struct GateConfig {
    pub k_min: u64,
    pub min_delay_slots: u64,
    pub epoch_slots: u64,
}

impl GateConfig {
    pub fn validate(&self) -> Result<(), GateError> {
        if self.k_min < 2 || self.epoch_slots == 0 { return Err(GateError::BadConfig); }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug)]
pub struct GateState {
    pub deposited: u64,
    pub withdrawn: u64,
    pub last_epoch: u64,
    pub snap_head: usize,
    pub snap_roots: [[u8; 32]; EPOCH_HISTORY],
    pub snap_slots: [u64; EPOCH_HISTORY],
    pub snap_used: [bool; EPOCH_HISTORY],
}

impl GateState {
    pub fn new() -> Self {
        Self { deposited: 0, withdrawn: 0, last_epoch: 0, snap_head: 0,
               snap_roots: [[0; 32]; EPOCH_HISTORY], snap_slots: [0; EPOCH_HISTORY],
               snap_used: [false; EPOCH_HISTORY] }
    }

    /// Call before every deposit and from a permissionless close_epoch instruction.
    /// If a new epoch started, freeze the current tree root as an acceptable root.
    pub fn maybe_snapshot(&mut self, cfg: &GateConfig, slot: u64, current_root: [u8; 32]) -> bool {
        let epoch = slot / cfg.epoch_slots;
        if epoch <= self.last_epoch { return false; }
        self.last_epoch = epoch;
        let i = self.snap_head;
        self.snap_roots[i] = current_root;
        self.snap_slots[i] = slot;
        self.snap_used[i] = true;
        self.snap_head = (i + 1) % EPOCH_HISTORY;
        true
    }

    pub fn on_deposit(&mut self) { self.deposited += 1; }

    pub fn live(&self) -> u64 { self.deposited - self.withdrawn }

    /// Check all three rules; on success count the withdraw.
    pub fn check_withdraw(&mut self, cfg: &GateConfig, slot: u64, root: &[u8; 32]) -> Result<(), GateError> {
        if self.live() < cfg.k_min { return Err(GateError::BelowKMin); }
        let mut found = None;
        for i in 0..EPOCH_HISTORY {
            if self.snap_used[i] && &self.snap_roots[i] == root { found = Some(i); }
        }
        let i = found.ok_or(GateError::RootNotSnapshotted)?;
        if slot < self.snap_slots[i].saturating_add(cfg.min_delay_slots) { return Err(GateError::DelayNotElapsed); }
        self.withdrawn += 1;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const CFG: GateConfig = GateConfig { k_min: 3, min_delay_slots: 100, epoch_slots: 1000 };
    fn r(n: u8) -> [u8; 32] { [n; 32] }

    #[test]
    fn config_rejects_k_below_2_and_zero_epoch() {
        assert_eq!(GateConfig { k_min: 1, min_delay_slots: 0, epoch_slots: 10 }.validate(), Err(GateError::BadConfig));
        assert_eq!(GateConfig { k_min: 3, min_delay_slots: 0, epoch_slots: 0 }.validate(), Err(GateError::BadConfig));
        assert!(CFG.validate().is_ok());
    }

    #[test]
    fn below_k_min_blocks_withdraw() {
        let mut s = GateState::new();
        s.on_deposit(); s.on_deposit();
        s.maybe_snapshot(&CFG, 1000, r(1));
        assert_eq!(s.check_withdraw(&CFG, 5000, &r(1)), Err(GateError::BelowKMin));
    }

    #[test]
    fn same_epoch_root_is_not_usable() {
        let mut s = GateState::new();
        for _ in 0..5 { s.on_deposit(); }
        // root r(9) is the live root of epoch 0; never snapshotted until epoch 1 starts
        assert_eq!(s.check_withdraw(&CFG, 500, &r(9)), Err(GateError::RootNotSnapshotted));
    }

    #[test]
    fn delay_must_elapse_after_snapshot() {
        let mut s = GateState::new();
        for _ in 0..5 { s.on_deposit(); }
        assert!(s.maybe_snapshot(&CFG, 1000, r(7)));
        assert_eq!(s.check_withdraw(&CFG, 1050, &r(7)), Err(GateError::DelayNotElapsed));
        assert_eq!(s.check_withdraw(&CFG, 1100, &r(7)), Ok(()));
    }

    #[test]
    fn live_count_drops_with_each_withdraw() {
        let mut s = GateState::new();
        for _ in 0..4 { s.on_deposit(); }
        s.maybe_snapshot(&CFG, 1000, r(2));
        assert_eq!(s.check_withdraw(&CFG, 2000, &r(2)), Ok(())); // live 4 -> 3
        assert_eq!(s.check_withdraw(&CFG, 2000, &r(2)), Ok(())); // live 3 -> 2
        assert_eq!(s.check_withdraw(&CFG, 2000, &r(2)), Err(GateError::BelowKMin)); // live 2 < 3
    }

    #[test]
    fn snapshot_once_per_epoch_and_ring_wraps() {
        let mut s = GateState::new();
        assert!(s.maybe_snapshot(&CFG, 1000, r(1)));
        assert!(!s.maybe_snapshot(&CFG, 1999, r(2)));
        for e in 2..=20u64 { s.maybe_snapshot(&CFG, e * 1000, r(e as u8)); }
        // oldest roots fell out of the 16-entry history
        let mut t = s; for _ in 0..10 { t.on_deposit(); }
        assert_eq!(t.check_withdraw(&CFG, 99_999, &r(1)), Err(GateError::RootNotSnapshotted));
        assert_eq!(t.check_withdraw(&CFG, 99_999, &r(20)), Ok(()));
    }
}
