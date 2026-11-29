# Arsitektur — Shielded Pool Solana (Devnet Prototype)

> Keputusan arsitektur tervalidasi riset (Nov 2026) + 2× gate Jev.
> Pendahulu: [THREAT-MODEL.md](THREAT-MODEL.md) (old version: [archive/docs/01-threat-model.md](../archive/docs/01-threat-model.md)). Lanjutan: [03-outline-bridge-zk-evm-solana.md](03-outline-bridge-zk-evm-solana.md),
> [04-produksi-blueprint.md](04-produksi-blueprint.md).

## 1. Keputusan Stack (final — Jev v2)

| Komponen | Pilihan | Alasan |
|---|---|---|
| Sistem bukti | **Groth16 (BN254)** | verifier termurah di Solana: 78.293 CU (1 PI) – 108.762 CU (8 PI) via syscall, muat default 200k |
| Circuit | **Noir** (pin `1.0.0-beta.22`) | sesuai blueprint produksi user; dikompilasi ACIR→CCS |
| Prover (off-chain) | **sunspot** (gnark Groth16 di Rust, artefak `.ccs`/`.pk` lokal) | client-side proving 100% lokal, tanpa Node/snarkjs; pipeline di-audit HashCloak (Apr–Sep 2026, resolved) |
| Verifier (on-chain) | **verifier-lib vendored** (`gnark-verifier-solana` v2.0.0 — adaptasi Light's groth16-solana, di-mirror ke `third_party/`), jalan di dalam pool program via syscall `alt_bn128_pairing` | Jev v4 p=1.0: parse .proof/.pw/.vk native sunspot — nol konversi format; binding pw↔args security-critical (noul 0.94, diimplementasi) |
| Hash | **Poseidon (BN254)** — sisi circuit: Poseidon bawaan Noir; sisi on-chain: syscall `solana-poseidon` | kompatibilitas parameter dicek eksplisit di M1 (jebakan diketahui antar implementasi) |
| Merkle tree on-chain | **concurrent merkle tree (frontier + buffer)** ala `light-concurrent-merkle-tree`, height 26 | frontier saja ≈ beberapa KB rent; simpan semua node (height 18 ≈ 8 MiB) ≈ ~60 SOL — tidak masuk akal |
| Nullifier set | PDA per-nullifier, seed = `N = Poseidon(ρ, i_leaf)`; exist = reject | bind ke leaf index (lebih kuat dari `Poseidon(ρ)` polos) |
| Root history | ~32 root terakhir | anti-race deposit/withdraw |
| Framework program | **Anchor 0.31.x** (hindari 1.0.0–1.0.1 — CVE-2026-45137) | kompatibel template privacy-cash |
| Client | CLI Rust (`solana-client`/`solana-sdk` + sunspot proving) | full-Rust toolchain |
| RPC devnet | `api.devnet.solana.com`, Helius free tier cadangan | faucet ~2 req/jam → airdrop dianggarkan hemat |

**Sejarah keputusan (transparan):**
- Jev v1 (sebelum verifikasi repo): `arkworks_offchain_syscall_verifier` p=0.97 — tervalidasi saat itu.
- Temuan riset: crate groth16-solana **tidak punya dukungan VK/proof arkworks** → jalur itu butuh verifier
  custom dari nol (risiko Jev v2: `arkworks_adaptation_risk_low` = 0.08 → dibuang).
- Jev v2: **`noir_sunspot_gnark` p=0.89**, `sunspot_mature_enough` = 0.65 (medium band) → lanjut dengan
  kancing ganda: pin versi Noir, circuit kecil, fallback siap.

**Tangga fallback:**
1. **sunspot/Noir** (utama — blueprint user, audited HashCloak)
2. **xark** — circuit ditulis Rust murni; toolchain terbukti produksi di Helius Privacy Rings
3. **circom + snarkjs** + verifier Light `circom-vk` — hanya seizin user (melanggar preferensi full-Rust)

## 2. Protokol (per note 1 SOL)

**Note klien** = `{ secret: [u8;32], nullifier: [u8;32], leaf_index: u32 }` — disimpan lokal terenkripsi.

**Deposit (1 tx):**
1. Klien: `commitment = Poseidon(secret, nullifier)` (elemen field BN254).
2. Klien → program: transfer 1 SOL ke pool PDA + instruksi `deposit(commitment)`.
3. Program: verifikasi nominal tepat, insert leaf (frontier update via syscall Poseidon),
   emit event `{ commitment, leaf_index }`.

**Withdraw (1 tx, fee payer = relayer):**
1. Klien: rekonstruksi path dari event + frontier on-chain → witness → proof Groth16 via sunspot.
2. Public inputs (4): `root`, `nullifier_hash`, `recipient` (pubkey), `fee` (lamports ≤ cap).
   Private: `secret`, `nullifier`, `path_elements`, `path_indices`.
3. Circuit membuktikan: `Poseidon(secret, nullifier)` adalah leaf pada posisi path itu dan root-nya
   = `root` publik. **Tidak** membuktikan leaf mana → unlinkability. Range-check `fee < 2^64` wajib
   (anti-luapan modular — lihat matriks uji di [04](04-produksi-blueprint.md)).
4. Program: `verify(proof, VK, public_inputs)` via syscalls → `root` ada di root history → PDA nullifier
   belum ada → create PDA nullifier → transfer (1 SOL − fee) ke recipient → fee ke relayer.

**Setup (devnet):** `sunspot setup` per-circuit (⚠️ toxic waste — devnet boleh insecure-test;
`SetupKind::InsecureTest` + metadata `_INSECURE_TEST_SETUP` mencegah VK uji ter-compile ke produksi;
produksi wajib ceremony). Dengan 4 public inputs → ~91.448 CU, aman di default budget.

## 3. Struktur Kode

```
circuits/withdraw/        # circuit Noir: membership + nullifier + range-check fee
programs/shielded-pool/   # Anchor 0.31.x: deposit, withdraw, tree, nullifier PDA, verifier
client/                   # CLI Rust: new-note, sinkron tree/witness, proving lokal (sunspot), kirim tx, mode relayer
tests/                    # test negatif circuit + skrip heuristic linkability
scripts/wsl-setup.sh      # setup toolchain WSL (rustup, agave, noirup beta.22, sunspot, anchor)
```

## 4. Milestone

| # | Isi | Butuh WSL |
|---|---|---|
| M1 | Circuit Noir + `nargo test` (soundness: overflow/nullifier/negative) + compat Poseidon Noir↔syscall | ✅ |
| M2 | Program Anchor: deposit/withdraw **dengan stub verifier** (plumbing on-chain) | ✅ (SBF) |
| M3 | Verifier via sunspot deploy / gnark-vk + setup + integrasi client | ✅ (SBF) |
| M4 | E2E devnet: deposit → withdraw → saldo penerima; skrip linkability | ✅ (RPC) |
| M5 | Relayer minimal (fee di circuit) + `zeroize` witness + memory-dump test + threat model re-review | ✅ |

## 6. Keputusan Implementasi Final (hasil M1–M3, teruji)

| Temuan | Keputusan final |
|---|---|
| Endianness Poseidon | syscall `Parameters::Bn254X5` + `Endianness::LittleEndian` ≡ `light-poseidon` (ark, LE) ≡ noir-lang/poseidon v0.4.0 — **terbukti empiris** (witness solved + root history on-chain diterima) |
| recipient_hash | `keccak256(pubkey)` **direduksi mod p** (bukan truncation — truncation mask tetap ≥ p pada ~50% kasus → binding flaky). Reduksi identik di klien & program |
| Witness Merkle | dihitung dari **state final** (`witness_from_leaves` dari daftar leaf lengkap) — witness saat-insert STALE setelah sibling subtree terisi (regresi test di merkle.rs) |
| Private input secret | byte entropi mentah → `from_le_bytes_mod_order` (reduksi) di klien ≡ interpretasi Field circuit |
| Stack overflow SBPF v1 (frame 4KB) | TREE_HEIGHT 16 (era 65.536 deposit), ROOT_HISTORY 16; platform-tools v1.52 (rustc 1.89 — edition2024 ok) |
| Signature index PDA | kosong di sebagian validator → klien menyimpan deposit sig sendiri (juga lebih privat) + fallback |
| Binding pw↔args | program membandingkan 4 entri public witness (BE) dengan argumen (LE→dibalik) SEBELUM pairing — anti replay-proof antar withdraw |
| Payout | `system::transfer` tidak bisa `from` program-owned account → manipulasi lamport langsung (konservasi di-enforce runtime) |
| Verify-privacy suite | relayer keypair terpisah + analisis hanya atas tx setelah deposit suite (mode devnet relayer=depositor tidak dihitung) |

## 7. Referensi Utama

- [reilabs/sunspot](https://github.com/reilabs/sunspot) — Noir→Groth16→verifier Solana (audited)
- [Lightprotocol/groth16-solana](https://github.com/Lightprotocol/groth16-solana) — verifier arkworks/syscall, metadata setup, benchmark CU
- [Privacy-Cash/privacy-cash](https://github.com/Privacy-Cash/privacy-cash) — template mixer hidup terbaik
- [Solana syscall reference](https://solana.com/developers/docs/core/programs/syscall-reference)
- [light-concurrent-merkle-tree](https://docs.rs/light-concurrent-merkle-tree) / [light-poseidon](https://docs.rs/light-poseidon)
- [tornado-core](https://github.com/tornadocash/tornado-core) / [tornado-nova](https://github.com/tornadocash/tornado-nova)
- [blueshift-gg/xark](https://github.com/blueshift-gg/xark) — fallback #2
