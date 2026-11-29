// Pure policy helpers for the small-pool server. No I/O, so they can be unit tested.
// Fixed fee tiers: the fee is a function of the pool denomination only. A client
// never picks a fee, so the fee value cannot be used to fingerprint a request.
const FEE_TIERS = { "10000000": 1000000, "1000000000": 10000000 }; // note lamports -> fee lamports

function feeFor(noteLamports, override) {
  const tier = FEE_TIERS[String(noteLamports)];
  if (override != null && override !== "" && !Number.isNaN(+override) && +override !== tier) {
    if (process.env.ALLOW_CUSTOM_FEE !== "1") throw new Error("fee " + override + " is not the fixed tier for this denomination");
    return +override;
  }
  if (tier == null) throw new Error("no fee tier for denomination " + noteLamports);
  return tier;
}

// Choose a relayer at random among eligible ones, avoiding the one used last when
// another is available. This stops one relayer from serving a run of withdraws.
function pickRelayer(eligible, last, rng = Math.random) {
  if (!eligible.length) return null;
  const pool = eligible.length > 1 ? eligible.filter((r) => r !== last) : eligible;
  return pool[Math.floor(rng() * pool.length)];
}

// Reasons the real (non-fast, non-demo) mode is weak. Empty list = no known weakness from config.
function privacyReadiness({ relayerCount, kMin, delayMinSec, fastQueue }) {
  const why = [];
  if (fastQueue) why.push("fast queue (test delays) is on");
  if (relayerCount < 3) why.push("fewer than 3 relayers");
  if (kMin < 10) why.push("k gate below 10");
  if (delayMinSec < 3600) why.push("minimum delay under 1 hour");
  return why;
}
function feeLamportsOrExit(note, override) {
  try { return feeFor(note, override); } catch (e) { console.error("config error:", e.message); process.exit(1); }
}
module.exports = { feeLamportsOrExit, FEE_TIERS, feeFor, pickRelayer, privacyReadiness };
