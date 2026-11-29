const test = require("node:test");
const assert = require("node:assert/strict");
const { feeFor, pickRelayer, privacyReadiness, FEE_TIERS } = require("./policy.js");

test("fee is the fixed tier; any other client fee is rejected", () => {
  assert.equal(feeFor(10000000), FEE_TIERS["10000000"]);
  assert.equal(feeFor(10000000, FEE_TIERS["10000000"]), 1000000);
  assert.throws(() => feeFor(10000000, 123));
  assert.throws(() => feeFor(5555));
});

// deterministic LCG so the measurement is reproducible
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

test("relayer rotation never repeats back to back when >=2 eligible, and spreads evenly", () => {
  const R = ["a", "b", "c"], rng = lcg(42), counts = { a: 0, b: 0, c: 0 };
  let last = null, repeats = 0, maxRun = 0, run = 0;
  const N = 30000;
  for (let i = 0; i < N; i++) {
    const r = pickRelayer(R, last, rng);
    if (r === last) { repeats++; run++; } else run = 1;
    maxRun = Math.max(maxRun, run); counts[r]++; last = r;
  }
  assert.equal(repeats, 0);
  const share = Object.values(counts).map((c) => c / N);
  console.log("relayer share:", share.map((x) => x.toFixed(4)).join(" "), "max run:", maxRun);
  for (const s of share) assert.ok(Math.abs(s - 1 / 3) < 0.02);
});

test("single relayer is allowed but flagged by readiness", () => {
  assert.equal(pickRelayer(["a"], "a"), "a");
  assert.equal(pickRelayer([], null), null);
  assert.deepEqual(privacyReadiness({ relayerCount: 3, kMin: 10, delayMinSec: 3600, fastQueue: false }), []);
  const w = privacyReadiness({ relayerCount: 1, kMin: 0, delayMinSec: 60, fastQueue: true });
  assert.equal(w.length, 4);
});
