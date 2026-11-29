#!/usr/bin/env bash
# Offline test suite. Run from anywhere. Needs cargo, nargo, node.
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.cargo/bin:$PATH"
pass=0; fail=0
t(){ n=$1; shift; if "$@" >/tmp/rt.out 2>&1; then echo "PASS $n"; pass=$((pass+1)); else echo "FAIL $n"; tail -3 /tmp/rt.out; fail=$((fail+1)); fi; }
t pool-gate-unit bash -c "cargo test -q -p pool-gate 2>&1 | grep -q '6 passed'"
t circuit-withdraw-nargo bash -c "cd circuits/withdraw && nargo test 2>&1 | grep -q '5 tests passed'"
t gnark-verifier-unit bash -c "cd third_party/gnark-verifier-solana && cargo test -q 2>&1 | grep -E 'test result: ok. 2 passed' "
t policy-unit node --test server/small-pool/policy.test.js
for f in server/web-ui/server.js server/small-pool/server.js server/small-pool/small-pool.mjs deploy/server.js; do t "node-check $f" node --check "$f"; done
t vk-hex-same bash -c "cmp <(tr -d '\n ' < programs/shielded-pool/vk/withdraw.vk.hex) <(tr -d '\n ' < programs/shielded-pool-gated/vk/withdraw.vk.hex)"
t vk-len-908 bash -c "[ \$(tr -d '\n ' < programs/shielded-pool/vk/withdraw.vk.hex | wc -c) -eq 1816 ]"
for f in scripts/*.sh; do t "bash-syntax $f" bash -n "$f"; done
t build-guard-present grep -q ALLOW_STUB_VERIFIER scripts/build-program.sh
t no-secrets-tracked bash -c "! git ls-files | grep -E '(keypair|wallet|payer|relayer)[^/]*\.json$|\.env$'"
echo "TOTAL pass=$pass fail=$fail"
[ $fail -eq 0 ]
