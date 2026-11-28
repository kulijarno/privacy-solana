//! Poseidon_2 (BN254) di sisi klien — HARUS identik dengan:
//! - circuit Noir (noir-lang/poseidon v0.4.0, `poseidon::poseidon::bn254::hash_2`)
//! - syscall `solana-poseidon` di program (Parameters::Bn254X5, Endianness::LittleEndian)
//!
//! KONVENSI FIELD (krusial): input byte mentah (secret/nullifier 32 byte acak) adalah
//! entropi, BUKAN elemen field — elemen field = integer LE mod p (`from_le_bytes_mod_order`).
//! Nilai field ter-reduksi inilah yang masuk ke witness circuit, sehingga klien dan
//! circuit mem-hash nilai yang identik. Output di-serialize 32 byte LE.
//! Compat test: zeros-chain dibandingkan dengan `pool.zeros` on-chain (deposit pertama).

use ark_bn254::Fr;
use ark_ff::{BigInteger, PrimeField};
use light_poseidon::{Poseidon, PoseidonHasher};

use crate::merkle::Poseidon2;

pub fn bytes_le_to_fr(bytes: &[u8; 32]) -> Fr {
    Fr::from_le_bytes_mod_order(bytes)
}

pub fn fr_to_bytes_le(f: Fr) -> [u8; 32] {
    let b = f.into_bigint().to_bytes_le();
    let mut out = [0u8; 32];
    out.copy_from_slice(&b[..32]);
    out
}

/// Poseidon hash 2 input atas elemen field ter-reduksi.
pub fn hash2(a: &[u8; 32], b: &[u8; 32]) -> anyhow::Result<[u8; 32]> {
    let mut poseidon = Poseidon::<Fr>::new_circom(2)
        .map_err(|e| anyhow::anyhow!("poseidon init: {e}"))?;
    let out = poseidon
        .hash(&[bytes_le_to_fr(a), bytes_le_to_fr(b)])
        .map_err(|e| anyhow::anyhow!("poseidon hash: {e}"))?;
    Ok(fr_to_bytes_le(out))
}

/// leaf_index (u64) → 32 byte LE kanonik sebagai elemen field.
pub fn u64_to_field_le(v: u64) -> [u8; 32] {
    let mut b = [0u8; 32];
    b[..8].copy_from_slice(&v.to_le_bytes());
    b
}

/// Elemen field → string desimal (format Prover.toml Noir).
pub fn fr_to_decimal(f: Fr) -> String {
    f.into_bigint().to_string()
}

/// Nilai kasus uji konsisten untuk Prover.toml — dengan Poseidon KLIEN.
/// Jika `nargo execute` menerima nilai ini, kompat klien↔circuit terbukti.
pub struct Probe {
    pub secret: String,
    pub nullifier: String,
    pub commitment: String,
    pub root: String,
    pub nullifier_hash: String,
    pub path_elements: Vec<String>,
    pub path_indices: Vec<bool>,
}

pub fn probe_case() -> anyhow::Result<Probe> {
    // secret=12345, nullifier=67890; path[0]=999 idx[0]=true (leaf_index=1), sibling lain nol
    let s = u64_to_field_le(12345);
    let n = u64_to_field_le(67890);
    let commitment = hash2(&s, &n)?;
    let mut path_elements = vec![[0u8; 32]; 16];
    let mut path_indices = vec![false; 16];
    path_elements[0] = u64_to_field_le(999);
    path_indices[0] = true;
    // root dihitung dengan logika yang sama persis dengan circuit
    let mut root = hash2(&path_elements[0], &commitment)?; // idx=1: kiri=sibling
    for _ in 1..16 {
        root = hash2(&root, &[0u8; 32])?; // idx=0: kiri=node, kanan=sibling
    }
    let leaf_index = u64_to_field_le(1);
    let nullifier_hash = hash2(&n, &leaf_index)?;
    Ok(Probe {
        secret: fr_to_decimal(bytes_le_to_fr(&s)),
        nullifier: fr_to_decimal(bytes_le_to_fr(&n)),
        commitment: fr_to_decimal(bytes_le_to_fr(&commitment)),
        root: fr_to_decimal(bytes_le_to_fr(&root)),
        nullifier_hash: fr_to_decimal(bytes_le_to_fr(&nullifier_hash)),
        path_elements: path_elements
            .iter()
            .map(|e| fr_to_decimal(bytes_le_to_fr(e)))
            .collect(),
        path_indices,
    })
}

/// Implementasi trait tree (client-side witness) atas hash2 sungguhan.
pub struct ClientHasher;

impl Poseidon2 for ClientHasher {
    fn hash2(&self, a: &[u8; 32], b: &[u8; 32]) -> anyhow::Result<[u8; 32]> {
        hash2(a, b)
    }
}
