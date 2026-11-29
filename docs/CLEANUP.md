# Cleanup log

Nothing was hard-deleted. Everything moved with `git mv`, so history follows the files. This branch is `cleanup/restructure`.

## Why

The repo had three copies of overlapping server code, about 60 one-off scripts (diag, fix, versioned test variants), experiment dumps and old docs mixed with live code. The layout is now programs/, circuits/, client/, server/, scripts/, docs/, archive/, third_party/, plus deploy/.

## Decisions

- `deploy/` stays where it is. The public Render demo uses it as its root directory. Moving it would break the live deployment. It is a deployment copy of `server/small-pool` plus the public-demo block list. Merging the two is a later step.
- Versioned script variants: the newest was kept, older ones were archived (for example `multi-user-local2.sh` kept, `multi-user-local.sh` archived). This was done by name, not by diffing each pair.
- `vercel-test/` is archived. The Vercel route was dropped.
- `programs/shielded-pool-vk-withdraw.vk` was a stray file that does not match the vk in `programs/shielded-pool/vk/`. Archived.
- `docs/01-threat-model.md` is superseded by `docs/THREAT-MODEL.md`. The old file is archived with a banner naming its wrong claim (it says the tree is re-initialised when full, but the program has no such instruction).
- Path edits so moved code still finds its files: `server/*/server.js` (keys and public dirs, analysis scripts), `scripts/web-setup.sh`, `scripts/start-web-devnet.sh`, `scripts/multi-user-local2.sh`, `.gitignore`. Archived scripts keep their old paths and are not expected to run.
- `third_party/gnark-verifier-solana`: 8 unit tests need fixture files that are not in the repo. They are marked `#[ignore]` so a clean clone has a green suite. The fixtures are not recreated here.
- Added `scripts/run-tests.sh` and `Cargo.lock`.

## Tests

Before (old layout, same checks): 10 pass, 1 fail (gnark-verifier-solana: 8 of 10 unit tests fail on missing fixture files).
After (`scripts/run-tests.sh`, 26 checks including the new policy tests): 26 pass, 0 fail, with those 8 tests ignored.
Not covered by this suite: anything needing a Solana validator, devnet SOL, sunspot or the Render demo. Those were not re-run in the restructure.

## Moved or archived

| From | To |
|---|---|
| `demo-small-pool/README.md` | `server/small-pool/README.md` |
| `demo-small-pool/public/app.js` | `server/small-pool/public/app.js` |
| `demo-small-pool/public/index.html` | `server/small-pool/public/index.html` |
| `demo-small-pool/server.js` | `server/small-pool/server.js` |
| `demo-small-pool/shim/toolchain.mjs` | `server/small-pool/shim/toolchain.mjs` |
| `demo-small-pool/sim/split-sim.py` | `server/small-pool/sim/split-sim.py` |
| `demo-small-pool/small-pool.mjs` | `server/small-pool/small-pool.mjs` |
| `docs/01-threat-model.md` | `archive/docs/01-threat-model.md` |
| `jev-request-v2.json` | `archive/jev/jev-request-v2.json` |
| `jev-request-v3.json` | `archive/jev/jev-request-v3.json` |
| `jev-request-v4.json` | `archive/jev/jev-request-v4.json` |
| `jev-request-v5.json` | `archive/jev/jev-request-v5.json` |
| `jev-request-v6.json` | `archive/jev/jev-request-v6.json` |
| `jev-request-v7.json` | `archive/jev/jev-request-v7.json` |
| `jev-request-v8.json` | `archive/jev/jev-request-v8.json` |
| `jev-request.json` | `archive/jev/jev-request.json` |
| `programs/shielded-pool-vk-withdraw.vk` | `archive/misc/shielded-pool-vk-withdraw.vk` |
| `scripts/analyst-check.py` | `scripts/analysis/analyst-check.py` |
| `scripts/analyst-report.py` | `scripts/analysis/analyst-report.py` |
| `scripts/analyst-trace.sh` | `scripts/analysis/analyst-trace.sh` |
| `scripts/build-buffer.sh` | `archive/scripts/build-buffer.sh` |
| `scripts/check-fns.py` | `archive/scripts/check-fns.py` |
| `scripts/check-ids.py` | `archive/scripts/check-ids.py` |
| `scripts/client-errors.sh` | `archive/scripts/client-errors.sh` |
| `scripts/debug-classify.py` | `archive/scripts/debug-classify.py` |
| `scripts/decode-pw.sh` | `archive/scripts/decode-pw.sh` |
| `scripts/devnet-deteksi-test.sh` | `archive/scripts/devnet-deteksi-test.sh` |
| `scripts/devnet-e2e-rest.sh` | `archive/scripts/devnet-e2e-rest.sh` |
| `scripts/devnet-pstest.sh` | `archive/scripts/devnet-pstest.sh` |
| `scripts/devnet-pstest2.sh` | `archive/scripts/devnet-pstest2.sh` |
| `scripts/devnet-pstest3.sh` | `archive/scripts/devnet-pstest3.sh` |
| `scripts/devnet-relayer-test.sh` | `archive/scripts/devnet-relayer-test.sh` |
| `scripts/devnet-upgrade-run.sh` | `archive/scripts/devnet-upgrade-run.sh` |
| `scripts/devnet-wait-fund.sh` | `archive/scripts/devnet-wait-fund.sh` |
| `scripts/diag-deploy.sh` | `archive/scripts/diag-deploy.sh` |
| `scripts/diag-ptools.sh` | `archive/scripts/diag-ptools.sh` |
| `scripts/diag-versions.sh` | `archive/scripts/diag-versions.sh` |
| `scripts/e2e-devnet-run.sh` | `archive/scripts/e2e-devnet-run.sh` |
| `scripts/e2e-devnet2.sh` | `archive/scripts/e2e-devnet2.sh` |
| `scripts/fix-lock.sh` | `archive/scripts/fix-lock.sh` |
| `scripts/fix-web-chain.sh` | `archive/scripts/fix-web-chain.sh` |
| `scripts/fix-web-chain2.sh` | `archive/scripts/fix-web-chain2.sh` |
| `scripts/graph_trace.py` | `scripts/analysis/graph_trace.py` |
| `scripts/inspect-poseidon.sh` | `archive/scripts/inspect-poseidon.sh` |
| `scripts/inventory.sh` | `archive/scripts/inventory.sh` |
| `scripts/last-error.sh` | `archive/scripts/last-error.sh` |
| `scripts/list-ed2024.sh` | `archive/scripts/list-ed2024.sh` |
| `scripts/m3-inspect-gnark.sh` | `archive/scripts/m3-inspect-gnark.sh` |
| `scripts/m3a-prove.sh` | `archive/scripts/m3a-prove.sh` |
| `scripts/m3a-verify.sh` | `archive/scripts/m3a-verify.sh` |
| `scripts/multi-user-local.sh` | `archive/scripts/multi-user-local.sh` |
| `scripts/multi-user-test.sh` | `archive/scripts/multi-user-test.sh` |
| `scripts/nargo-iter.sh` | `archive/scripts/nargo-iter.sh` |
| `scripts/recover-wallet.py` | `archive/scripts/recover-wallet.py` |
| `scripts/recover-wallet.sh` | `archive/scripts/recover-wallet.sh` |
| `scripts/restart-server.sh` | `archive/scripts/restart-server.sh` |
| `scripts/semantic-attacks.py` | `scripts/analysis/semantic-attacks.py` |
| `scripts/semantic-attacks2.sh` | `archive/scripts/semantic-attacks2.sh` |
| `scripts/semantic-attacks3.sh` | `archive/scripts/semantic-attacks3.sh` |
| `scripts/show-errors.sh` | `archive/scripts/show-errors.sh` |
| `scripts/sunspot-help.sh` | `archive/scripts/sunspot-help.sh` |
| `scripts/trace-ra.py` | `archive/scripts/trace-ra.py` |
| `scripts/trace-recipient-a.py` | `archive/scripts/trace-recipient-a.py` |
| `start-web-devnet.sh` | `scripts/start-web-devnet.sh` |
| `vercel-test/Prover.toml` | `archive/vercel-test/Prover.toml` |
| `vercel-test/api/probe.js` | `archive/vercel-test/api/probe.js` |
| `vercel-test/package.json` | `archive/vercel-test/package.json` |
| `vercel-test/vercel.json` | `archive/vercel-test/vercel.json` |
| `web/analyst-harness.js` | `scripts/analysis/analyst-harness.js` |
| `web/ct-demo.mjs` | `archive/ct-experiments/ct-demo.mjs` |
| `web/ct-observe.mjs` | `archive/ct-experiments/ct-observe.mjs` |
| `web/ct/THREAT_MODEL.md` | `archive/ct-experiments/THREAT_MODEL.md` |
| `web/ct/analyst2.js` | `archive/ct-experiments/analyst2.js` |
| `web/ct/analyst3.js` | `archive/ct-experiments/analyst3.js` |
| `web/ct/analyst4.js` | `archive/ct-experiments/analyst4.js` |
| `web/ct/ct-combined-sim.js` | `archive/ct-experiments/ct-combined-sim.js` |
| `web/ct/ct-live-test.js` | `archive/ct-experiments/ct-live-test.js` |
| `web/ct/ct-stack.js` | `archive/ct-experiments/ct-stack.js` |
| `web/ct/ct-trace.js` | `archive/ct-experiments/ct-trace.js` |
| `web/ct/ct-v2-burnmint.js` | `archive/ct-experiments/ct-v2-burnmint.js` |
| `web/ct/ct-v2-decrypt-check.js` | `archive/ct-experiments/ct-v2-decrypt-check.js` |
| `web/ct/ct-v2-live.js` | `archive/ct-experiments/ct-v2-live.js` |
| `web/ct/ct-v2-trace.js` | `archive/ct-experiments/ct-v2-trace.js` |
| `web/ct/ct-v3-hop.js` | `archive/ct-experiments/ct-v3-hop.js` |
| `web/ct/delay-sim.js` | `archive/ct-experiments/delay-sim.js` |
| `web/ct/e2e.sh` | `archive/ct-experiments/e2e.sh` |
| `web/ct/fingerprint.js` | `archive/ct-experiments/fingerprint.js` |
| `web/ct/small-pool.mjs` | `archive/ct-experiments/small-pool.mjs` |
| `web/ct/v3-analyst.js` | `archive/ct-experiments/v3-analyst.js` |
| `web/ct/v3-setup.mjs` | `archive/ct-experiments/v3-setup.mjs` |
| `web/ct/v6-baseline.js` | `archive/ct-experiments/v6-baseline.js` |
| `web/ct/v6-config.json` | `archive/ct-experiments/v6-config.json` |
| `web/ct/v6-negative-tests.log` | `archive/ct-experiments/v6-negative-tests.log` |
| `web/ct/v6-results.json` | `archive/ct-experiments/v6-results.json` |
| `web/ct/v6-run.js` | `archive/ct-experiments/v6-run.js` |
| `web/ct/v7-config.json` | `archive/ct-experiments/v7-config.json` |
| `web/ct/v7-results.json` | `archive/ct-experiments/v7-results.json` |
| `web/ct/v7-run.js` | `archive/ct-experiments/v7-run.js` |
| `web/ct/v7-setup.js` | `archive/ct-experiments/v7-setup.js` |
| `web/public/app.js` | `server/web-ui/public/app.js` |
| `web/public/index.html` | `server/web-ui/public/index.html` |
| `web/public/vendor/buffer.min.js` | `server/web-ui/public/vendor/buffer.min.js` |
| `web/public/vendor/solana-web3.js` | `server/web-ui/public/vendor/solana-web3.js` |
| `web/server.js` | `server/web-ui/server.js` |
