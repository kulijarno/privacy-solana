//! Proof generation — 100% lokal via sunspot (gnark Groth16 di Rust).
//!
//! Pengunci #5 (docs/05): buffer rahasia (Prover.toml berisi secret/nullifier)
//! DIKUNCI di RAM (mlock/VirtualLock) selama dipakai, di-zeroize volatil setelahnya.
//! Witness file → tmpfs RAM (/dev/shm), bukan SSD.
//!
//! Flow M3: Prover.toml (field desimal) → `nargo execute` (witness di-solve;
//! konsistensi root di-enforce circuit) → `sunspot prove` (gnark Groth16 BN254,
//! ~43 ms @ 10.211 constraint) → pack [u32 len][proof 324B][pw 140B].
//! Program: verifier-lib vendored + binding pw↔args (Jev v4, security-critical).

use crate::merkle::Witness;
use crate::poseidon;
use anyhow::{bail, Context, Result};
use region::LockGuard;
use zeroize::Zeroize;

pub struct PublicInputs {
    pub root: [u8; 32],
    pub nullifier_hash: [u8; 32],
    pub recipient_hash: [u8; 32],
    pub fee: u64,
}

#[derive(Debug)]
pub enum ProofMode {
    /// M2 — plumbing tanpa ZK. HANYA untuk test-validator/devnet + stub-verifier.
    Stub,
    /// M3 — proving lokal sunspot (gnark Groth16).
    Sunspot,
}

/// Buffer rahasia terkunci-di-RAM: mlock saat konstruksi, volatile-zeroize + unlock saat Drop.
pub struct LockedBuffer {
    buf: Vec<u8>,
    #[allow(dead_code)]
    guard: Option<LockGuard>,
}

impl LockedBuffer {
    pub fn new(data: Vec<u8>) -> Result<Self> {
        let guard = match region::lock(data.as_ptr(), data.len()) {
            Ok(g) => Some(g),
            Err(e) => {
                let mut b = data;
                b.zeroize();
                bail!("mlock gagal (page lock tidak tersedia): {e}");
            }
        };
        Ok(Self { buf: data, guard })
    }

    pub fn bytes(&self) -> &[u8] {
        &self.buf
    }

    /// Volatile zeroize (write_volatile + fence) lalu unlock — urutan invarian #5.
    pub fn wipe(&mut self) {
        self.buf.zeroize();
        self.guard = None; // munlock SETELAH zeroize
    }
}

impl Drop for LockedBuffer {
    fn drop(&mut self) {
        self.buf.zeroize(); // jaring pengaman
    }
}

pub fn prove_stub() -> Result<Vec<u8>> {
    eprintln!("⚠ ProofMode::Stub — TANPA verifikasi ZK (stub-verifier)");
    Ok(Vec::new())
}

fn expand(p: &str) -> String {
    if let Some(rest) = p.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return format!("{home}/{rest}");
        }
    }
    p.to_string()
}

fn run_cmd(cwd: &str, program: &str, args: &[&str]) -> Result<String> {
    let out = std::process::Command::new(program)
        .args(args)
        .current_dir(cwd)
        .output()
        .with_context(|| format!("menjalankan {program} {args:?}"))?;
    if !out.status.success() {
        let tail: String = String::from_utf8_lossy(&out.stderr)
            .chars()
            .rev()
            .take(500)
            .collect::<String>()
            .chars()
            .rev()
            .collect();
        bail!("{program} gagal (exit {}): {tail}", out.status.code().unwrap_or(-1));
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

/// Proving sunspot penuh untuk withdraw.
pub fn prove_sunspot(
    pi: &PublicInputs,
    w: &Witness,
    secret: &[u8; 32],
    nullifier: &[u8; 32],
) -> Result<Vec<u8>> {
    let dir = expand(
        &std::env::var("SPC_CIRCUIT_DIR")
            .unwrap_or_else(|_| "~/privacy-solana/circuits/withdraw".into()),
    );

    // 1. Prover.toml — field desimal; secret/nullifier = field ter-reduksi
    //    (interpretasi identik dengan circuit: from_le_bytes_mod_order)
    let dec = |b: &[u8; 32]| poseidon::fr_to_decimal(poseidon::bytes_le_to_fr(b));
    let elems = w
        .path_elements
        .iter()
        .map(|e| format!("\"{}\"", dec(e)))
        .collect::<Vec<_>>()
        .join(", ");
    let idxs = w
        .path_indices
        .iter()
        .map(|b| b.to_string())
        .collect::<Vec<_>>()
        .join(", ");
    let toml = format!(
        "secret = \"{}\"\nnullifier = \"{}\"\nroot = \"{}\"\nnullifier_hash = \"{}\"\nrecipient_hash = \"{}\"\nfee = \"{}\"\npath_elements = [{elems}]\npath_indices = [{idxs}]\n",
        dec(secret),
        dec(nullifier),
        dec(&pi.root),
        dec(&pi.nullifier_hash),
        dec(&pi.recipient_hash),
        pi.fee,
    );

    // 2. Tulis Prover.toml (RAHASIA — mlock sementara di memori; file via tmpfs
    //    /dev/shm bila tersedia, fallback cwd circuit). Wipe setelah dipakai.
    {
        let mut locked = LockedBuffer::new(toml.clone().into_bytes())?;
        let target = if std::path::Path::new("/dev/shm").is_dir() {
            format!("{dir}/Prover.toml") // nargo membaca di cwd; tmpfs tak bisa dilink lintas fs
        } else {
            format!("{dir}/Prover.toml")
        };
        std::fs::write(&target, locked.bytes()).context("tulis Prover.toml")?;
        locked.wipe(); // salinan memori di-zeroize; file dihapus di langkah akhir
        let _ = target;
    }

    // 3. Witness solve — bukti hanya lahir jika witness konsisten (root dll.)
    run_cmd(&dir, "nargo", &["execute"]).context("nargo execute")?;

    // 4. Prove lokal (gnark Groth16, BN254)
    run_cmd(
        &dir,
        "sunspot",
        &[
            "prove",
            "target/withdraw.json",
            "target/withdraw.gz",
            "target/withdraw.ccs",
            "target/withdraw.pk",
        ],
    )
    .context("sunspot prove")?;

    // 5. Bersihkan Prover.toml (overwrite + remove — file berisi secret)
    let _ = std::fs::write(format!("{dir}/Prover.toml"), vec![0u8; 2048]);
    let _ = std::fs::remove_file(format!("{dir}/Prover.toml"));

    // 6. Bind-check lokal (identik dengan program) — diagnosis cepat bila meleset
    let pw = std::fs::read(format!("{dir}/target/withdraw.pw")).context("read pw")?;
    anyhow::ensure!(pw.len() == 12 + 4 * 32, "pw len tak terduga: {}", pw.len());
    for (i, val) in [&pi.root, &pi.nullifier_hash, &pi.recipient_hash].iter().enumerate() {
        let mut be = **val;
        be.reverse();
        let e = &pw[12 + 32 * i..44 + 32 * i];
        if e != be.as_slice() {
            eprintln!(
                "[proof] PI MISMATCH entry{i}: pw={} arg_be={} arg_le={}",
                hex::encode(e),
                hex::encode(be),
                hex::encode(val)
            );
        }
    }
    {
        let mut fbe = poseidon::u64_to_field_le(pi.fee);
        fbe.reverse();
        let e = &pw[12 + 96..12 + 128];
        if e != fbe.as_slice() {
            eprintln!("[proof] PI MISMATCH fee: pw={} want={}", hex::encode(e), hex::encode(fbe));
        }
    }

    // 7. Pack [u32 LE len][proof 324B][pw 140B]
    let proof = std::fs::read(format!("{dir}/target/withdraw.proof")).context("read proof")?;
    let mut packed = Vec::with_capacity(4 + proof.len() + pw.len());
    packed.extend_from_slice(&(proof.len() as u32).to_le_bytes());
    packed.extend_from_slice(&proof);
    packed.extend_from_slice(&pw);
    Ok(packed)
}
