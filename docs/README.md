# Docs index

Start with [THREAT-MODEL.md](THREAT-MODEL.md). It says what is hidden, what leaks and what is not claimed.

| File | What it is |
|---|---|
| [THREAT-MODEL.md](THREAT-MODEL.md) | Current threat model and honest limits. Read first. |
| [AUDIT-TRIAGE.md](AUDIT-TRIAGE.md) | Each external audit finding checked against the code: confirmed, fixed, not reproduced. |
| [CLEANUP.md](CLEANUP.md) | What moved or was archived in the restructure, and the test results before and after. |
| [00-landscape.md](00-landscape.md) | Survey of existing privacy tools on Solana and elsewhere. |
| [02-arsitektur-shielded-pool.md](02-arsitektur-shielded-pool.md) | Protocol design of the shielded pool (Indonesian). |
| [03-outline-bridge-zk-evm-solana.md](03-outline-bridge-zk-evm-solana.md) | Early outline of an EVM to Solana bridge. Not built. |
| [04-produksi-blueprint.md](04-produksi-blueprint.md) | Production blueprint. A plan, not a status. |
| [05-pengunci-implementasi.md](05-pengunci-implementasi.md) | The six attack vectors and which controls exist in code. |

Numbers in these docs should come from a measured run. If a doc disagrees with code, the code wins and the doc is a bug.
