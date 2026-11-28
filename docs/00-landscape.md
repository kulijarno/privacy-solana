# Landscape Privasi Solana — Riset (Nov 2026)

> Fase 1 permintaan user: opsi teknis + apa yang sudah ada, supaya tidak mengulang.
> Riset via 2 agent Explore (web), terverifikasi langsung ke repo/dok resmi.

## Yang HIDUP (production)

| Proyek | Apa itu | Properti privasi | Stack | Catatan |
|---|---|---|---|---|
| **Solana Privacy Rings** (Helius) | Programmable shielded pool, **live mainnet 10 Nov 2026** | Confidential Ring: jumlah+aset tersembunyi; Policy/Anonymous Rings: sender+receiver juga (masih audit, target Q4 2026) | UTXO pool, Poseidon Merkle + nullifier tree, Groth16 BN254 via `alt_bn128` syscalls, **XARK circuits (Blueshift)**, X25519+AES note encryption, view tags, auditor keys | Audit: Certora, ZK Security, OtterSec. Spec: [helius-labs/privacy-rings/docs/spec.md](https://github.com/helius-labs/privacy-rings/blob/main/docs/spec.md). **Ini yang dimaksud user "Privacy Rings" — jangan diduplikasi** |
| **Privacy Cash** | Tornado-style mixer, live mainnet | Unlinkability deposit↔withdraw | Anchor 0.31 + circom 2.2.2 + Node SDK, audited (Accretion, HashCloak, Zigtur, Kriko) | Template hidup terbaik: [Privacy-Cash/privacy-cash](https://github.com/Privacy-Cash/privacy-cash) |
| **Liora** | Stealth address di atas Privacy Rings, live | Receiver-unlinkable one-time address (dual-key ala ERC-5564, view tags), auditor tahu "siapa" bukan "berapa" | Groth16/Baby Jubjub, basis zkBSA ([eprint 2026/513](https://eprint.iacr.org/2026/513)) | [lioradotsh/liora](https://github.com/lioradotsh/liora) |
| **Light Protocol → Helius** | ZK Compression (V2, Mei 2025) | Bukan privasi per se (state terindeks publik) — tapi infrastruktur ZK yang kini jadi basis lapisan privasi Helius | Poseidon Merkle + Groth16 | Helius mengakuisisi Light Protocol |
| Token-2022 Confidential Transfers | Ekstensi resmi SPL | **Hanya sembunyikan jumlah** — sender/receiver tetap terlihat | ZK ElGamal | Bukan pengganti shielded pool (bug Jun 2025 sudah dipatch, post-mortem resmi) |
| SP1 verifier on-Solana (Succinct) | Verifikasi zkVM proof di Solana | — | alt_bn128 precompiles | Primitif kunci untuk fase bridge EVM→Solana |

## Yang MATI (pelajaran penting)

- **Elusiv** — sunset Feb 2024 (withdraw-only s.d. 1 Jan 2025); tim pivote ke **Arcium**. Pelajaran: relayer/ops
  terpusat = beban besar.
- **Otter Cash** (OtterSec) — shutdown; org GitHub hanya menyisakan tooling (fork snarkjs/circomlib, relayer TS,
  otter-bn Rust). Program utamanya tidak pernah publik.

## Tidak ditemukan

- **"Mera"** — tidak ada proyek Solana privasi bernama Mera (kemungkinan salah ingat / tercampur dengan Arcium/Mira).
- **"ARC asset ring confidentiality"** — tidak ada dokumen ARC berjudul itu; kemungkinan besar yang dimaksud adalah
  **Privacy Rings** (di atas). Tidak ada SIMD/ARC untuk stealth address.

## GAP yang nyata (= peluang)

1. **ZK EVM→Solana bridge + private send** — tidak ada yang produksi. Ini fase 3 user. Primitif tersedia
   (SP1 on-Solana, Polyhedra zkBridge) tapi kombinasi + injeksi commitment ke shielded pool belum ada.
2. **Client self-custodial dengan proving 100% lokal + Tor** — prover/relayer infra industri terkonsentrasi
   di Helius; blueprint desktop user (Tauri + SQLCipher + arti + Dandelion++) menjawab ini.
3. **Standar stealth address** — tidak ada SIMD/ARC (Liora/SIP proto masing-masing proprietary).
4. **Policy Rings** masih dalam audit (Q4 2026) — full sender-receiver anonymity belum "shipped" di produksi.

## Implikasi strategis untuk proyek ini

- Jangan bangun clone Privacy Rings (live + audited). Prototipe pool sendiri = **pembelajaran + kontrol penuh**
  (fondasi untuk bridge fase 3), bukan produk kompetitif.
- Diferensiasi asli: (a) **desktop self-custodial client** dengan local proving + Tor (gap #2),
  (b) **ZK EVM→Solana bridge + private send** (gap #1).
- Produksi jangka panjang: pertimbangkan **integrasi Privacy Rings sebagai pool primitive** + fokus sendiri di
  client & bridge — menghindari biaya audit pool dari nol.
