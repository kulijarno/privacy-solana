# Privacy Tools di Solana

Prototipe **ZK shielded pool** untuk transfer privat di Solana (devnet): circuit **Noir** (via
[reilabs/sunspot](https://github.com/reilabs/sunspot)), proving **100% lokal** di klien Rust,
verifikasi on-chain via syscall `alt_bn128`. Target produksi: desktop self-custodial (Tor, proving lokal)
+ ZK EVM→Solana bridge dengan private send — gap yang terkonfirmasi belum ada di produksi.

> **Batasan jujur**: transaksi tetap tampil di chain — yang disembunyikan secara kriptografi adalah
> hubungan pengirim→penerima dan jumlahnya. Privasi = unlinkability, bukan invisibility.
> Lihat [docs/01-threat-model.md](docs/01-threat-model.md).

## Status

| Milestone | Status |
|---|---|
| Riset landscape ([00-landscape.md](docs/00-landscape.md)) | ✅ |
| Threat model (fase 1 metodologi) ([01](docs/01-threat-model.md)) | ✅ |
| Jev gate arsitektur ×4 → **Noir + sunspot + verifier-lib vendored** ([02](docs/02-arsitektur-shielded-pool.md)) | ✅ |
| Pengunci 6 vektor serangan ([05](docs/05-pengunci-implementasi.md)) | ✅ (#5 mlock/zeroize terimplementasi) |
| Outline bridge EVM→Solana ([03](docs/03-outline-bridge-zk-evm-solana.md)) | ✅ desain awal |
| Blueprint produksi 4 modul ([04](docs/04-produksi-blueprint.md)) | ✅ |
| Toolchain (WSL2 + rustc 1.100 + agave 2.1.0 + nargo beta.22 + sunspot v1.0.0) | ✅ |
| **M1**: circuit Noir — **5/5 test** (luapan 2⁶⁴, nullifier-bind, tamper) | ✅ |
| **M2**: program Anchor + frontier tree + PDA nullifier atomik | ✅ |
| **M3**: **verifier Groth16 nyata on-chain** (vendored `gnark-verifier-solana`, binding pw↔args) | ✅ |
| **Privacy suite**: A1–A4 struktural + I(C;N) — **heuristik = 1/K persis** (K=8, bukti nyata) | ✅ |
| **Forgery test**: proof dikorupsi → **ditolak on-chain**; note tetap utuh | ✅ |
| **M4**: **E2E devnet sungguhan PASS** — program `J1yB…` (upgrade-deploy), deposit `5FE9RPwu…`, withdraw `HT6xvkPP…` (bukti nyata, recipient +1 SOL), forgery ditolak | ✅ |
| M5: dokumen final + ops produksi (relayer mode ada di CLI; memory-dump = ops) | ✅ |

**Jalankan sendiri**: `wsl -d Ubuntu -u root -- bash ~/privacy-solana/scripts/e2e-local.sh` (test-validator, ~5 mnt) atau `scripts/e2e-devnet.sh` (devnet, butuh SOL di `keys-devnet/wallet.json`).

## Struktur Repo

```
├─ docs/                    # landscape, threat model, arsitektur, outline bridge, blueprint produksi
├─ circuits/withdraw/       # circuit Noir: membership + nullifier + range-check fee
├─ programs/shielded-pool/  # program Solana (Anchor): deposit, withdraw, verifier Groth16
├─ client/                  # CLI Rust: note, sinkron tree/witness, proving lokal (sunspot), tx
├─ third_party/             # gnark-verifier-solana (vendored, Apache-2.0)
├─ web/                     # UI localhost + server orkestrasi (proving/relayer)
└─ scripts/                 # E2E, multi-user privacy suite, attack tests, analyst tools
```

> **Keamanan repo:** keypair, seed phrase, note, dan state wallet **tidak** di-commit
> (lihat `.gitignore`). Semua kunci yang dipakai di pengujian ini hanya untuk devnet.

## Prinsip Desain

1. **Client-side proving** — secret note tidak pernah keluar dari device (tidak ada prover service).
2. **Commitment–nullifier** — `Poseidon(secret, nullifier)` masuk Merkle tree on-chain; withdraw
   memublikasikan nullifier hash + ZK proof membership, tanpa membuka leaf mana yang dibelanjakan.
3. **Denominasi tetap 1 SOL** — anonymity set seragam ala Tornado.
4. **Relayer minimal** — fee payer terpisah dari recipient; fee dienforce di dalam circuit.
5. **Devnet-only** — setup trusted per-pool random, anonymity set kecil: bukan untuk produksi.

## Disclaimer

Ini alat riset/pendidikan di devnet. Privasi finansial adalah kebutuhan sah (sama seperti Zcash,
Privacy Pools, dan SPL Confidential Transfers yang resmi di Solana), tapi deployment produksi
menuntut audit kripto + kepatuhan hukum di yurisdiksi terkait.
