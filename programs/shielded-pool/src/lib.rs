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

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

pub const DEPOSIT_LAMPORTS: u64 = 1_000_000_000; // 1 SOL per note (denominasi tetap)
// Height 16 = era 65.536 deposit per tree (re-init saat penuh); dibatasi agar
// frame stack SBPF v1 (4KB) tidak overflow oleh array state Pool.
pub const TREE_HEIGHT: usize = 16;
pub const ROOT_HISTORY_LEN: usize = 16;
pub const FEE_CAP_LAMPORTS: u64 = 10_000_000; // 0.01 SOL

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

// ---------- Error ----------

#[error_code]
pub enum ErrorCode {
    #[msg("Panggilan syscall Poseidon gagal")]
    PoseidonSyscall,
    #[msg("Nilai deposit harus tepat 1 SOL")]
    WrongDepositAmount,
    #[msg("Tree penuh — era baru diperlukan (re-init)")]
    TreeFull,
    #[msg("Root tidak ada dalam riwayat (stale)")]
    StaleRoot,
    #[msg("Nullifier sudah pernah dipakai (double-spend)")]
    NullifierSpent,
    #[msg("keccak256(recipient) tidak cocok dengan recipient_hash di bukti")]
    RecipientMismatch,
    #[msg("Fee melebihi cap")]
    FeeTooHigh,
    #[msg("Transfer keluar dari pool gagal")]
    TransferFailed,
    #[msg("Verifier ZK belum terintegrasi (M3) — compile dengan feature stub-verifier untuk plumbing devnet")]
    VerifierNotIntegrated,
    #[msg("Format proof/pw tidak valid")]
    ProofMalformed,
    #[msg("Public witness tidak cocok dengan argumen instruksi (binding gagal)")]
    PiMismatch,
    #[msg("Verifikasi pairing Groth16 gagal — proof palsu atau salah sirkuit")]
    ProofVerificationFailed,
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
        self.roots.iter().any(|r| r == root)
    }

    fn push_root(&mut self, root: [u8; 32]) {
        self.roots[self.roots_head as usize] = root;
        self.roots_head = (self.roots_head + 1) % ROOT_HISTORY_LEN as u8;
    }

    /// Insert leaf pada next_index; kembalikan root baru. (Merkle tree append-only.)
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

#[account]
pub struct Nullifier {
    pub pool: Pubkey,
    pub bump: u8,
}

// ---------- Events ----------

#[event]
pub struct DepositEvent {
    pub commitment: [u8; 32],
    pub leaf_index: u64,
}

#[event]
pub struct WithdrawEvent {
    pub nullifier_hash: [u8; 32],
    pub fee: u64,
}

// ---------- Instructions ----------

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + POOL_DATA_SIZE,
        seeds = [b"pool"],
        bump
    )]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    /// PDA pool = data tree + vault SOL (program-owned; transfer keluar via invoke_signed)
    #[account(mut, seeds = [b"pool"], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub depositor: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(root: [u8; 32], nullifier_hash: [u8; 32], recipient_hash: [u8; 32], fee: u64, proof_bytes: Vec<u8>)]
pub struct Withdraw<'info> {
    #[account(mut, seeds = [b"pool"], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    /// init (bukan init_if_needed) → double-spend terblokir atomik:
    /// PDA nullifier yang sudah ada membuat tx gagal (docs/04 matriks uji).
    #[account(
        init,
        payer = relayer,
        space = 8 + 33, // pool pubkey + bump
        seeds = [b"nullifier", nullifier_hash.as_ref()],
        bump
    )]
    pub nullifier: Account<'info, Nullifier>,
    /// CHECK: penerima — diverifikasi keccak terhadap public input bukti
    #[account(mut)]
    pub recipient: AccountInfo<'info>,
    /// pihak yang membayar fee + menerima komisi (bisa = pengirim sendiri saat devnet)
    #[account(mut)]
    pub relayer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[program]
pub mod shielded_pool {
    use super::*;

    /// Init pool: hitung zero-hash chain (26 kali Poseidon via syscall) + root pertama.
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
        // root awal = full-tree dari zero chain
        let mut root = pool.zeros[TREE_HEIGHT - 1];
        root = poseidon2(&root, &root)?;
        pool.roots[0] = root;
        pool.roots_head = 1;

        Ok(())
    }

    /// Deposit 1 SOL: transfer persis 1 SOL ke pool, insert commitment ke tree.
    pub fn deposit(ctx: Context<Deposit>, commitment: [u8; 32]) -> Result<()> {
        // 1. Transfer 1 SOL (CPI) — denominasi tetap; pool PDA menerima langsung
        anchor_lang::solana_program::program::invoke(
            &anchor_lang::solana_program::system_instruction::transfer(
                ctx.accounts.depositor.key,
                ctx.accounts.pool.to_account_info().key,
                DEPOSIT_LAMPORTS,
            ),
            &[ctx.accounts.depositor.to_account_info(), ctx.accounts.pool.to_account_info()],
        )?;

        // 2. Insert commitment + push root
        let pool = &mut ctx.accounts.pool;
        let leaf_index = pool.next_index;
        pool.insert(&commitment)?;

        emit!(DepositEvent { commitment, leaf_index });
        Ok(())
    }

    /// Withdraw: bukti ZK membership + nullifier; fee dibayar relayer, di-cap program.
    /// Public inputs (bound ke proof): root, nullifier_hash, recipient_hash, fee.
    pub fn withdraw(
        ctx: Context<Withdraw>,
        root: [u8; 32],
        nullifier_hash: [u8; 32],
        recipient_hash: [u8; 32],
        fee: u64,
        proof_bytes: Vec<u8>, // M3: dibagi (proof, public inputs) sesuai ABI verifier sunspot
    ) -> Result<()> {
        // 1. Fee cap (fee juga ter-bind di proof → relayer tak bisa mengubah pasca-ttd)
        require!(fee <= FEE_CAP_LAMPORTS, ErrorCode::FeeTooHigh);

        // 2. Root harus ada di riwayat
        require!(ctx.accounts.pool.contains_root(&root), ErrorCode::StaleRoot);

        // 3. Recipient harus cocok dengan public input bukti
        let computed = recipient_hash_from_bytes(ctx.accounts.recipient.key);
        require!(computed == recipient_hash, ErrorCode::RecipientMismatch);

        // 4. Verifikasi ZK (M3: CPI ke program verifier hasil `sunspot deploy`)
        verify_withdraw_proof(&ctx, &root, &nullifier_hash, &recipient_hash, fee, &proof_bytes)?;

        // 5. Nullifier PDA sudah di-init oleh Anchor (init) — jika sudah pernah ada,
        //    tx gagal sebelum sini (anti double-spend atomik).

        // 6. Pembayaran keluar — `system::transfer` tidak bisa `from` account milik
        //    program ("from must not carry data"), jadi program (pemilik pool PDA)
        //    memanipulasi lamport langsung: debit pool, kredit recipient + relayer.
        //    Runtime men-enforce konservasi total lamport per transaksi.
        let amount = DEPOSIT_LAMPORTS
            .checked_sub(fee)
            .ok_or(error!(ErrorCode::FeeTooHigh))?;
        let pool_info = ctx.accounts.pool.to_account_info();
        let recipient_info = ctx.accounts.recipient.to_account_info();
        let relayer_info = ctx.accounts.relayer.to_account_info();

        let pool_l = **pool_info.lamports.borrow_mut();
        require!(pool_l >= DEPOSIT_LAMPORTS, ErrorCode::TransferFailed);
        **pool_info.lamports.borrow_mut() = pool_l - DEPOSIT_LAMPORTS;
        **recipient_info.lamports.borrow_mut() += amount;
        if fee > 0 {
            **relayer_info.lamports.borrow_mut() += fee;
        }

        emit!(WithdrawEvent { nullifier_hash, fee });
        Ok(())
    }
}

/// Verifier. M3: verifier gnark VENDORED (sunspot gnark-verifier-solana v2.0.0,
/// adaptasi Lightprotocol/groth16-solana) berjalan langsung di program ini via
/// syscall `alt_bn128_*`. `proof_bytes` = [u32 LE len][proof 324B][pw 140B].
///
/// BINDING KRITIS (Jev v4, noul 0.94): public witness DIKAITKAN ke argumen
/// instruksi sebelum pairing — tanpa ini, proof dari withdraw lain bisa di-replay
/// ke withdraw berbeda. Entries pw = big-endian; argumen kita LE → dibalik dulu.
#[cfg(feature = "stub-verifier")]
fn verify_withdraw_proof(
    _ctx: &Context<Withdraw>,
    _root: &[u8; 32],
    _nullifier_hash: &[u8; 32],
    _recipient_hash: &[u8; 32],
    _fee: u64,
    _proof_bytes: &[u8],
) -> Result<()> {
    msg!("⚠ STUB VERIFIER — plumbing devnet TANPA keamanan kripto");
    Ok(())
}

#[cfg(not(feature = "stub-verifier"))]
fn verify_withdraw_proof(
    _ctx: &Context<Withdraw>,
    root: &[u8; 32],
    nullifier_hash: &[u8; 32],
    recipient_hash: &[u8; 32],
    fee: u64,
    packed: &[u8],
) -> Result<()> {
    use gnark_verifier_solana::{GnarkProof, GnarkVerifier, GnarkVerifyingkey, GnarkWitness};

    // 1. Pisah paket: [u32 LE len][proof][pw]
    if packed.len() < 4 {
        return Err(error!(ErrorCode::ProofMalformed));
    }
    let pl = u32::from_le_bytes(packed[0..4].try_into().unwrap()) as usize;
    const PW_LEN: usize = 12 + 4 * 32; // header gnark + 4 entri
    if packed.len() != 4 + pl + PW_LEN {
        return Err(error!(ErrorCode::ProofMalformed));
    }
    let proof_bytes = &packed[4..4 + pl];
    let pw_bytes = &packed[4 + pl..];

    // 2. Parse VK (embedded), proof, public witness
    const VK_BYTES: &[u8] = include_bytes!("../vk/withdraw.vk");
    let vk = gnark_verifier_solana::parse_vk(&mut &VK_BYTES[..])
        .map_err(|_| error!(ErrorCode::ProofMalformed))?;
    let proof = GnarkProof::<0>::from_bytes(proof_bytes)
        .map_err(|_| error!(ErrorCode::ProofMalformed))?;
    let wit = GnarkWitness::<4>::from_bytes(pw_bytes)
        .map_err(|_| error!(ErrorCode::ProofMalformed))?;

    // 3. BINDING: public witness ↔ argumen instruksi (pw = BE, args = LE)
    let to_be = |x: &[u8; 32]| {
        let mut b = *x;
        b.reverse();
        b
    };
    require!(wit.entries[0] == to_be(root), ErrorCode::PiMismatch);
    require!(wit.entries[1] == to_be(nullifier_hash), ErrorCode::PiMismatch);
    require!(wit.entries[2] == to_be(recipient_hash), ErrorCode::PiMismatch);
    require!(wit.entries[3] == to_be(&u64_to_field_le(fee)), ErrorCode::PiMismatch);

    // 4. Pairing check (syscall alt_bn128_pairing)
    let mut verifier = GnarkVerifier::<4>::new(&vk);
    verifier
        .verify::<0>(proof, wit)
        .map_err(|_| error!(ErrorCode::ProofVerificationFailed))?;
    Ok(())
}
