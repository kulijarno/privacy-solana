// Shielded pool — prototipe devnet. Privasi = unlinkability deposit↔withdraw via
// commitment–nullifier + Groth16 membership proof (docs/02-arsitektur-shielded-pool.md).
//
// Kerangka Merkle: frontier tree ala Semaphore/tornado-core (`filled_subtrees` +
// zero-chain), height 26. Poseidon dihitung via syscall `solana-poseidon` —
// kompatibilitas parameter dengan Poseidon Noir (circuit) divalidasi di M1.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{keccak, system_program};
// Poseidon via crate wrapper syscall (bukan modul solana-program).
// Endianness::LittleEndian ↔ klien serialize field → 32 byte LE (client/src/poseidon.rs).
use solana_poseidon::{hashv, Endianness, Parameters};

declare_id!("6dkhSc98ubQ3L4qeFsbY3jYrxZk82ZBsYHj4ZRezQi17");

// GILING (devnet EXPERIMENT, not audited): hidden-amount notes, one transact instruction for deposit/transfer/withdraw.
pub const FEE_LAMPORTS: u64 = 3_000_000; // fixed fee per transaction, paid from the pool to the relayer
pub const MEMO_LEN: usize = 160; // fixed-size encrypted note for the recipient
// Height 16 = era 65.536 deposit per tree (re-init saat penuh); dibatasi agar
// frame stack SBPF v1 (4KB) tidak overflow oleh array state Pool.
pub const TREE_HEIGHT: usize = 16;
pub const ROOT_HISTORY_LEN: usize = 16;
/// Only the newest ROOT_ACCEPT roots are accepted (race tolerance for concurrent txs). A proof against an older root would reveal that the spent note is older than that root and shrink the anonymity set (W2).
pub const ROOT_ACCEPT: usize = 4;

// ---------- Hash helper ----------

// Poseidon_2 di atas BN254 (syscall). Signatur final disesuaikan saat kompilasi M2.
fn poseidon2(a: &[u8; 32], b: &[u8; 32]) -> Result<[u8; 32]> {
    let h = hashv(Parameters::Bn254X5, Endianness::LittleEndian, &[a.as_slice(), b.as_slice()])
        .map_err(|_| error!(ErrorCode::PoseidonSyscall))?;
    Ok(h.0)
}

// recipient_hash = keccak256(pubkey) direduksi mod p (elemen field BN254,
// interpretasi LE) — deterministik dan identik dengan klien
// (client/src/note.rs::recipient_hash_bytes). Tanpa reduksi, keccak 256-bit
// ≥ p pada ~50% kasus → binding pw↔arg flaky.
fn recipient_hash_from_bytes(pk: &Pubkey) -> [u8; 32] {
    use ark_ff::{BigInteger, PrimeField};
    let h = keccak::hashv(&[pk.as_ref()]).0;
    let f = ark_bn254::Fr::from_le_bytes_mod_order(&h);
    let b = f.into_bigint().to_bytes_le();
    let mut out = [0u8; 32];
    out.copy_from_slice(&b[..32]);
    out
}

// u64 → elemen field (32 byte LE kanonik) — untuk binding fee ↔ public witness
fn u64_to_field_le(v: u64) -> [u8; 32] {
    let mut b = [0u8; 32];
    b[..8].copy_from_slice(&v.to_le_bytes());
    b
}

// ---------- State ----------

#[account]
pub struct Pool {
    pub bump: u8,
    pub next_index: u64,
    /// roots dari subtree yang sudah penuh per level (algoritma Semaphore)
    pub filled_subtrees: [[u8; 32]; TREE_HEIGHT],
    /// zero-hash chain per level (dihitung saat initialize)
    pub zeros: [[u8; 32]; TREE_HEIGHT],
    /// ring buffer root terakhir (anti-race deposit/withdraw)
    pub roots: [[u8; 32]; ROOT_HISTORY_LEN],
    pub roots_head: u8,
}
pub const POOL_DATA_SIZE: usize = 1 + 8 + 32 * TREE_HEIGHT + 32 * TREE_HEIGHT + 32 * ROOT_HISTORY_LEN + 1;

impl Pool {
    pub fn current_root(&self) -> [u8; 32] {
        self.roots[(self.roots_head as usize + ROOT_HISTORY_LEN - 1) % ROOT_HISTORY_LEN]
    }

    pub fn contains_root(&self, root: &[u8; 32]) -> bool {
        (0..ROOT_ACCEPT).any(|k| &self.roots[(self.roots_head as usize + ROOT_HISTORY_LEN - 1 - k) % ROOT_HISTORY_LEN] == root)
    }

    fn push_root(&mut self, root: [u8; 32]) {
        self.roots[self.roots_head as usize] = root;
        self.roots_head = (self.roots_head + 1) % ROOT_HISTORY_LEN as u8;
    }

    /// Insert leaf pada next_index; kembalikan root baru. (Merkle tree append-only.)
    #[inline(never)]
    fn insert(&mut self, leaf: &[u8; 32]) -> Result<()> {
        require!(self.next_index < (1u64 << TREE_HEIGHT), ErrorCode::TreeFull);

        let mut current_level_hash = *leaf;
        let mut cur_index = self.next_index;

        for k in 0..TREE_HEIGHT {
            if cur_index % 2 == 0 {
                // anak kiri: simpan sebagai filled subtree level k, naik dengan sibling zero
                self.filled_subtrees[k] = current_level_hash;
                current_level_hash = poseidon2(&current_level_hash, &self.zeros[k])?;
            } else {
                // anak kanan: gabung dengan filled subtree yang tersimpan
                let left = self.filled_subtrees[k];
                current_level_hash = poseidon2(&left, &current_level_hash)?;
            }
            cur_index >>= 1;
        }

        self.next_index += 1;
        self.push_root(current_level_hash);
        Ok(())
    }
}


// ---------- Error ----------

#[error_code]
pub enum ErrorCode {
    #[msg("Poseidon syscall failed")]
    PoseidonSyscall,
    #[msg("Tree full")]
    TreeFull,
    #[msg("Unknown root")]
    StaleRoot,
    #[msg("keccak256(recipient) does not match the proof's recipient_hash")]
    RecipientMismatch,
    #[msg("Pool would drop below rent exemption")]
    TransferFailed,
    #[msg("Bad proof or memo length")]
    ProofMalformed,
    #[msg("Groth16 pairing check failed")]
    ProofVerificationFailed,
}

#[account]
pub struct Nullifier {
    pub pool: Pubkey,
    pub bump: u8,
}

#[event]
pub struct TransactEvent {
    pub nf0: [u8; 32],
    pub nf1: [u8; 32],
    pub oc0: [u8; 32],
    pub oc1: [u8; 32],
    pub leaf_index0: u64,
    pub memo: Vec<u8>,
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(init, payer = authority, space = 8 + POOL_DATA_SIZE, seeds = [b"pool"], bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(root: [u8; 32], nf0: [u8; 32], nf1: [u8; 32])]
pub struct Transact<'info> {
    #[account(mut, seeds = [b"pool"], bump = pool.bump)]
    pub pool: Box<Account<'info, Pool>>,
    #[account(init, payer = relayer, space = 8 + 33, seeds = [b"nf", nf0.as_ref()], bump)]
    pub nullifier0: Box<Account<'info, Nullifier>>,
    #[account(init, payer = relayer, space = 8 + 33, seeds = [b"nf", nf1.as_ref()], bump)]
    pub nullifier1: Box<Account<'info, Nullifier>>,
    /// CHECK: recipient of a public withdrawal; bound to the proof via keccak recipient_hash. For deposits and transfers pass any account (the relayer).
    #[account(mut)]
    pub recipient: AccountInfo<'info>,
    /// pays rent and tx fee, receives FEE_LAMPORTS from the pool; for a deposit it also funds public_in
    #[account(mut)]
    pub relayer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[program]
pub mod giling_pool {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        pool.bump = ctx.bumps.pool;
        pool.next_index = 0;
        pool.roots_head = 0;
        let mut zero = [0u8; 32];
        for k in 0..TREE_HEIGHT {
            pool.zeros[k] = zero;
            zero = poseidon2(&zero, &zero)?;
        }
        let mut root = pool.zeros[TREE_HEIGHT - 1];
        root = poseidon2(&root, &root)?;
        pool.roots[0] = root;
        pool.roots_head = 1;
        Ok(())
    }

    /// One shape for deposit (public_in>0), shielded transfer (both 0) and withdraw (public_out>0).
    /// Public inputs bound to the proof: root, nf0, nf1, oc0, oc1, public_in, public_out, fee, recipient_hash.
    pub fn transact(
        ctx: Context<Transact>,
        root: [u8; 32],
        nf0: [u8; 32],
        nf1: [u8; 32],
        oc0: [u8; 32],
        oc1: [u8; 32],
        public_in: u64,
        public_out: u64,
        recipient_hash: [u8; 32],
        proof: Vec<u8>,
        memo: Vec<u8>,
    ) -> Result<()> {
        require!(memo.len() == MEMO_LEN, ErrorCode::ProofMalformed);
        require!(ctx.accounts.pool.contains_root(&root), ErrorCode::StaleRoot);
        require!(recipient_hash_from_bytes(ctx.accounts.recipient.key) == recipient_hash, ErrorCode::RecipientMismatch);
        verify_proof(&root, &nf0, &nf1, &oc0, &oc1, public_in, public_out, &recipient_hash, &proof)?;

        if public_in > 0 {
            anchor_lang::solana_program::program::invoke(
                &anchor_lang::solana_program::system_instruction::transfer(
                    ctx.accounts.relayer.key,
                    ctx.accounts.pool.to_account_info().key,
                    public_in,
                ),
                &[ctx.accounts.relayer.to_account_info(), ctx.accounts.pool.to_account_info()],
            )?;
        }
        let pay = public_out.checked_add(FEE_LAMPORTS).ok_or(error!(ErrorCode::TransferFailed))?;
        {
            let pool_info = ctx.accounts.pool.to_account_info();
            let min = Rent::get()?.minimum_balance(8 + POOL_DATA_SIZE);
            let pool_l = **pool_info.lamports.borrow();
            require!(pool_l >= pay.checked_add(min).ok_or(error!(ErrorCode::TransferFailed))?, ErrorCode::TransferFailed);
            **pool_info.lamports.borrow_mut() = pool_l - pay;
            if public_out > 0 {
                **ctx.accounts.recipient.to_account_info().lamports.borrow_mut() += public_out;
            }
            **ctx.accounts.relayer.to_account_info().lamports.borrow_mut() += FEE_LAMPORTS;
        }

        let pool = &mut ctx.accounts.pool;
        let idx0 = pool.next_index;
        pool.insert(&oc0)?;
        pool.insert(&oc1)?;
        ctx.accounts.nullifier0.pool = pool.key();
        ctx.accounts.nullifier0.bump = ctx.bumps.nullifier0;
        ctx.accounts.nullifier1.pool = pool.key();
        ctx.accounts.nullifier1.bump = ctx.bumps.nullifier1;
        emit!(TransactEvent { nf0, nf1, oc0, oc1, leaf_index0: idx0, memo });
        Ok(())
    }
}

#[inline(never)]
fn verify_proof(
    root: &[u8; 32], nf0: &[u8; 32], nf1: &[u8; 32], oc0: &[u8; 32], oc1: &[u8; 32],
    public_in: u64, public_out: u64, recipient_hash: &[u8; 32], proof_bytes: &[u8],
) -> Result<()> {
    use gnark_verifier_solana::{GnarkProof, GnarkVerifier, GnarkWitness};
    const VK_BYTES: &[u8] = include_bytes!("../vk/giling2.vk");
    let vk = gnark_verifier_solana::parse_vk(&mut &VK_BYTES[..]).map_err(|_| error!(ErrorCode::ProofMalformed))?;
    let proof = GnarkProof::<0>::from_bytes(proof_bytes).map_err(|_| error!(ErrorCode::ProofMalformed))?;
    let to_be = |x: &[u8; 32]| { let mut b = *x; b.reverse(); b };
    let wit = GnarkWitness::<9> {
        entries: [
            to_be(root), to_be(nf0), to_be(nf1), to_be(oc0), to_be(oc1),
            to_be(&u64_to_field_le(public_in)), to_be(&u64_to_field_le(public_out)),
            to_be(&u64_to_field_le(FEE_LAMPORTS)), to_be(recipient_hash),
        ],
    };
    let mut verifier = GnarkVerifier::<9>::new(&vk);
    verifier.verify::<0>(proof, wit).map_err(|_| error!(ErrorCode::ProofVerificationFailed))?;
    Ok(())
}
