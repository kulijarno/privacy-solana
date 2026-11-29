# privacy-solana

Prototype of a ZK shielded pool on Solana **devnet** (Noir circuit, Groth16 via sunspot, on-chain `alt_bn128` verification). Research and education only. Test funds only. Not audited. Not for real money.

Read [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md) first. It lists what the design hides because of the math, and what still leaks (public deposits, timing, small anonymity set, Sybil on k, insecure single-party trusted setup, relayer and RPC metadata, server-held secrets in the web demo). This repo makes no claim of being untraceable, undetectable or free of backdoors.

## Layout

```
programs/
  shielded-pool/         Anchor program: deposit, withdraw, Groth16 verify (the J1yB... / Hga59... devnet programs)
  shielded-pool-gated/   same pool plus on-chain gates: k-min, epoch root snapshots, minimum delay
  pool-gate/             pure-Rust gate logic with unit tests (no Solana deps)
circuits/withdraw/       Noir circuit: Merkle membership, nullifier, 64-bit fee range check (5 tests)
client/                  Rust CLI: notes, tree sync, local proving, transactions
server/
  web-ui/                localhost web UI and orchestration server (holds secrets: demo only)
  small-pool/            0.01 SOL demo server with relayer queue, fee, k gate and public-demo blocks
deploy/                  Render deployment bundle for the public demo (root directory of the Render service)
scripts/                 build, vk sync, attack tests, e2e, setup. scripts/analysis/ = chain analysis helpers
third_party/             gnark-verifier-solana (vendored, Apache-2.0)
docs/                    threat model, audit triage, design docs (see docs/README.md)
archive/                 superseded scripts, experiments and old docs, kept for history (see docs/CLEANUP.md)
```

## Build and test from a clean clone

Needs Rust, Noir (nargo 1.0.0-beta.22), Node 18+. Solana build tools and sunspot are only needed to build the program or prove.

```
./scripts/run-tests.sh        # offline checks: gate unit tests, circuit tests, JS syntax, vk consistency
```

On-chain steps (build, deploy, e2e) need the Solana toolchain and devnet SOL. See `scripts/build-program.sh`, `scripts/sync-vk.sh`, `scripts/attack-tests.sh`, `scripts/e2e-local.sh`.

Known gap: `third_party/gnark-verifier-solana` has 8 unit tests that need fixture files (`src/test_files/*`) that are not in this repo. They are marked `#[ignore]`.

## Safety notes

- `build-program.sh` refuses to build a stub-verifier program unless `ALLOW_STUB_VERIFIER=1`. A stub accepts any proof. Never deploy that build.
- The committed verification key comes from an insecure single-party test setup. Whoever ran the setup can forge proofs.
- The web server holds note secrets and is not blind. The public demo blocks the dangerous routes. Do not expose `server/web-ui` to a network.
- Keys, notes and wallet state are never committed (see `.gitignore`).
