//! Note — aset privat pengguna. `secret` + `nullifier` 32 byte entropi OS.
//! Keystore: JSON lokal (0600). Prototipe devnet; produksi = SQLCipher + Argon2id
//! (docs/04 modul desktop). Witness/secret dibuang dari memori via zeroize begitu
//! proof selesai (M5: memory-dump test).

use serde::{Deserialize, Serialize};
use solana_sdk::keccak;
use std::path::{Path, PathBuf};
use zeroize::Zeroize;

use crate::merkle::Witness;
use crate::poseidon;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Note {
    pub secret_hex: String,
    pub nullifier_hex: String,
    #[serde(default)]
    pub leaf_index: Option<u64>,
    #[serde(default)]
    pub commitment_hex: Option<String>,
    /// Signature tx deposit milik sendiri — sync via getTransaction (tanpa
    /// bergantung pada signature-index validator; pola query pun lebih privat)
    #[serde(default)]
    pub deposit_sig: Option<String>,
}

pub struct Keystore {
    pub path: PathBuf,
    pub notes: Vec<Note>,
}

impl Note {
    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    fn unhex(s: &str) -> anyhow::Result<[u8; 32]> {
        let b = hex_decode(s)?;
        anyhow::ensure!(b.len() == 32, "hex harus 64 karakter");
        let mut out = [0u8; 32];
        out.copy_from_slice(&b);
        Ok(out)
    }

    pub fn secret(&self) -> anyhow::Result<[u8; 32]> {
        Self::unhex(&self.secret_hex)
    }

    pub fn nullifier(&self) -> anyhow::Result<[u8; 32]> {
        Self::unhex(&self.nullifier_hex)
    }

    /// C = Poseidon(secret, nullifier) — field element, 32 byte LE kanonik.
    pub fn commitment(&self) -> anyhow::Result<[u8; 32]> {
        poseidon::hash2(&self.secret()?, &self.nullifier()?)
    }

    /// N = Poseidon(nullifier, leaf_index) — bind ke index (invarian docs/04).
    pub fn nullifier_hash(&self, leaf_index: u64) -> anyhow::Result<[u8; 32]> {
        poseidon::hash2(&self.nullifier()?, &poseidon::u64_to_field_le(leaf_index))
    }

    /// Note baru dengan entropi dari Keypair (CSPRNG OS — 2×32 byte).
    pub fn new_random() -> Self {
        let k1 = solana_sdk::signature::Keypair::new();
        let k2 = solana_sdk::signature::Keypair::new();
        Note {
            secret_hex: Self::hex(&k1.to_bytes()[..32]),
            nullifier_hex: Self::hex(&k2.to_bytes()[..32]),
            leaf_index: None,
            commitment_hex: None,
            deposit_sig: None,
        }
    }
}

fn hex_decode(s: &str) -> anyhow::Result<Vec<u8>> {
    let s = s.trim().trim_start_matches("0x");
    anyhow::ensure!(s.len() % 2 == 0, "hex ganjil");
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).map_err(Into::into))
        .collect()
}

impl Keystore {
    pub fn load(path: &Path) -> anyhow::Result<Self> {
        let notes = if path.exists() {
            serde_json::from_slice(&std::fs::read(path)?)?
        } else {
            Vec::new()
        };
        Ok(Self { path: path.to_path_buf(), notes })
    }

    pub fn save(&self) -> anyhow::Result<()> {
        use std::io::Write;
        let data = serde_json::to_vec_pretty(&self.notes)?;
        if let Some(dir) = self.path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let mut f = std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&self.path)?;
        f.write_all(&data)?;
        // permission 0600 (best-effort di Windows/WFS)
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&self.path, std::fs::Permissions::from_mode(0o600))?;
        }
        Ok(())
    }

    /// Simpan witness ke file sementara — pengunci #5: utamakan tmpfs RAM (/dev/shm)
    /// agar witness TIDAK pernah menyentuh SSD. Caller wajib wipe (overwrite + remove).
    pub fn write_witness_temp(w: &Witness) -> anyhow::Result<PathBuf> {
        let base = if std::path::Path::new("/dev/shm").is_dir() {
            PathBuf::from("/dev/shm") // RAM-backed (Linux/WSL)
        } else {
            std::env::temp_dir() // fallback — produksi desktop wajib mlock path
        };
        let path = base.join(format!("sp_witness_{}", std::process::id()));
        let mut buf = Vec::new();
        for e in &w.path_elements {
            buf.extend_from_slice(e);
        }
        buf.extend_from_slice(&w.path_indices);
        std::fs::write(&path, &buf)?;
        buf.zeroize();
        Ok(path)
    }

    /// Hapus file witness dengan overwrite satu pass (best-effort anti-forensik disk).
    pub fn wipe_witness_file(path: &Path) {
        let _ = std::fs::write(path, vec![0u8; 4096]);
        let _ = std::fs::remove_file(path);
    }
}

/// recipient_hash = keccak256(pubkey) direduksi ke elemen field BN254
/// (interpretasi LE integer mod p) → SELALU < p, deterministik, identik di
/// program (lib.rs::recipient_hash_from_bytes). Tanpa ini, keccak 256-bit
/// melewati p ~50% kasus → binding pw↔arg flaky (temuan debug M3d).
pub fn recipient_hash_bytes(recipient: &solana_sdk::pubkey::Pubkey) -> [u8; 32] {
    let h = keccak::hashv(&[recipient.as_ref()]).0;
    crate::poseidon::fr_to_bytes_le(crate::poseidon::bytes_le_to_fr(&h))
}
