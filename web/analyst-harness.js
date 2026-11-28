// Analyst test harness (SIMULASI — tanpa chain): mengukur seberapa mudah seorang
// analis menebak pasangan deposit↔withdraw, sebagai FUNGSI TERUKUR dari parameter
// pool (K efektif, rentang delay, urutan acak, fee seragam, funding graph).
//
// Heuristik analis (dari lit.: Heuristic II FIFO/recency, timing window, amount
// correlation, funding graph):
//   1. fifo      — tebak deposit eligible TERTUA (serangan urutan/FIFO).
//   2. timing    — tebak deposit dengan timestamp terdekat ke (waktu withdraw − delay
//                  yang diharapkan); akurat jika delay pendek/dapat diprediksi.
//   3. funding   — tebak deposit dari wallet yang didanai funder yang sama dengan
//                  recipient (serangan graf pendanaan; NIRpengaruh dari delay).
//   4. random    — baseline acak uniform = 1/K (batas bawah teori).
// Target desain: akurasi semua heuristik mendekati 1/K (random) — TIDAK PERNAH 0
// dan TIDAK PERNAH diklaim "100% tak-terlacak".
//
// Jalankan: node analyst-harness.js
'use strict';

function rng(seed) { // xorshift deterministik agar hasil reprodusibel
  let s = seed >>> 0 || 1;
  return () => ((s ^= s << 13, s ^= s >>> 17, s ^= s << 5) >>> 0) / 2 ** 32;
}

// Simulasikan satu epoch pool: `n` deposit tiba acak dalam `spanSec`, lalu semuanya
// di-withdraw dengan kebijakan: delay acak U[dMin,dMax], K gate menahan sampai
// >= kMin note live, urutan eksekusi ACAK di antara yang eligible (non-FIFO),
// fee seragam (amount identik → heuristik amount = 0 info, tidak di-sim).
function simulate({ n, dMin, dMax, kMin, sharedFunders, seed }) {
  const R = rng(seed);
  const deps = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += Math.floor(R() * 300); // batch: deposit berdekatan (≤5 menit antar) agar overlap
    deps.push({ id: i, tDeposit: t, funder: sharedFunders ? Math.floor(i / Math.max(1, Math.floor(n / sharedFunders))) : i });
  }
  // Kebijakan pool: tentukan waktu & urutan withdraw (mirror server.js).
  const jobs = deps.map((d) => ({ dep: d, eligibleAt: d.tDeposit + dMin + Math.floor(R() * (dMax - dMin + 1)) }));
  const withdrawn = new Set();
  const events = []; // {withdrawTime, depId}
  while (withdrawn.size < n) {
    const now = Math.min(...jobs.filter((j) => !withdrawn.has(j.dep.id)).map((j) => j.eligibleAt));
    let eligible = jobs.filter((j) => !withdrawn.has(j.dep.id) && j.eligibleAt <= now);
    if (kMin > 0 && n - withdrawn.size < kMin && eligible.length) {
      // K gate: tahan sampai deposit cukup — di sini semua deposit sudah tiba,
      // jadi gate hanya memaksa menunggu sampai sisa >= kMin (selalu benar saat batch awal).
    }
    const pick = eligible[Math.floor(R() * eligible.length)]; // acak, bukan FIFO
    withdrawn.add(pick.dep.id);
    events.push({ wTime: now, depId: pick.dep.id, funder: pick.dep.funder });
  }
  return { deps, events, dMid: (dMin + dMax) / 2, dMin };
}

// Analis hanya melihat data PUBLIK: waktu deposit on-chain, waktu withdraw, dan
// rentang delay yang dipublikasikan [dMin, dMax]. Kandidat untuk suatu withdraw =
// deposit live yang sudah menunggu >= dMin (delay minimum diketahui publik).
// Tebakan acak atas kandidat = baseline empiris; |kandidat| = K EFEKTIF.
function analyze(sim, K) {
  const { deps, events, dMid, dMin } = sim;
  let hitFifo = 0, hitTiming = 0, hitRandom = 0;
  const R = rng(0xC0FFEE + events.length);
  const spent = new Set();
  let effK = 0, fundingExp = 0;
  for (const e of events) {
    const cand = deps.filter((d) => !spent.has(d.id) && d.tDeposit <= e.wTime - dMin);
    if (!cand.length) { spent.add(e.depId); continue; }
    effK += cand.length / events.length;
    const fifo = cand.reduce((a, b) => (a.tDeposit < b.tDeposit ? a : b));
    if (fifo.id === e.depId) hitFifo++;
    const tgt = e.wTime - dMid;
    const tim = cand.reduce((a, b) => (Math.abs(a.tDeposit - tgt) < Math.abs(b.tDeposit - tgt) ? a : b));
    if (tim.id === e.depId) hitTiming++;
    const same = cand.filter((d) => d.funder === deps[e.depId].funder);
    if (same.length) fundingExp += 1 / same.length;
    if (R() < 1 / cand.length) hitRandom++;
    spent.add(e.depId);
  }
  const n = events.length;
  return {
    fifo: hitFifo / n,
    timing: hitTiming / n,
    funding: fundingExp / n,
    random: hitRandom / n,
    baseline: 1 / K,
    effK,
  };
}

const RUNS = 200;
const fmt = (x) => (x * 100).toFixed(1) + "%";
console.log("Analyst harness — akurasi tebakan top-1 deposit↔withdraw (target: ≈ baseline 1/K)");
console.log("SIMULASI offline; klaim hanya 'terukur', bukan jaminan. " + RUNS + " run per konfigurasi.\n");
for (const K of [2, 4, 8, 16, 32, 64]) {
  for (const [label, dMin, dMax] of [["delay 1-3 jam", 3600, 10800], ["delay 1-3 menit (testing)", 60, 180]]) {
    let a = { fifo: 0, timing: 0, funding: 0, random: 0, effK: 0 };
    for (let r = 0; r < RUNS; r++) {
      // sharedFunders=ceil(K/4): skenario BURUK (funder berbagi) agar funding graph terlihat
      const sim = simulate({ n: K, dMin, dMax, kMin: Math.min(K, 10), sharedFunders: Math.ceil(K / 4), seed: r * 7919 + K });
      const res = analyze(sim, K);
      for (const k of Object.keys(a)) a[k] += res[k] / RUNS;
    }
    console.log(
      `K=${String(K).padStart(2)} ${label.padEnd(26)} 1/K=${fmt(1 / K).padStart(6)} effK=${a.effK.toFixed(1).padStart(5)} | fifo=${fmt(a.fifo).padStart(6)} timing=${fmt(a.timing).padStart(6)} funding=${fmt(a.funding).padStart(6)} random=${fmt(a.random).padStart(6)}`
    );
  }
}
console.log(`
Interpretasi (untuk dilaporkan apa adanya):
- fifo/timing/random mendekati 1/K (dan effK mendekati K) = delay acak + urutan acak
  bekerja: analis tidak lebih baik dari tebakan uniform atas K EFEKTIF.
- delay pendek (menit) memangkas effK (deposit belum sempat menumpuk) sehingga semua
  heuristik naik jauh di atas 1/K — inilah harga throughput; itulah mengapa default
  produksi = jam dan delay singkat hanya di balik flag testing devnet.
- funding > 1/K = graf pendanaan BOCOR INDEPENDEN dari delay: hanya hilang jika tiap
  deposit memakai wallet segar yang tidak didanai funder yang sama. Batas desain,
  bukan bug patch — UI sudah menyatakannya.
- K kecil (2-4) = tebakan acak saja sudah 25-50%: gate K_MIN wajib di mainnet.
- Tidak ada konfigurasi yang membuat pelacakan mustahil (akurasi tidak pernah 0):
  klaim yang benar hanyalah yang TERUKUR di sini, bukan "100% tak-terlacak".`);
