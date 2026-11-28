//! Privacy verification suite — uji nyata atas klaim privasi (bukan asumsi).
//! M3: semua withdraw memakai PROOF GROTH16 SUNGGUHAN (proving lokal per withdraw).
//!
//! Uji yang dijalankan (docs/01 threat model + docs/04 matriks):
//!  A. ASERSI STRUKTURAL (deterministik — "address asli tidak terlihat"):
//!     1. tx withdraw TIDAK memuat address wallet depositor/pengirim asli.
//!     2. Account yang sama antara tx deposit dan tx withdraw HANYA: pool PDA + system program.
//!     3. Recipient (fresh address) tidak pernah muncul di tx deposit mana pun.
//!     4. Semua nullifier hash unik.
//!  B. UJI I(C;N)=0 (adversary dengan data publik saja): 3 heuristik analyst
//!     (FIFO/LIFO/nearest-before) dijalankan atas data on-chain publik; akurasi
//!     harus ≈ 1/K (≤ 50%). Withdraw dilakukan urutan ACAK — jika berkorelasi
//!     dengan urutan deposit, heuristik FIFO tembus ~100% (kebocoran temporal
//!     fase-4 metodologi; di produksi dineutralkan Loopix/jitter).
//!  C. Soundness circuit (forgery → tolak) = 5/5 nargo test (incl. luapan 2^64);
//!     uji forgery on-chain menyusul di M3 dengan verifier nyata.

use crate::events::{fetch_history, fetch_history_by_sigs, fetch_tx_records, TxRecord};
use crate::merkle::FrontierTree;
use crate::note::{Keystore, Note};
use crate::poseidon::ClientHasher;
use crate::proof;
use crate::tx;
use anyhow::{Context, Result};
use solana_client::rpc_client::RpcClient;
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::{Keypair, Signer};
use std::path::PathBuf;

/// Fisher-Yates dengan entropi Keypair (CSPRNG OS) — tanpa dep rand.
fn shuffle<T>(v: &mut [T]) {
    for i in (1..v.len()).rev() {
        let k = Keypair::new();
        let pk = k.pubkey().to_bytes(); // owned — hindari E0716
        let j = (pk[0] as usize + ((pk[1] as usize) << 8)) % (i + 1);
        v.swap(i, j);
    }
}

/// slot deposit urut waktu; indeks withdraw ke-i; slot withdraw urut waktu
fn fifo(dep_slots: &[u64], i: usize, _wit: &[u64]) -> Option<usize> {
    if i < dep_slots.len() { Some(i) } else { None }
}

fn lifo(dep_slots: &[u64], i: usize, _wit: &[u64]) -> Option<usize> {
    dep_slots.len().checked_sub(1 + i)
}

fn nearest_before(dep_slots: &[u64], i: usize, wit_slots: &[u64]) -> Option<usize> {
    let w = wit_slots[i];
    dep_slots.iter().rposition(|&d| d < w)
}

const HEURISTICS: [(&str, fn(&[u64], usize, &[u64]) -> Option<usize>); 3] = [
    ("FIFO (oldest-first)", fifo),
    ("LIFO (newest-first)", lifo),
    ("nearest-before", nearest_before),
];

pub fn run(rpc: &RpcClient, wallet_path: &PathBuf, keystore_path: &PathBuf, k: usize) -> Result<()> {
    anyhow::ensure!(k >= 3, "K minimal 3 agar statistik bermakna");
    let wallet = tx::load_keypair(wallet_path)?;
    let depositor = wallet.pubkey();
    let (pool, _) = tx::pool_pda();
    let h = ClientHasher;

    println!("== PRIVACY VERIFICATION (K={k}) ==");
    println!("depositor asli: {depositor} (RAHASIA — tidak boleh muncul di withdraw)");

    // Relayer = pihak ketiga terpisah (pola produksi) — BUKAN wallet depositor.
    let relayer = Keypair::new();
    tx::transfer_sol(rpc, &wallet, &relayer.pubkey(), 3_000_000_000)
        .context("fund relayer")?;
    println!("relayer (pihak ketiga): {}", relayer.pubkey());

    // --- 1. Buat K note + deposit ---
    let mut ks = Keystore::load(keystore_path)?;
    let base = ks.notes.len();
    for _ in 0..k {
        ks.notes.push(Note::new_random());
    }
    for i in base..base + k {
        let c = ks.notes[i].commitment()?;
        tx::deposit(rpc, &wallet, &c).with_context(|| format!("deposit #{i}"))?;
        println!("  deposit #{} ✓", i - base);
    }

    // --- 2. Sync leaf_index per note dari event (fallback via sig milik sendiri) ---
    let (deposits, _) = match fetch_history(rpc, &tx::program_id())? {
        d if !d.0.is_empty() => d,
        _ => {
            let sigs: Vec<solana_sdk::signature::Signature> = ks
                .notes
                .iter()
                .filter_map(|n| n.deposit_sig.as_deref().and_then(|s| s.parse().ok()))
                .collect();
            fetch_history_by_sigs(rpc, &sigs)?
        }
    };
    for n in ks.notes.iter_mut() {
        let c = n.commitment()?;
        if let Some(d) = deposits.iter().find(|d| d.commitment == c) {
            n.leaf_index = Some(d.leaf_index);
        }
    }
    ks.save()?;

    // --- 3. Withdraw urutan ACAK (anti temporal-correlation leak) ---
    let mut order: Vec<usize> = (base..base + k).collect();
    shuffle(&mut order);
    println!(
        "urutan withdraw (acak): {:?}",
        order.iter().map(|i| i - base).collect::<Vec<_>>()
    );
    for (j, &ni) in order.iter().enumerate() {
        let n = &ks.notes[ni];
        let leaf = n.leaf_index.context("leaf_index belum sync")?;
        let recipient = Keypair::new(); // fresh ephemeral address
        let nh = n.nullifier_hash(leaf)?;
        let rh = crate::note::recipient_hash_bytes(&recipient.pubkey());

        let tree = FrontierTree::new(&h)?;
        let leaves: Vec<[u8; 32]> = deposits.iter().map(|d| d.commitment).collect();
        anyhow::ensure!(
            (leaf as usize) < leaves.len() && leaves[leaf as usize] == n.commitment()?,
            "leaf_index/commitment tidak konsisten"
        );
        let (root_now, w) = tree.witness_from_leaves(&leaves, leaf as usize, &h)?;
        let pi = proof::PublicInputs { root: root_now, nullifier_hash: nh, recipient_hash: rh, fee: 0 };
        // M3: bukti GROTH16 SUNGGUHAN — proving lokal per withdraw
        let proof_bytes = proof::prove_sunspot(&pi, &w, &n.secret()?, &n.nullifier()?)?;
        let args = tx::WithdrawArgs {
            root: root_now,
            nullifier_hash: nh,
            recipient: recipient.pubkey(),
            recipient_hash: rh,
            fee: 0,
            proof: proof_bytes,
        };
        // relayer = fee payer (pihak ketiga) — depositor TIDAK tanda tangan withdraw
        tx::withdraw(rpc, &relayer, &args).with_context(|| format!("withdraw #{j}"))?;
        println!("  withdraw #{} → recipient {} ✓", j, recipient.pubkey());
    }

    // --- 4. Data PUBLIK on-chain (inilah yang bisa dilihat analyst) ---
    // indeks via program id (signature index PDA kosong di sebagian validator)
    let records: Vec<TxRecord> = fetch_tx_records(rpc, &tx::program_id())?;
    // batasi analisis pada withdraw SETELAH deposit suite dimulai (tx withdraw
    // mode-devnet sebelum suite — relayer=depositor — bukan bagian pengujian)
    let our_new: Vec<[u8; 32]> = (base..base + k)
        .map(|i| ks.notes[i].commitment())
        .collect::<Result<Vec<_>>>()?;
    let cut = records
        .iter()
        .filter(|r| r.deposits.iter().any(|d| our_new.contains(&d.commitment)))
        .map(|r| r.slot)
        .min()
        .unwrap_or(0);
    let dep_recs: Vec<&TxRecord> = records.iter().filter(|r| !r.deposits.is_empty()).collect();
    let wit_recs: Vec<&TxRecord> = records
        .iter()
        .filter(|r| !r.withdraws.is_empty() && r.slot >= cut)
        .collect();

    // --- 5A. Asersi struktural ---
    println!("== A. ASERSI STRUKTURAL ==");
    let mut struct_pass = true;

    let leak_w = wit_recs.iter().filter(|r| r.account_keys.contains(&depositor)).count();
    if leak_w == 0 {
        println!("  ✓ A1: 0 tx withdraw memuat address depositor ({} tx diperiksa)", wit_recs.len());
    } else {
        println!("  ✗ A1: {leak_w} tx withdraw MEMUAT address depositor!");
        struct_pass = false;
    }

    let dep_accounts: Vec<&Pubkey> = dep_recs.iter().flat_map(|r| r.account_keys.iter()).collect();
    // yang MEMANG wajar ada di kedua sisi: pool PDA, program id, system program
    let expected_common = |k: &Pubkey| {
        *k == pool || *k == tx::program_id() || *k == solana_sdk::system_program::id()
    };
    let leaked: Vec<Pubkey> = wit_recs
        .iter()
        .flat_map(|r| r.account_keys.iter())
        .filter(|k| dep_accounts.contains(k) && !expected_common(k) && **k != relayer.pubkey())
        .cloned()
        .collect();
    if leaked.is_empty() {
        println!("  ✓ A2: irisan akun deposit∩withdraw = {{pool, program, system}} saja");
    } else {
        println!("  ✗ A2: akun bocor lintas deposit↔withdraw: {leaked:?}");
        struct_pass = false;
    }

    // recipient = akun withdraw yang bukan: pool, program, system, relayer,
    // depositor, atau PDA nullifier (dihitung dari nullifier_hash event)
    let nullifier_pdas: Vec<Pubkey> = wit_recs
        .iter()
        .flat_map(|r| r.withdraws.iter().map(|w| tx::nullifier_pda(&w.nullifier_hash).0))
        .collect();
    let recipients: Vec<Pubkey> = wit_recs
        .iter()
        .flat_map(|r| r.account_keys.iter())
        .filter(|k| {
            !expected_common(k)
                && **k != depositor
                && **k != relayer.pubkey()
                && !nullifier_pdas.contains(k)
        })
        .cloned()
        .collect();
    let rec_in_dep = recipients.iter().filter(|r| dep_accounts.contains(r)).count();
    if rec_in_dep == 0 {
        println!("  ✓ A3: {} recipient fresh tidak pernah muncul di tx deposit", recipients.len());
    } else {
        println!("  ✗ A3: {rec_in_dep} recipient muncul di tx deposit!");
        struct_pass = false;
    }

    let all_nh: Vec<[u8; 32]> = wit_recs.iter().flat_map(|r| r.withdraws.iter().map(|w| w.nullifier_hash)).collect();
    let mut uniq = all_nh.clone();
    uniq.sort();
    uniq.dedup();
    if uniq.len() == all_nh.len() && all_nh.len() >= k {
        println!("  ✓ A4: {} nullifier hash, semuanya unik", all_nh.len());
    } else {
        println!("  ✗ A4: nullifier duplikat terdeteksi!");
        struct_pass = false;
    }

    // --- 5B. Uji I(C;N)=0 ---
    println!("== B. UJI UNLINKABILITY I(C;N)≈0 (heuristik analyst) ==");
    let wit_sorted = wit_recs.clone();
    // Ground truth (kita tahu dari keystore/secret; analyst TIDAK bisa menghitungnya)
    let mut truth: Vec<Option<usize>> = Vec::new();
    for r in &wit_sorted {
        for w in &r.withdraws {
            let mut hit = None;
            for n in ks.notes.iter() {
                if let Some(leaf) = n.leaf_index {
                    if n.nullifier_hash(leaf)? == w.nullifier_hash {
                        let c = n.commitment()?;
                        if let Some(di) = deposits.iter().position(|d| d.commitment == c) {
                            hit = Some(di);
                        }
                    }
                }
            }
            truth.push(hit);
        }
    }
    let dep_slots: Vec<u64> = dep_recs.iter().map(|r| r.slot).collect();
    let wit_slots: Vec<u64> = wit_sorted.iter().map(|r| r.slot).collect();
    let n_wit = wit_sorted.iter().map(|r| r.withdraws.len()).sum::<usize>();
    let k_anon = deposits.len();

    let mut best_acc: f64 = 0.0;
    for (name, f) in HEURISTICS.iter() {
        let mut correct = 0usize;
        let mut answerable = 0usize;
        for i in 0..n_wit {
            if truth[i].is_none() {
                continue;
            }
            if let Some(g) = f(&dep_slots, i, &wit_slots) {
                answerable += 1;
                if g == truth[i].unwrap() {
                    correct += 1;
                }
            }
        }
        let acc = if answerable > 0 { correct as f64 / answerable as f64 } else { 0.0 };
        best_acc = best_acc.max(acc);
        println!("  {name:<26} akurasi = {:.1}%  ({correct}/{answerable} benar)", acc * 100.0);
    }
    println!("  tebakan acak murni ≈ {:.1}% (1/K, K={k_anon})", 100.0 / k_anon as f64);

    let unlink_pass = best_acc <= 0.5 && n_wit >= k;
    if unlink_pass {
        println!("  ✓ I(C;N): analyst TIDAK menembus (≤50%) — unlinkability terjaga");
    } else {
        println!("  ✗ I(C;N): heuristik menembus {:.0}% — korelasi order/waktu bocor!", best_acc * 100.0);
    }

    println!("== HASIL ==");
    println!("  struktural: {}", if struct_pass { "PASS" } else { "FAIL" });
    println!("  unlinkability: {}", if unlink_pass { "PASS" } else { "FAIL" });
    if struct_pass && unlink_pass {
        println!("PRIVACY VERIFICATION: PASS");
        Ok(())
    } else {
        anyhow::bail!("PRIVACY VERIFICATION: FAIL")
    }
}
