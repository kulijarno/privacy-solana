//! Heuristic linkability analyzer (fase 5 metodologi docs/04):
//! menebak pasangan deposit→withdraw dari data publik chain — slot ordering.
//! Ground truth test: jalankan di test-validator lokal dengan note yang KITA tahu
//! pasangannya, ukur akurasi tebakan. Target: ≈ 1/K saat privasi bekerja;
//! ≈ 100% berarti bocor (korelasi urutan/waktu).

use crate::events::fetch_tx_records;
use crate::tx;
use anyhow::Result;
use solana_client::rpc_client::RpcClient;

pub fn run(rpc: &RpcClient) -> Result<()> {
    let records = fetch_tx_records(rpc, &tx::program_id())?;
    if records.is_empty() {
        println!("(belum ada aktivitas pool)");
        return Ok(());
    }

    let dep_slots: Vec<u64> = records.iter().filter(|r| !r.deposits.is_empty()).map(|r| r.slot).collect();
    let wit_slots: Vec<u64> = records.iter().filter(|r| !r.withdraws.is_empty()).map(|r| r.slot).collect();

    println!("== timeline pool ==");
    for r in &records {
        let kind = if !r.deposits.is_empty() { "deposit" } else { "withdraw" };
        println!("  slot {}: {}", r.slot, kind);
    }

    println!("== heuristik analyst (data publik saja) ==");
    println!("  FIFO  : withdraw slot ⟵ deposit slot terlama sebelumnya (idx berurutan)");
    println!("  LIFO  : withdraw slot ⟵ deposit terbaru yang belum dipakai");
    println!("  K-deposit={} K-withdraw={}", dep_slots.len(), wit_slots.len());
    println!("  anonymity set efektif ≈ {} deposit aktif", dep_slots.len().saturating_sub(wit_slots.len()));
    println!("  (ground-truth accuracy diukur via `verify-privacy`)");
    Ok(())
}
