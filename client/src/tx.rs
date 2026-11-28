//! Build & kirim transaksi (tanpa Anchor TS client — discriminator dihitung manual).

use anyhow::Context;
use sha2::{Digest, Sha256};
use solana_client::rpc_client::RpcClient;
use solana_sdk::instruction::{AccountMeta, Instruction};
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::{Keypair, Signature, Signer};
use solana_sdk::transaction::Transaction;

pub const PROGRAM_ID: &str = "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS"; // placeholder

pub fn program_id() -> Pubkey {
    // Override runtime via env (dipakai e2e script setelah deploy)
    let id = std::env::var("SPC_PROGRAM_ID").unwrap_or_else(|_| PROGRAM_ID.to_string());
    id.parse()
        .expect("SPC_PROGRAM_ID bukan pubkey valid")
}

fn ix_disc(name: &str) -> [u8; 8] {
    Sha256::digest(format!("global:{name}").as_bytes())[..8].try_into().unwrap()
}

pub fn pool_pda() -> (Pubkey, u8) {
    Pubkey::find_program_address(&[b"pool"], &program_id())
}

pub fn nullifier_pda(nh: &[u8; 32]) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[b"nullifier", nh], &program_id())
}

pub fn load_keypair(path: &std::path::Path) -> anyhow::Result<Keypair> {
    let raw = std::fs::read(path)?;
    let bytes: Vec<u8> = serde_json::from_slice(&raw)?;
    Keypair::from_bytes(&bytes).context("keypair invalid")
}

fn send(rpc: &RpcClient, ixs: &[Instruction], payer: &Keypair, extra: &[&Keypair]) -> anyhow::Result<Signature> {
    let bh = rpc.get_latest_blockhash()?;
    let mut signers: Vec<&Keypair> = vec![payer];
    signers.extend(extra.iter().copied());
    let tx = Transaction::new_signed_with_payer(ixs, Some(&payer.pubkey()), &signers, bh);
    rpc.send_and_confirm_transaction(&tx).context("send tx")
}

pub fn initialize(rpc: &RpcClient, authority: &Keypair) -> anyhow::Result<Signature> {
    let (pool, _bump) = pool_pda();
    let ix = Instruction::new_with_bytes(
        program_id(),
        &{
            let mut d = ix_disc("initialize").to_vec();
            d
        },
        vec![
            AccountMeta::new(pool, false),
            AccountMeta::new(authority.pubkey(), true),
            AccountMeta::new_readonly(solana_sdk::system_program::id(), false),
        ],
    );
    send(rpc, &[ix], authority, &[])
}

pub fn deposit(rpc: &RpcClient, payer: &Keypair, commitment: &[u8; 32]) -> anyhow::Result<Signature> {
    let (pool, _bump) = pool_pda();
    let mut data = ix_disc("deposit").to_vec();
    data.extend_from_slice(commitment);
    let ix = Instruction::new_with_bytes(
        program_id(),
        &data,
        vec![
            AccountMeta::new(pool, false),
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new_readonly(solana_sdk::system_program::id(), false),
        ],
    );
    send(rpc, &[ix], payer, &[])
}

/// Transfer SOL biasa (dipakai setup E2E, bukan bagian protokol pool).
pub fn transfer_sol(rpc: &RpcClient, from: &Keypair, to: &Pubkey, lamports: u64) -> anyhow::Result<Signature> {
    let ix = solana_sdk::system_instruction::transfer(&from.pubkey(), to, lamports);
    send(rpc, &[ix], from, &[])
}

pub struct WithdrawArgs {
    pub root: [u8; 32],
    pub nullifier_hash: [u8; 32],
    pub recipient: Pubkey,
    pub recipient_hash: [u8; 32],
    pub fee: u64,
    pub proof: Vec<u8>,
}

/// Relayer = payer (fee payer + penerima fee); recipient menerima (1 SOL − fee).
/// Compute budget dinaikkan: pairing Groth16 ~91k CU + tree ops.
pub fn withdraw(rpc: &RpcClient, relayer: &Keypair, a: &WithdrawArgs) -> anyhow::Result<Signature> {
    let (pool, _bump) = pool_pda();
    let (nullifier, _nb) = nullifier_pda(&a.nullifier_hash);
    let mut data = ix_disc("withdraw").to_vec();
    data.extend_from_slice(&a.root);
    data.extend_from_slice(&a.nullifier_hash);
    data.extend_from_slice(&a.recipient_hash);
    data.extend_from_slice(&a.fee.to_le_bytes());
    data.extend_from_slice(&(a.proof.len() as u32).to_le_bytes());
    data.extend_from_slice(&a.proof);
    let ix = Instruction::new_with_bytes(
        program_id(),
        &data,
        vec![
            AccountMeta::new(pool, false),
            AccountMeta::new(nullifier, false),
            AccountMeta::new(a.recipient, false),
            AccountMeta::new(relayer.pubkey(), true),
            AccountMeta::new_readonly(solana_sdk::system_program::id(), false),
        ],
    );
    // Anti parameter-fingerprinting (#8 heuristik analyst): CU limit DIACAK per tx
    // (rentang luas; nilai seragam = fingerprint yang bisa di-cluster analyst)
    let cu = 250_000 + (rand_u64() % 150_000);
    let budget = solana_sdk::compute_budget::ComputeBudgetInstruction::set_compute_unit_limit(cu as u32);
    send(rpc, &[budget, ix], relayer, &[])
}

// entropi OS tanpa dep rand
fn rand_u64() -> u64 {
    let kp = solana_sdk::signature::Keypair::new();
    let b = kp.pubkey().to_bytes();
    u64::from_le_bytes(b[0..8].try_into().unwrap())
}
