//! CLI client — shielded pool devnet prototype.
//!
//! Alur E2E: initialize → new-note → deposit → sync → withdraw (relayer = fee payer).
//! Semua proving lokal (docs/02). Keystore JSON 0600 (prototipe; produksi SQLCipher).

mod analyze;
mod events;
mod merkle;
mod note;
mod poseidon;
mod proof;
mod tx;
mod verify;

use anyhow::{Context, Result};
use clap::{Parser, Subcommand};
use solana_client::rpc_client::RpcClient;
use solana_sdk::pubkey::Pubkey;
use std::path::PathBuf;

#[derive(Parser)]
#[command(name = "spc", about = "Shielded pool client (devnet prototype)")]
struct Cli {
    /// URL RPC (default: lokal test-validator)
    #[arg(long, default_value = "http://127.0.0.1:8899")]
    rpc: String,
    /// Path keystore note JSON
    #[arg(long, default_value = "keystore/notes.json")]
    keystore: PathBuf,
    /// Path keypair wallet (fee payer/depositor)
    #[arg(long, default_value = "~/.config/solana/devnet.json")]
    wallet: PathBuf,
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Initialize pool PDA (hitung zero-chain + root awal).
    Initialize,
    /// Generate note baru (secret + nullifier acak) dan simpan ke keystore.
    NewNote,
    /// Tampilkan semua note + status (terdeposit? terpakai?).
    Notes,
    /// Deposit note: transfer 1 SOL + deposit(commitment). --note = index note di keystore.
    Deposit {
        #[arg(long)]
        note: usize,
    },
    /// Rekonstruksi tree dari event on-chain; assign leaf_index ke note milik kita.
    Sync,
    /// Withdraw note → recipient (fresh address), relayer bayar fee. --no-proof utk stub M2.
    Withdraw {
        #[arg(long)]
        note: usize,
        #[arg(long)]
        recipient: String,
        #[arg(long, default_value = "0")]
        fee: u64,
        #[arg(long)]
        no_proof: bool,
        /// Uji negatif M3d: rusak satu byte proof → program WAJIB menolak
        #[arg(long)]
        corrupt_proof: bool,
        /// Kirim root PALSU (bukan dari root history) — WAJIB ditolak StaleRoot
        #[arg(long)]
        fake_root: bool,
        /// Naive tamper: ganti recipient pubkey TANPA mengganti recipient_hash (WAJIB ditolak RecipientMismatch)
        #[arg(long)]
        tamper_recipient: Option<String>,
        /// Smart tamper: ganti recipient + recompute hash-nya — WAJIB ditolak PiMismatch (binding pw↔args)
        #[arg(long)]
        tamper_recipient_smart: Option<String>,
        /// Blind-relayer path: build the proof locally, write a bundle (public inputs + proof, no secrets) to this file, and do NOT submit.
        #[arg(long)]
        prove_out: Option<PathBuf>,
    },
    /// Blind relay: submit a pre-built bundle (from `withdraw --prove-out`). Needs no note secrets; relayer is fee payer.
    Relay {
        #[arg(long)]
        bundle: PathBuf,
    },
    /// Nilai kasus uji konsisten (Prover.toml) — bukti kompat klien↔circuit Poseidon.
    Probe,
    /// Cetak commitment hex sebuah note (untuk deposit browser-signed)
    NoteCommit {
        #[arg(long)]
        note: usize,
    },
    /// Analisis linkability heuristik atas riwayat pool (docs/04 matriks uji).
    Analyze,
    /// Suite verifikasi privasi penuh: K deposit → withdraw acak → asersi
    /// struktural (address asli tak terlihat) + uji unlinkability I(C;N).
    VerifyPrivacy {
        #[arg(long, default_value_t = 8)]
        k: usize,
    },
}

fn expand_tilde(p: &PathBuf) -> PathBuf {
    let s = p.to_string_lossy().to_string();
    if let Some(rest) = s.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(rest);
        }
    }
    p.clone()
}

fn lamports(rpc: &RpcClient, pk: &Pubkey) -> Result<u64> {
    Ok(rpc.get_balance(pk)?)
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let rpc = RpcClient::new_with_commitment(cli.rpc.clone(), solana_sdk::commitment_config::CommitmentConfig::confirmed());
    let keystore_path = expand_tilde(&cli.keystore);
    let wallet_path = expand_tilde(&cli.wallet);

    match cli.cmd {
        Cmd::NoteCommit { note } => {
            let ks = note::Keystore::load(&keystore_path)?;
            let n = ks.notes.get(note).context("note tidak ada")?;
            let c = n.commitment()?;
            println!("{}", hex::encode(c));
        }
        Cmd::Initialize => {
            let wallet = tx::load_keypair(&wallet_path)?;
            let sig = tx::initialize(&rpc, &wallet)?;
            println!("✓ pool initialized: {sig}");
        }
        Cmd::NewNote => {
            let mut ks = note::Keystore::load(&keystore_path)?;
            let mut n = note::Note::new_random();
            let c = n.commitment()?;
            println!("note #{} dibuat", ks.notes.len());
            println!("  commitment: 0x{}", hex::encode(c));
            n.commitment_hex = Some(hex::encode(c));
            ks.notes.push(n);
            ks.save()?;
        }
        Cmd::Notes => {
            let ks = note::Keystore::load(&keystore_path)?;
            if ks.notes.is_empty() {
                println!("(keystore kosong)");
            }
            for (i, n) in ks.notes.iter().enumerate() {
                let c = n.commitment()?;
                println!(
                    "#{} idx={:?} commitment=0x{}",
                    i,
                    n.leaf_index,
                    hex::encode(c)
                );
            }
        }
        Cmd::Deposit { note } => {
            let mut ks = note::Keystore::load(&keystore_path)?;
            let n = ks.notes.get(note).context("note tidak ada")?.clone();
            let c = n.commitment()?;
            let wallet = tx::load_keypair(&wallet_path)?;
            println!("deposit note #{note} → 1 SOL, commitment 0x{}…", hex::encode(&c[..4]));
            let sig = tx::deposit(&rpc, &wallet, &c)?;
            println!("✓ deposit: {sig}");
            ks.notes[note].deposit_sig = Some(sig.to_string());
            ks.save()?;
        }
        Cmd::Sync => {
            let mut ks = note::Keystore::load(&keystore_path)?;
            let prog = tx::program_id();
            println!("sync: index by program id = {prog}");
            let records = events::fetch_tx_records(&rpc, &prog)?;
            println!("{} tx program terindeks", records.len());
            let (deposits, _) = if records.is_empty() {
                // fallback: fetch via signature deposit milik sendiri
                let sigs: Vec<solana_sdk::signature::Signature> = ks
                    .notes
                    .iter()
                    .filter_map(|n| n.deposit_sig.as_deref().and_then(|s| s.parse().ok()))
                    .collect();
                println!("  (fallback) fetch {} signature milik klien", sigs.len());
                events::fetch_history_by_sigs(&rpc, &sigs)?
            } else {
                events::fetch_history(&rpc, &prog)?
            };
            println!("{} deposit on-chain", deposits.len());
            for n in ks.notes.iter_mut() {
                let c = n.commitment()?;
                if let Some(d) = deposits.iter().find(|d| d.commitment == c) {
                    n.leaf_index = Some(d.leaf_index);
                    println!("note 0x{}… → leaf_index {}", hex::encode(&c[..4]), d.leaf_index);
                }
            }
            ks.save()?;
        }
        Cmd::Withdraw { note, recipient, fee, no_proof, corrupt_proof, fake_root, tamper_recipient, tamper_recipient_smart, prove_out } => {
            let ks = note::Keystore::load(&keystore_path)?;
            let n = ks.notes.get(note).context("note tidak ada")?.clone();
            let leaf_index = n.leaf_index.context("note belum ter-deposit / belum Sync")?;
            let recipient_pk: Pubkey = recipient.parse().context("recipient pubkey invalid")?;
            let relayer = tx::load_keypair(&wallet_path)?;

            // 1. Rekonstruksi daftar leaf dari SEMUA deposit on-chain (urutan = leaf_index)
            let prog = tx::program_id();
            let (deposits, _) = events::fetch_history(&rpc, &prog)?;
            let h = poseidon::ClientHasher;
            let leaves: Vec<[u8; 32]> = deposits.iter().map(|d| d.commitment).collect();
            let tree = merkle::FrontierTree::new(&h)?;
            anyhow::ensure!(
                leaf_index < leaves.len().try_into().unwrap_or(u64::MAX),
                "leaf_index melebihi jumlah deposit on-chain"
            );
            anyhow::ensure!(
                leaves[leaf_index as usize] == n.commitment()?,
                "leaf_index tidak cocok dengan commitment"
            );
            // witness dihitung terhadap STATE FINAL (bug stale-witness sudah diperbaiki)
            let (root_now, w) = tree.witness_from_leaves(&leaves, leaf_index as usize, &h)?;

            // 2. Public inputs
            let nullifier_hash = n.nullifier_hash(leaf_index)?;
            let recipient_hash = note::recipient_hash_bytes(&recipient_pk);
            let pi = proof::PublicInputs { root: root_now, nullifier_hash, recipient_hash, fee };

            // 3. Proof (M2 stub / M3 sunspot) — witness dibuang setelah ini
            let mut packed = if no_proof {
                proof::prove_stub()?
            } else {
                proof::prove_sunspot(&pi, &w, &n.secret()?, &n.nullifier()?)?
            };
            if corrupt_proof && packed.len() > 128 {
                // uji negatif: rusak satu byte di AREA PROOF (bukan pw)
                packed[4 + 100] ^= 0x01;
                println!("⚠ proof dikorupsi byte ke-100 (uji negatif M3d)");
            }
            drop(w); // zeroize file-level menyusul di M5
            if let Some(out) = &prove_out {
                let b = serde_json::json!({
                    "root": hex::encode(root_now), "nullifier_hash": hex::encode(nullifier_hash),
                    "recipient": recipient_pk.to_string(), "recipient_hash": hex::encode(recipient_hash),
                    "fee": fee, "proof": hex::encode(&packed),
                });
                std::fs::write(out, serde_json::to_vec(&b)?)?;
                println!("bundle written (public inputs + proof only, no secrets): {}", out.display());
                return Ok(());
            }

            // 4. Kirim tx (relayer = fee payer; recipient fresh address)
            let args_root = if fake_root {
                let mut r = [0xffu8; 32]; r[0] = 0x5a; // root palsu — tidak ada di history
                println!("⚠ fake root dikirim (uji negatif)");
                r
            } else { root_now };
            let mut args = tx::WithdrawArgs { root: args_root, nullifier_hash, recipient: recipient_pk, recipient_hash, fee, proof: packed };
            if let Some(y) = &tamper_recipient {
                let yp: Pubkey = y.parse().context("tamper pubkey invalid")?;
                args.recipient = yp; // hash TIDAK diganti → naive tamper
                println!("⚠ NAIVE tamper: recipient → {yp}, recipient_hash lama dipertahankan");
            }
            if let Some(y) = &tamper_recipient_smart {
                let yp: Pubkey = y.parse().context("tamper pubkey invalid")?;
                args.recipient = yp;
                args.recipient_hash = note::recipient_hash_bytes(&yp); // hash ikut diganti → smart
                println!("⚠ SMART tamper: recipient + hash → {yp} (menguji binding pw↔args)");
            }
            let sig = tx::withdraw(&rpc, &relayer, &args)?;
            println!("✓ withdraw: {sig}");
            println!("  recipient: {recipient_pk} (saldo sebelum: {} lamports)", lamports(&rpc, &recipient_pk)?);
        }
        Cmd::Relay { bundle } => {
            let relayer = tx::load_keypair(&wallet_path)?;
            let v: serde_json::Value = serde_json::from_slice(&std::fs::read(&bundle)?)?;
            let h32 = |k: &str| -> Result<[u8; 32]> {
                let b = hex::decode(v[k].as_str().context("missing field")?)?;
                b.try_into().map_err(|_| anyhow::anyhow!("bad length for {k}"))
            };
            let recipient_pk: Pubkey = v["recipient"].as_str().context("recipient")?.parse()?;
            let recipient_hash = h32("recipient_hash")?;
            anyhow::ensure!(recipient_hash == note::recipient_hash_bytes(&recipient_pk), "recipient_hash does not match recipient");
            let args = tx::WithdrawArgs {
                root: h32("root")?, nullifier_hash: h32("nullifier_hash")?, recipient: recipient_pk, recipient_hash,
                fee: v["fee"].as_u64().context("fee")?, proof: hex::decode(v["proof"].as_str().context("proof")?)?,
            };
            let sig = tx::withdraw(&rpc, &relayer, &args)?;
            println!("✓ withdraw: {sig}");
        }
        Cmd::Probe => {
            let p = poseidon::probe_case()?;
            println!("secret = \"{}\"", p.secret);
            println!("nullifier = \"{}\"", p.nullifier);
            println!("root = \"{}\"", p.root);
            println!("nullifier_hash = \"{}\"", p.nullifier_hash);
            println!("recipient_hash = \"1\"");
            println!("fee = \"0\"");
            println!(
                "path_elements = [{}]",
                p.path_elements.iter().map(|e| format!("\"{e}\"")).collect::<Vec<_>>().join(", ")
            );
            println!(
                "path_indices = [{}]",
                p.path_indices.iter().map(|b| b.to_string()).collect::<Vec<_>>().join(", ")
            );
        }
        Cmd::Analyze => {
            analyze::run(&rpc)?;
        }
        Cmd::VerifyPrivacy { k } => {
            verify::run(&rpc, &wallet_path, &keystore_path, k)?;
        }
    }
    Ok(())
}
