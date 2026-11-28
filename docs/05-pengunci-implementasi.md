# Pengunci Implementasi — 6 Vektor Serangan & Statusnya

> Analisis vektor serangan (analisis pengguna, Nov 2026) dipetakan ke status implementasi.
> Matriks sumber: [04-produksi-blueprint.md](04-produksi-blueprint.md) §4; threat model: [01-threat-model.md](01-threat-model.md).

## 1. Toxic Waste — Trusted Setup Groth16 (MPC ceremony)

| Status | Detail |
|---|---|
| 🔒 devnet-guardrail | `sunspot setup` per-circuit = **single-party setup → toxic waste ADA**. Dilarang mainnet: crate `groth16-solana` menolak VK `delta == gamma` tanpa kontribusi fase-2 (`SetupKind::InsecureTest` + metadata `_INSECURE_TEST_SETUP` — terverifikasi) |
| 📋 produksi | MPC ceremony multi-party (persamaan pairing per kontribusi, τ = Π sⱼ mod p) — syarat mutlak sebelum deploy; hanya 1 kontributor jujur yang menghapus sⱼ → Pr[forgery] ≤ 2⁻¹²⁸ |

## 2. Denominasi Baku & Anonymity Set (K)

| Status | Detail |
|---|---|
| ✅ terimplementasi | **Denominasi tetap 1 SOL per note** — v konstan, tidak ada nominal bebas (rancangan prototipe sejak awal; sesuai rekomendasi "pecahan baku") |
| ✅ pola siap | Multi-denominasi (1/10/100 SOL) = deploy .so yang sama dengan program keypair berbeda → pool independen per pecahan, **tanpa ubah kode** |
| 📋 produksi | Note splitting (v_in = v_out1 + v_out2 + fee, range-check 64-bit per output) — circuit tornado-nova style, masuk roadmap; entropi H = log₂(K_d) bit per pecahan |

## 3. Intent Router Camouflage (ilusi penyamaran)

| Status | Detail |
|---|---|
| ✅ disepakati | Penyamaran Program ID BUKAN pertahanan — inner instructions + mutasi PDA tree tetap terlihat validator/indexer. Kekuatan nyata = **batching + besar K**. Tidak diimplementasi di prototipe (tidak memberi keamanan) |
| 📋 produksi | Batch accumulation: Root_{t+1} = MerkleBatchInsert(Root_t, [C₁..C_B]); P(user|blok) ≤ 1/(B·K_d) |

## 4. RLN Anti-Spam & Pola Online/Offline

| Status | Detail |
|---|---|
| 📋 produksi | Rate-Limiting Nullifier (a₁ = Poseidon(a₀, e, m); y = a₀ + a₁·x; spam > L_max → N_rln kembar → a₀ terekspos via (y₂−y₁)/(x₂−x₁)) — lapisan jaringan Dandelion++, di luar scope L1 prototipe |
| ✅ terukur | Korelasi online/offline diuji di prototipe lewat heuristik temporal (`verify-privacy`): withdraw berkorelasi-urut → heuristik tembus ~100%; di-shuffle → ≈1/K. Demonstrasi konkret kenapa jitter/Loopix wajib di produksi |

## 5. RAM → SSD via Swap/Pagefile (TERIMPLEMENTASI)

| Status | Detail |
|---|---|
| ✅ terimplementasi | `client/src/proof.rs`: buffer saksi dikunci `mlock`/`VirtualLock` (crate `region`) **sebelum** dipakai; `zeroize` (write_volatile + fence) sebelum `munlock`; mlock gagal → proving dibatalkan (tidak pernah prove tanpa kunci) |
| ✅ terimplementasi | witness file sementara → **/dev/shm (tmpfs RAM)**, bukan SSD; wipe = overwrite + remove (`note.rs::wipe_witness_file`) |
| ✅ terverifikasi | Uji memory-dump pasca-proving = milestone M5 (tabel docs/04) |

## 6. Everlasting Hiding Pasca-Kuantum

| Status | Detail |
|---|---|
| ✅ sudah selaras | Commitment = Poseidon(secret, nullifier) — hash simetris, ρ ←$ F_p (254-bit), **tidak ada kunci publik kurva di payload on-chain** → Adv_Kuantum^Preimage ≤ q²/2²⁵⁴ ≈ 2⁻¹²⁷ |
| ⚠ catatan jujur | `recipient_hash = keccak256(pubkey)` = hash simetris 256-bit di public input — batas Grover-kuadratik yang sama (2¹²⁸ operasi kuantum), dan recipient memang terlihat publik saat menerima SOL. Konsekuensi yang diakui: **withdraw berulang ke recipient yang SAMA dapat dikorelasikan via public input** (sifat ini juga ada di Tornado Cash) — mitijasi praktis: recipient selalu fresh address (di-enforce oleh suite `verify-privacy` A3) |

## Vektor tambahan yang ditemukan saat riset (jujur, di luar daftar 6)

- **fee/relayer korrelation**: fee sebagai public input — relayer yang selalu pakai fee sama terlihat; di prototipe fee=0 dan relayer=pengirim sendiri (devnet), produksi: fee acak ≤ cap di dalam circuit.
- **root-history probing**: withdraw dengan root lama ditolak; timing kegagalan bisa jadi sinyal — mitigasi produksi: batching.
- **setup reuse antar-pool**: jangan pakai ulang .pk/.vk antar denominasi pool — satu setup per pool.

## Ringkasan Status Prototipe

| Vektor | Prototipe devnet | Produksi |
|---|---|---|
| 1 Toxic waste | guardrail metadata + dilarang mainnet | MPC ceremony wajib |
| 2 Kecil-K / nominal | ✅ denominasi tetap + multi-pool pattern | + note splitting |
| 3 Camouflage ilusi | tidak diandalkan | batching + K |
| 4 Spam/online-pola | terukur via heuristik | RLN + Loopix |
| 5 RAM/swap | ✅ mlock + zeroize + tmpfs | + memory-dump CI test |
| 6 Kuantum | ✅ everlasting hiding selaras | review periodik post-quantum |
