# Outline — ZK EVM→Solana Bridge + Private Send (Fase 3)

> **Status: desain awal, bukan implementasi.** Gap terkonfirmasi: belum ada produksi yang menggabungkan
> ZK bridge EVM→Solana dengan private send. Riset landscape: [00-landscape.md](00-landscape.md).

## 1. Tujuan

Pengguna menyimpan aset di EVM (mis. Ethereum/Sepolia), lalu memindahkannya ke shielded pool di Solana
**tanpa** menghubungkan identitas on-chain di kedua chain:

```
[EVM] deposit escrow(C)  ──►  [zk proof finalitas Ethereum]  ──►  [Solana] verifikasi + INJEKSI C
   C = Poseidon(v, ρ, r)          (SP1 zkVM → verifier on-Solana)     ke Merkle tree pool Solana
                                                                            │
                                                                     [private withdraw]
                                                                     (fondasi prototipe M1–M5)
```

## 2. Komponen

### 2.1 Sisi EVM
- Kontrak **deposit escrow**: terima ETH/ERC20 + `commitment C` (BN254 scalar, kompatibel medan Solana).
- `C` dihitung **di klien** (EVM tidak punya precompile Poseidon — bn254 pairing precompile EIP-196/197 ada,
  tapi hashing Poseidon di Solidity mahal; note dibuat lokal, kontrak hanya menyimpan bytes32).
- Event deposit → bahan bukti finalitas.

### 2.2 Bukti finalitas EVM → Solana
- **Pilihan utama: Succinct SP1 zkVM** — buktikan verifikasi header konsensus Ethereum (dari blockhash ke
  finality, ~2 epoch ≈ 12.8 menit) di dalam zkVM; **verifier SP1 tersedia on-Solana** ([blog Succinct](https://blog.succinct.xyz/learn/solana-sp1)).
- Alternatif: Polyhedra zkBridge/zkLightClient (relaying header SNARK, terintegrasi LayerZero).
- **Ditolak**: Wormhole (19 guardian multisig), deBridge (~12 validator) — trust committee, bukan ZK;
  bertentangan dengan prinsip blueprint.

### 2.3 Program bridge di Solana
- Verifikasi proof SP1 (atau zkLightClient) → ekstrak `commitment C` dari calldata proof →
  **inject `C` langsung ke Merkle tree shielded pool** (instruksi `insert_foreign_commitment`).
- Tidak menyentuh alamat publik pengguna di Solana — penerima tidak tercatat saat injeksi.
- Withdraw selanjutnya = protokol shielded pool prototipe (M1–M5): nullifier + proof membership.

### 2.4 Private send
- Setelah injeksi, note berada di pool Solana → withdraw ke stealth/ephemeral address via relayer
  (fondasi identik dengan prototipe).

## 3. Risiko Terbuka (untuk R&D PoC)

| Risiko | Detail | Mitigasi awal |
|---|---|---|
| Ukuran proof di Solana | tx Solana 1232 bytes; proof SP1 bisa besar (ratusan KB) → mungkin multi-tx / account-chunks | PoC ukuran dulu (B1) |
| CU verifier SP1 | ~280k CU via precompiles (perlu ComputeBudget) | benchmark di devnet |
| Reorg/finality window | deposit dibelanjakan sebelum final | hanya injeksi setelah finality proof |
| Gas Poseidon/BN254 di EVM | komputasi C off-chain; kontrak simpan bytes32 saja | desain sudah begitu |
| Korelasi temporal lintas chain | deposit EVM ↔ injeksi Solana berdekatan | Loopix jitter + batching (produksi, fase 4 metodologi) |
| Keamanan dua-chain | bug di salah satu sisi = dana hangus | audit terpisah per sisi, circuit konservasi nilai |

## 4. Milestone Bridge (post-prototipe)

- **B1** PoC: verifikasi proof SP1 di devnet Solana (ukuran + CU terukur).
- **B2** EVM testnet: escrow deposit + event + klien pembuat note.
- **B3** Relayer: fetch finality → generate SP1 proof → kirim ke Solana.
- **B4** Injeksi commitment ke pool + private withdraw E2E lintas chain.
- **B5** Adversarial tests: korelasi temporal, falsifikasi finality, replay proof.
