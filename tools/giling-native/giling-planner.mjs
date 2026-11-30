// GILING planner (reference implementation). EXPERIMENT. No dependencies.
// Units: SOL, hours. Profile = { rates: {denom: SOL_per_hour_mean}, diurnal: number[24] (mean 1), tz0: hour-of-day at t=0 }.
// rates must be INDEPENDENT flow only (caller removes flow attributable to the sender's own funder cluster).

const HOUR_MULT = (prof, t) => {
  const h = Math.floor(((t + prof.tz0) % 24 + 24) % 24);
  return prof.diurnal[h];
};
const totalRate = (prof) => Object.values(prof.rates).reduce((a, b) => a + b, 0);

// Expected independent background volume (SOL) for denomination set `denoms` in [t0, t0+L]. denoms=null => all.
export function backgroundVolume(prof, L, t0 = 0, denoms = null) {
  const keys = denoms ?? Object.keys(prof.rates).map(Number);
  const r = keys.reduce((a, d) => a + (prof.rates[d] ?? 0), 0);
  let acc = 0, t = t0, left = L;
  while (left > 1e-12) {
    const step = Math.min(left, Math.floor(t) + 1 - t || 1);
    acc += r * HOUR_MULT(prof, t) * step;
    t += step; left -= step;
  }
  return acc;
}

// (c) Achievable guess probability for a wait cap. Lower bound for ANY strategy: V/(V+B).
export const achievableP = (V, prof, L, t0 = 0) => V / (V + backgroundVolume(prof, L, t0));

// (b) Smallest wait L such that V/(V+B(L)) <= P. Returns Infinity if rate is 0. maxL guards runaway.
export function requiredWait(V, prof, P = 0.01, t0 = 0, maxL = 24 * 365) {
  const need = V * (1 / P - 1);
  if (totalRate(prof) <= 0) return Infinity;
  let acc = 0, t = t0;
  const r = totalRate(prof);
  while (t - t0 < maxL) {
    const step = Math.floor(t) + 1 - t || 1;
    const inc = r * HOUR_MULT(prof, t) * step;
    if (acc + inc >= need) return (t - t0) + step * (need - acc) / inc;
    acc += inc; t += step;
  }
  return Infinity;
}

// (a) Grain plan mirroring the background VOLUME mix. Largest-remainder rounding in grain units.
// Returns {plan:{d:n}, dust, perDenomVolume}. dust = V that cannot be made of available denominations (< smallest denom).
export function mirrorPlan(V, prof) {
  const ds = Object.keys(prof.rates).map(Number).sort((a, b) => b - a);
  const R = totalRate(prof);
  const target = {}; for (const d of ds) target[d] = V * prof.rates[d] / R;
  const plan = {}; let used = 0;
  for (const d of ds) { plan[d] = Math.floor(target[d] / d + 1e-9); used += plan[d] * d; }
  let rem = +(V - used).toFixed(9);
  // give remaining volume to denominations with the largest deficit (target - allocated) that fit
  for (;;) {
    let best = null, bestDef = -1;
    for (const d of ds) {
      if (d <= rem + 1e-9) { const def = target[d] - plan[d] * d; if (def > bestDef) { bestDef = def; best = d; } }
    }
    if (best === null) break;
    plan[best] += 1; rem = +(rem - best).toFixed(9);
  }
  const perDenomVolume = {}; for (const d of ds) perDenomVolume[d] = plan[d] * d;
  return { plan, dust: rem, perDenomVolume };
}

// Worst-case guess probability of a concrete plan: max over denominations of V_d/(V_d + B_d(L)).
export function planP(planObj, prof, L, t0 = 0) {
  let worst = 0, worstD = null;
  for (const [d, vol] of Object.entries(planObj.perDenomVolume)) {
    if (vol <= 0) continue;
    const Bd = backgroundVolume(prof, L, t0, [Number(d)]);
    const p = vol / (vol + Bd);
    if (p > worst) { worst = p; worstD = Number(d); }
  }
  return { P: worst, binding: worstD };
}

// (d) fee line: N exits * fixed + proportional.
export function feeLine(planObj, V, phi0, phiP) {
  const N = Object.values(planObj.plan).reduce((a, b) => a + b, 0);
  return { exits: N, fixed: N * phi0, proportional: phiP * V, total: N * phi0 + phiP * V };
}

// (b) per-grain release times: density proportional to the denomination's rate profile over [t0, t0+L]. iid inverse-CDF.
export function scheduleTimes(planObj, prof, L, t0 = 0, rng = Math.random) {
  const out = [];
  const hours = Math.ceil(L);
  for (const [dStr, n] of Object.entries(planObj.plan)) {
    const d = Number(dStr); if (!n) continue;
    // cumulative weights per hour-slice
    const cum = [0]; const slices = [];
    for (let i = 0; i < hours; i++) {
      const a = t0 + i, b = Math.min(t0 + L, a + 1);
      if (b <= a) break;
      const w = HOUR_MULT(prof, a) * (b - a); slices.push([a, b]); cum.push(cum[cum.length - 1] + w);
    }
    const Z = cum[cum.length - 1];
    for (let k = 0; k < n; k++) {
      const u = rng() * Z; let j = 0; while (cum[j + 1] < u) j++;
      const [a, b] = slices[j]; const f = (u - cum[j]) / (cum[j + 1] - cum[j]);
      out.push({ denom: d, t: a + f * (b - a) });
    }
  }
  return out.sort((x, y) => x.t - y.t);
}

// (e) Honest status. Uses a lower confidence bound of the traffic rate, caller passes counts for the LCB helper.
export function rateLCB(count, hours, z = 1.64) { return Math.max(0, count - z * Math.sqrt(count)) / hours; }
export function status(P) { return P <= 0.011 ? 'green' : P <= 0.10 ? 'amber' : 'red'; }

// Main entry for the UI.
export function quote({ V, prof, P = 0.01, maxWait = null, phi0 = 0.006, phiP = 0.0035, t0 = 0 }) {
  const plan = mirrorPlan(V, prof);
  const Lreq = requiredWait(V, prof, P, t0);
  const L = maxWait == null ? Lreq : Math.min(maxWait, Lreq);
  const bound = achievableP(V, prof, L, t0);       // best possible for any strategy at this wait
  const planned = planP(plan, prof, L, t0);        // what this concrete plan reaches
  const fee = feeLine(plan, V, phi0, phiP);
  const capped = maxWait != null && maxWait < Lreq;
  const Pshown = Math.max(bound, planned.P);       // never promise better than the concrete plan delivers
  let message;
  if (!isFinite(Lreq)) message = `Traffic is zero. A ${V} SOL send is not hidden at all; guess probability would be 100%.`;
  else if (capped) message = `With your ${maxWait} h cap the best guess probability is about ${(Pshown*100).toFixed(1)}% (target ${(P*100).toFixed(1)}% needs ${Lreq.toFixed(1)} h at current traffic).`;
  else message = `About ${(Pshown*100).toFixed(1)}% guess probability, last grain in about ${L.toFixed(1)} h.`;
  return { plan, requiredWaitHours: Lreq, waitHours: L, boundP: bound, planP: planned.P, bindingDenom: planned.binding,
           shownP: Pshown, status: status(Pshown), fee, message,
           note: 'EXPERIMENT. Assumes background rates are independent of the sender; estimate, not a guarantee.' };
}
