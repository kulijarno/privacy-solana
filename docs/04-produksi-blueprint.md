# Blueprint Produksi — Desktop Privat (Adversarial Privacy Engineering)

> Dokumen ini mengadopsi blueprint 5-fase user (threat model → isolasi kripto → eliminasi jejak on-chain →
> pemutusan korelasi jaringan → adversarial testing) sebagai **target produksi**, dengan status verifikasi
> riset per klaim. Prototipe devnet (M1–M5 di [02-arsitektur-shielded-pool.md](02-arsitektur-shielded-pool.md))
> adalah bawahannya.

## 1. Landasan Riset (status verifikasi)

| Rujukan | Status |
|---|---|
| Zerocash (`arXiv:1406.6377`) & ZETH (`arXiv:1904.00905`) — commitment–nullifier di Merkle tree | ✅ dasar protokol; catatan: 1904.00905 itu ZETH, Zerocash aslinya 1406.6377 |
| Groth16 + verifier Solana — [groth16-solana](https://github.com/Lightprotocol/groth16-solana), [sunspot](https://github.com/reilabs/sunspot) | ✅ **terverifikasi**: syscalls `alt_bn128` aktif sejak 1.18; CU 78.293 (1 PI) – 108.762 (8 PI); metadata `_PROVING_KEY_SHA256` / `_INSECURE_TEST_SETUP` / `_SETUP_TXT` **ada** di crate; sunspot = Noir→Gnark CCS→Groth16→verifier Solana, audit HashCloak Apr–Sep 2026 resolved, pin Noir 1.0.0-beta.22 |
| Privacy Pools (`arXiv:2506.04853`) — pemisahan anonymity set sah vs ilegal | ✅ adopsi sebagai fitur *policy* (fase produksi) |
| Loopix (`arXiv:1703.00536`) — mixnet, delay eksponensial, cover traffic Poisson | ✅ adopsi lapisan jaringan produksi |
| Dandelion++ (`arXiv:1805.11060`) + [arti](https://github.com/torproject/arti) — stem/fluff + Tor embedded | ✅ adopsi routing relayer produksi |

## 2. Empat Modul Produksi → Pemetaan Milestone

| Modul | Isi | Kapan |
|---|---|---|
| **Klien desktop lokal** (Rust + Tauri) | SQLCipher vault (Argon2id), prover lokal (artifak `.ccs`/`.pk` sunspot), `zeroize` pasca-proving, Merkle sync via Tor (arti) — tanpa query saldo ke RPC publik | P2 (pasca-M5) |
| **Relayer tanpa log** | Dandelion++ stem (graf 4-reguler) → fluff; Loopix delay eksponensial + cover traffic; komisi dipotong di dalam circuit | P3 |
| **Smart contract Solana** | Intent router camouflage (CPI via router umum), verifier Groth16, Incremental Merkle Tree Poseidon, PDA nullifier per-N | **M2–M3 (prototipe)** — tanpa camouflage, dengan relayer minimal |
| **Ingress lintas chain** | Escrow EVM + SP1 finality + injeksi commitment | [03-outline-bridge-zk-evm-solana.md](03-outline-bridge-zk-evm-solana.md) (B1–B5) |

## 3. Invarian Matematis yang Diuji (dari blueprint user, diadopsi 1:1)

- **Soundness R1CS/CCS**: `(A·z) ∘ (B·z) − (C·z) = 0 mod p`, p = order BN254.
  Uji wajib: luapan modular (tanpa range-check, `(p−10)+20 ≡ 10` lolos) → dekomposisi biner 64-bit
  `v = Σ b_i·2^i`, `b_i(b_i−1)=0`; fuzz saksi `v = p−1` dan `v = 2^64` → verifier **wajib menolak**.
  *(Prototipe fixed-denom: range-check diterapkan ke `fee`; `v` konstan.)*
- **Setup hygiene**: VK dengan `delta == gamma` (tanpa kontribusi fase-2) tidak boleh ter-compile ke produksi
  → crate groth16-solana meng-enforce via `SetupKind` + `_INSECURE_TEST_SETUP` ✅ terverifikasi; tambahan sendiri:
  hash-verify VK on-chain saat init.
- **Nullifier unik**: `N = Poseidon(ρ, i_leaf)` (bind ke leaf index — adopsi penuh, lebih kuat dari
  `Poseidon(ρ)` polos) → double-spend = PDA nullifier exist → reject.
- **Null leakage `I(C; N) = 0`**: `ρ ←$ F_p` dari entropi HW 256-bit, Poseidon PRF → N terdistribusi uniform
  secara komputasional. Diuji: forensik N publik vs daftar commitment.
- **Null korelasi waktu `I(t_in; t_out) → 0`**: Loopix delay `f(Δt) = λe^(−λΔt)`, cover traffic laju
  `λ_cover/λ_real ≫ 1`; Dandelion++ `D(φ') ≈ 1 − c/n`, rute η ≥ 3 hop.

## 4. Matriks Verifikasi (dipetakan ke test plan)

| Vektor serangan | Metode uji | Milestone |
|---|---|---|
| Pemalsuan bukti / inflasi saldo | Fuzz saksi batas `v=p−1`, `v=2^64` → tolak dengan residu non-nol | M1 (unit test circuit) |
| Pembelanjaan ganda | 2 tx paralel, N identik → tx kedua gagal saat init PDA nullifier | M3/M4 (test program) |
| Korelasi waktu deposit–withdraw | Forensik 10.000 tx, jeda eksponensial, akurasi tebakan pasangan ≈ 1/K | M4 (skrip linkability) + P3 (dengan Loopix) |
| Kebocoran IP di RPC | Packet sniffer: tak ada koneksi TCP/UDP di luar sirkuit arti | P2 (desktop) |
| Pemulihan kunci dari RAM | Memory dump proses pasca-proving → byte saksi = 0 (`zeroize`) | M5 (CLI: zeroize di witness) + P2 (desktop) |

## 5. Kejujuran Teknis (yang belum/bisa dijamin)

- Noir 1.0.0-beta.22 = beta; pin versi + circuit kecil + fallback xark (terbukti produksi di Privacy Rings).
- Setup Groth16 sunspot per-circuit: **toxic waste** — devnet pakai insecure-test; produksi wajib ceremony
  (repo trusted-setup terpisah, direferensikan sunspot).
- Intent router camouflage & cover traffic adalah lapisan **operasional** — tidak ada di prototipe devnet;
  nilai privasinya diukur lewat matriks di atas, bukan diasumsikan.
