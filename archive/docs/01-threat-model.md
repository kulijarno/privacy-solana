> SUPERSEDED. Moved to archive. Current document: [docs/THREAT-MODEL.md](../../docs/THREAT-MODEL.md). Known wrong claim in section 4 item 4: "re-init tree saat penuh". The program has no re-init instruction; a full tree returns TreeFull (see docs/AUDIT-TRIAGE.md).

# Threat Model — Shielded Pool di Solana (Devnet Prototype)

> Fase 1 dari metodologi Adversarial Privacy Engineering.
> Status: **draft v1** — direview ulang setelah riset landscape selesai.

## 1. Asumsi Adversarial

Kita berasumsi seluruh infrastruktur publik sedang mengintai:

- **Pengamat pasif on-chain**: siapa pun yang membaca ledger (explorer, chain analyst, bot).
- **Penyedia RPC** (termasuk Helius/public RPC): melihat IP asal, user-agent, timestamp, dan isi penuh
  setiap transaksi yang dikirim.
- **Validator/indexer**: dapat mengorelasi pola transaksi lintas waktu dan lintas program.
- Asumsi **tidak** termasuk: kompromi perangkat pengguna, kompromi kriptografi itu sendiri.

## 2. Aset yang Dilindungi (Garis Putus-putus Privasi)

| Properti | Perlindungan | Lapisan |
|---|---|---|
| Linkability pengirim → penerima | Putus total via commitment–nullifier | Kriptografi (ZK proof membership) |
| Jumlah transfer | Denominasi tetap (1 SOL per note) | Desain ekonomi (anonymity set) |
| Nullifier double-spend | Nullifier hash publik, commitment tetap rahasia | Kriptografi |
| Secret note (secret + nullifier) | Hanya di klien, tidak pernah keluar device | Ops klien |

**Yang tidak disembunyikan** (tidak mungkin di L1 publik): keberadaan transaksi, waktu, biaya,
program ID yang dipanggil. Privasi di sini = unlinkability, bukan invisibility.

## 3. Peta Vektor Kebocoran Metadata

### 3.1 On-Chain Graph Analysis
- **Korelasi deposit→withdraw**: jika hanya ada 1 deposit dan 1 withdraw dalam jendela waktu pendek,
  anonymity set efektif = 1. Mitigasi prototipe: denominasi tetap + acceptance bahwa anonymity set
  devnet kecil (diterima, di dokumentasikan). Produksi: batching, ukuran pool, note splitting.
- **Funding wallet gas**: withdraw dari fresh address butuh fee payer. **Ini vektor terbesar di
  prototipe**: jika penerima membayar fee sendiri, link wallet-fresh→recipient terekspos. Mitigasi:
  relayer minimal membayar fee (fase 3 metodologi), fee dienforce di dalam circuit (tornado-nova pattern).
  **TERBUKTI EMPIRIS di devnet (Nov 2026)**: self-relay → 3/3 withdraw tx memuat address depositor
  (terdeteksi); relayer keypair terpisah → 0/1 (tidak). Analisis otomatis: `scripts/analyst-check.py`.
  Produksi: jaringan relayer bersama + hop pendanaan via perantara (hop depositor→relayer juga publik).
  **TES MULTI-USER K=8 (Nov 2026)**: 8 depositor didanai faucet netral terpisah + shuffle + relayer
  bersama non-depositor → akurasi heuristik analyst 12.5% = 1/K persis (entropi efektif 3.00/3.00 bit),
  0/8 depositor di withdraw tx, relayer funder tak terkait, I(C;N)=0. Residual: MI timing ≈ 2 bit pada
  jeda 2-9 dtk (pola penggunaan, bukan protokol) — mitigasi produksi: jitter menit-jam + batching.
  Jev gate interpretasi: b-undetectable 0.92, timing-attribution 0.87, naive=user-error 0.94.
- **Interaksi program ID**: transaksi yang menunjuk langsung ke program pool mudah difilter. Produksi:
  intent-router camouflage (bungkus via aggregator umum). Prototipe: diterima, dicatat di roadmap.

### 3.2 Temporal & Cross-Chain Correlation
- Jeda deposit (EVM/Solana) ↔ withdraw berkorelasi. Prototipe devnet: tidak dimitigasi. Produksi:
  randomized time-jitter + batching settlement (fase 4 metodologi).

### 3.3 Network & RPC Surveillance
- RPC provider mencatat IP + timestamp. **Devnet: tidak kritikal** (tidak ada nilai nyata).
  Produksi: private RPC via relay multi-hop, atau Tor; zero-log relayer (RAM-only) — fase 4–5 metodologi.

### 3.4 Client-Side Leakage
- Secret note harus **tidak pernah** dikirim ke server proving → **client-side proving** (arkworks
  berjalan lokal di CLI; tidak ada prover service).
- Witness/proof-input di memori: dibuang setelah proof dibuat (Rust ownership membuat ini alami).
- Note disimpan terenkripsi di file lokal klien (file keystore CLI, permission terbatas).

## 4. Kontrol yang DIIMPLEMENTASI di Prototipe (Devnet)

1. Commitment = `Poseidon(secret, nullifier)` — hash tahan preimage, bukan keccak polos.
2. Merkle tree on-chain: leaf = commitment; withdraw butuh ZK proof membership + knowledge of nullifier.
3. Nullifier hash publik + non-reusable (anti double-spend, anti link-back ke leaf).
4. Denominasi tetap 1 SOL; re-init tree saat penuh (simpel, anonim set per-era).
5. **Proof generation 100% lokal** (arkworks Groth16 di Rust CLI) — tidak ada bukti/secret yang
   dikirim ke pihak ketiga.
6. Relayer minimal (opsional di CLI): fee payer terpisah dari recipient, fee dienforce circuit.
7. Groth16 setup: **per-pool random setup di devnet** — OK untuk prototype, **BUKAN produksi**
   (produksi butuh trusted setup ceremony atau universal setup/PLONK). Dicatat eksplisit.

## 5. Kontrol Produksi (Roadmap — di luar scope prototipe)

| Fase metodologi | Item | Status |
|---|---|---|
| 3 | Relayer network dengan fee-on-chain | prototipe: relayer minimal saja |
| 3 | Intent-router camouflage | roadmap |
| 4 | Time-jitter + batching | roadmap |
| 4 | Onion relaying multi-hop | roadmap |
| 4 | Cover/decoy traffic | roadmap |
| 5 | Heuristic linkability simulation | **masuk prototipe** (skrip analyzer di `tests/`) |
| 5 | Circuit constraint audit | masuk prototipe (review manual + test negatif) |
| 5 | Zero-log relayer | roadmap produksi |

## 6. Celah yang Diterima di Prototipe (dan Kenapa Tetap Aman untuk Devnet)

- Anonymity set kecil (devnet, user sendiri saja) → privasi "pengujian", bukan "operasional".
- Trusted setup per-pool random → devnet only.
- Relayer minimal terpusat (jalan lokal) → pola fee terlihat di devnet.
- RPC publik/Helius melihat IP+timestamp → devnet tanpa nilai.

## 7. Tes Adversarial (Milestone Akhir)

- `tests/linkability.rs` / skrip analyzer: coba tebak pasangan deposit→withdraw dari data devnet
  via timestamp, denominasi, pola fee-payer. Dokumentasikan tingkat keberhasilan — bekerja DENGAN
  benar berarti mengukur seberapa bocor sistem saat ini.
- Test negatif circuit: proof dengan nullifier bekas, leaf palsu, fee di luar batas → harus gagal.
