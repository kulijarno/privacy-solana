//! Ambil event + account list per transaksi pool (Anchor `emit!` → log "Program data: <b64>")
//! dan parse manual (tanpa IDL) via discriminator sha256("event:<Name>")[:8] + borsh.

use anyhow::Context;
use base64::Engine;
use sha2::{Digest, Sha256};
use solana_client::rpc_client::RpcClient;
use solana_client::rpc_config::RpcTransactionConfig;
use solana_sdk::commitment_config::CommitmentConfig;
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::Signature;

// default commitment getTransaction/getSignaturesForAddress = FINALIZED;
// di single-node validator finalisasi telat 1–2 slot → pakai CONFIRMED eksplisit
const TX_CONF: RpcTransactionConfig = RpcTransactionConfig {
    encoding: Some(solana_transaction_status::UiTransactionEncoding::JsonParsed),
    commitment: Some(CommitmentConfig::confirmed()),
    max_supported_transaction_version: Some(0),
};

#[derive(Clone, Debug)]
pub struct DepositEv {
    pub commitment: [u8; 32],
    pub leaf_index: u64,
}

#[derive(Clone, Debug)]
pub struct WithdrawEv {
    pub nullifier_hash: [u8; 32],
    pub fee: u64,
}

/// Satu transaksi pool: slot + seluruh account key + event di dalamnya.
#[derive(Clone, Debug)]
pub struct TxRecord {
    pub slot: u64,
    pub account_keys: Vec<Pubkey>,
    pub deposits: Vec<DepositEv>,
    pub withdraws: Vec<WithdrawEv>,
}

fn event_discriminator(name: &str) -> [u8; 8] {
    let h = Sha256::digest(format!("event:{name}").as_bytes());
    h[..8].try_into().unwrap()
}

fn parse_events_from_logs(logs: &[String], deposits: &mut Vec<DepositEv>, withdraws: &mut Vec<WithdrawEv>) {
    let dep_disc = event_discriminator("DepositEvent");
    let wit_disc = event_discriminator("WithdrawEvent");
    for line in logs {
        let Some(b64) = line.strip_prefix("Program data: ") else { continue };
        let Ok(raw) = base64::engine::general_purpose::STANDARD.decode(b64.trim()) else { continue };
        if raw.len() < 8 {
            continue;
        }
        let (disc, payload) = raw.split_at(8);
        if disc == dep_disc && payload.len() == 40 {
            let mut c = [0u8; 32];
            c.copy_from_slice(&payload[..32]);
            let idx = u64::from_le_bytes(payload[32..40].try_into().unwrap());
            deposits.push(DepositEv { commitment: c, leaf_index: idx });
        } else if disc == wit_disc && payload.len() == 40 {
            let mut n = [0u8; 32];
            n.copy_from_slice(&payload[..32]);
            let fee = u64::from_le_bytes(payload[32..40].try_into().unwrap());
            withdraws.push(WithdrawEv { nullifier_hash: n, fee });
        }
    }
}

/// Semua transaksi pool, urut WAKTU (lama → baru).
pub fn fetch_tx_records(rpc: &RpcClient, pool: &Pubkey) -> anyhow::Result<Vec<TxRecord>> {
    let sigs = rpc
        .get_signatures_for_address_with_config(
            pool,
            solana_client::rpc_client::GetConfirmedSignaturesForAddress2Config {
                before: None,
                until: None,
                limit: None,
                commitment: Some(CommitmentConfig::confirmed()),
            },
        )
        .context("get_signatures_for_address")?;
    let mut records = Vec::new();

    for s in sigs.iter().rev() {
        // rev(): oldest → newest (RPC mengembalikan terbaru dulu)
        let Ok(sig) = s.signature.parse::<Signature>() else {
            eprintln!("[events] sig parse gagal: {}", s.signature);
            continue;
        };
        let tx = match rpc.get_transaction_with_config(&sig, TX_CONF) {
            Ok(t) => t,
            Err(e) => {
                eprintln!("[events] get_transaction {sig} gagal: {e}");
                continue;
            }
        };
        let Some(meta) = tx.transaction.meta else { continue };
        let mut deposits = Vec::new();
        let mut withdraws = Vec::new();
        // OptionSerializer tidak pub → ekstrak via serde round-trip (bergaransi kompilasi)
        let logs: Vec<String> = serde_json::from_value(
            serde_json::to_value(&meta.log_messages).unwrap_or(serde_json::Value::Null),
        )
        .unwrap_or_default();
        parse_events_from_logs(&logs, &mut deposits, &mut withdraws);
        if deposits.is_empty() && withdraws.is_empty() {
            continue;
        }
        let keys: Vec<String> = match &tx.transaction.transaction {
            solana_transaction_status::EncodedTransaction::Json(t) => match &t.message {
                solana_transaction_status::UiMessage::Parsed(p) => {
                    p.account_keys.iter().map(|a| a.pubkey.clone()).collect()
                }
                solana_transaction_status::UiMessage::Raw(r) => r.account_keys.clone(),
            },
            _ => Vec::new(),
        };
        let account_keys: Vec<Pubkey> = keys
            .iter()
            .filter_map(|s| Pubkey::try_from(s.as_str()).ok())
            .collect();
        records.push(TxRecord { slot: tx.slot, account_keys, deposits, withdraws });
    }
    Ok(records)
}

/// Shortcut: hanya event deposit (urut waktu).
pub fn fetch_history(rpc: &RpcClient, program: &Pubkey) -> anyhow::Result<(Vec<DepositEv>, Vec<WithdrawEv>)> {
    let mut deposits = Vec::new();
    let mut withdraws = Vec::new();
    for r in fetch_tx_records(rpc, program)? {
        deposits.extend(r.deposits);
        withdraws.extend(r.withdraws);
    }
    Ok((deposits, withdraws))
}

/// Fallback: fetch langsung per-signature (indeks validator kosong / klien privat).
pub fn fetch_history_by_sigs(
    rpc: &RpcClient,
    sigs: &[Signature],
) -> anyhow::Result<(Vec<DepositEv>, Vec<WithdrawEv>)> {
    let mut deposits = Vec::new();
    let mut withdraws = Vec::new();
    for sig in sigs {
        let tx = rpc
            .get_transaction_with_config(sig, TX_CONF)
            .with_context(|| format!("get_transaction {sig}"))?;
        let Some(meta) = tx.transaction.meta else { continue };
        let logs: Vec<String> = serde_json::from_value(
            serde_json::to_value(&meta.log_messages).unwrap_or(serde_json::Value::Null),
        )
        .unwrap_or_default();
        parse_events_from_logs(&logs, &mut deposits, &mut withdraws);
    }
    Ok((deposits, withdraws))
}
