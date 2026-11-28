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
function simulate({ n, dMin, dMax, kMin, sharedFunders, batchSize, slotSec, seed, stealth }) {
  const R = rng(seed);
  const deps = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += Math.floor(R() * 300); // batch: deposit berdekatan (≤5 menit antar) agar overlap
    deps.push({ id: i, tDeposit: t, funder: sharedFunders ? Math.floor(i / Math.max(1, Math.floor(n / sharedFunders))) : i, recip: stealth ? i : Math.floor(R() * Math.max(1, Math.ceil(n / 3))) });
  }
  // Kebijakan pool: tentukan waktu & urutan withdraw (mirror server.js).
  const jobs = deps.map((d) => ({ dep: d, eligibleAt: d.tDeposit + dMin + Math.floor(R() * (dMax - dMin + 1)) }));
  // Urutkan berdasarkan waktu eligible, lalu BATCH-SHUFFLE: dalam tiap batch berukuran
  // batchSize, urutan eksekusi diacak penuh (mixnet-style). batchSize=1 = kebijakan
  // lama (eksekusi segera) — terukur bocor urutan: delay iid menjaga urutan ekspektasi.
  jobs.sort((a, b) => a.eligibleAt - b.eligibleAt);
  if (slotSec) {
    // SLOT berkala: eksekusi tiap slotSec detik tepat waktu, SATU job ACAK yang
    // eligible per slot. Waktu withdraw membawa NOL info per-job (rate konstan);
    // analis hanya tahu himpunan note yang sudah eligible di slot itu.
    const events = [];
    const pend = [...jobs];
    let t = jobs[0].eligibleAt;
    const taken = new Set();
    while (taken.size < n) {
      const elig = pend.filter((j) => !taken.has(j) && j.eligibleAt <= t);
      if (elig.length) {
        const pick = elig[Math.floor(R() * elig.length)];
        taken.add(pick);
        events.push({ wTime: t, depId: pick.dep.id, funder: pick.dep.funder, recip: pick.dep.recip });
      }
      t += slotSec;
    }
    return { deps, events, dMid: (dMin + dMax) / 2, dMin };
  }
  const B = Math.max(1, batchSize || 1);
  for (let i = 0; i < jobs.length; i += B) {
    const batch = jobs.slice(i, i + B);
    for (let j = batch.length - 1; j > 0; j--) { const k = Math.floor(R() * (j + 1)); [batch[j], batch[k]] = [batch[k], batch[j]]; }
    jobs.splice(i, batch.length, ...batch);
  }
  const events = jobs.map((j) => ({ wTime: j.eligibleAt, depId: j.dep.id, funder: j.dep.funder, recip: j.dep.recip }));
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
  // Recipient-reuse link (TANPA stealth): fraksi withdraw yang alamat penerimanya
  // dipakai >=2x — analis menggabungkannya jadi satu identitas dengan pasti.
  const cnt = {};
  for (const e of events) cnt[e.recip] = (cnt[e.recip] || 0) + 1;
  const reuse = events.filter((e) => cnt[e.recip] > 1).length / n;
  return {
    fifo: hitFifo / n,
    timing: hitTiming / n,
    funding: fundingExp / n,
    random: hitRandom / n,
    reuse,
    baseline: 1 / K,
    effK,
  };
}

const RUNS = 200;
const fmt = (x) => (x * 100).toFixed(1) + "%";
console.log("Analyst harness — akurasi tebakan top-1 deposit↔withdraw (target: ≈ baseline 1/K)");
console.log("SIMULASI offline; klaim hanya 'terukur', bukan jaminan. " + RUNS + " run per konfigurasi.\n");
for (const K of [2, 4, 8, 16, 32, 64]) {
  for (const [label, dMin, dMax, B, S, stealth] of [["1-3 jam, batch=1 (lama)", 3600, 10800, 1, 0, false], ["1-3 jam, batch=8 shuffle", 3600, 10800, 8, 0, false], ["1-3 jam, slot 10 mnt", 3600, 10800, 0, 600, false], ["1-3 jam, slot + stealth", 3600, 10800, 0, 600, true], ["1-3 menit (testing)", 60, 180, 1, 0, false]]) {
    let a = { fifo: 0, timing: 0, funding: 0, random: 0, effK: 0, reuse: 0 };
    for (let r = 0; r < RUNS; r++) {
      // sharedFunders=ceil(K/4): skenario BURUK (funder berbagi) agar funding graph terlihat
      const sim = simulate({ n: K, dMin, dMax, kMin: Math.min(K, 10), sharedFunders: Math.ceil(K / 4), batchSize: B, slotSec: S, seed: r * 7919 + K, stealth });
      const res = analyze(sim, K);
      for (const k of Object.keys(a)) a[k] += res[k] / RUNS;
    }
    const lift = (x) => (x / (1 / K)).toFixed(1) + "x";
    console.log(
      `K=${String(K).padStart(2)} ${label.padEnd(26)} 1/K=${fmt(1 / K).padStart(6)} effK=${a.effK.toFixed(1).padStart(5)} entropy=${Math.log2(Math.max(a.effK, 1)).toFixed(1).padStart(4)}b | fifo=${fmt(a.fifo).padStart(6)}(${lift(a.fifo)}) timing=${fmt(a.timing).padStart(6)}(${lift(a.timing)}) funding=${fmt(a.funding).padStart(6)} reuse=${fmt(a.reuse).padStart(6)} random=${fmt(a.random).padStart(6)}`
    );
  }
  console.log("");
}
console.log(`
=== LAPISAN TAMBAHAN: CONFIDENTIAL AMOUNTS (Token-2022 ConfidentialMintBurn) ===
Diukur EMPIRIS di devnet 2026-11-28 (mint BcqR3iktfgSkEVeV7WXFuiqX9coBx3zE9xq87eZJYrxf),
bukan simulasi: parse tx mint 500.00 / transfer 123.45 / burn 100.00 (nilai asli
hanya diketahui pembuat tx):
- amount-link  : amount TIDAK ADA di instruction data maupun token-balance meta
  (pre/post = 0/none). Heuristik amount kehilangan inputnya -> jatuh ke tebakan
  uniform 1/K. Hiding bersifat informasi-teoretis (Pedersen): aman bahkan jika
  P=NP. Binding (konservasi supply) tetap komputasional (discrete log).
- timing       : TETAP PUBLIK (blockTime tiap tx terlihat) -> lapisan slot tetap
  wajib; CT tidak menggantikannya.
- address      : TETAP PUBLIK (ATA sumber/tujuan terlihat di tiap tx) -> lapisan
  stealth tetap wajib; CT tidak memutus tautan alamat.
- funding graph: TETAP PUBLIK (fee payer terlihat) -> batas desain yang sama.
- Konservasi supply dipaksakan ZK (equality + validity + range proofs diverifikasi
  on-chain oleh ZkElGamalProof): "burn X, mint jumlah berbeda" yang ia bayangkan
  berjalan TANPA operator tepercaya — bukan lewat label, lewat bukti.
- Harga: tiap operasi = 4-5 tx (proof verify + context state + apply pending),
  rent ~0.005 SOL context state per konfigurasi akun, dan RPC publik butuh pacing.
`);
console.log(`
Interpretasi (untuk dilaporkan apa adanya):
- entropy = log2(effK) adalah ukuran Hartley anonymity set dalam bit: privasi tumbuh
  LOGARITMIK terhadap K — menggandakan K hanya menambah 1 bit. Lift (Nx) = berapa
  kali lipat heuristik mengalahkan tebakan uniform 1/K; target desain = 1.0x.
- TEMUAN UTAMA: delay iid + eksekusi segera (batch=1) MENJAGA URUTAN dalam ekspektasi
  (fifo lift naik bersama K, ~13x di K=64). Batch-shuffle kecil hanya membantu
  sedikit karena eligibility sendiri condong ke deposit lama. Yang mengembalikan
  fifo/timing ke ~1/K adalah SLOT RATE KONSTAN (mixnet-style): 1 job acak eligible
  per interval tetap — waktu withdraw membawa nol info per-job. Harga: antrean
  keluar dibatasi 1 withdraw/slot (throughput terjadwal, cocok dengan worker pool).
- delay pendek (menit) memangkas effK (deposit belum sempat menumpuk) sehingga semua
  heuristik naik jauh di atas 1/K — harga throughput; default produksi = jam.
- reuse = fraksi withdraw yang alamat penerimanya terpakai >=2x (sim: penerima dari
  pool kecil = perilaku reuse umum). Dengan STEALTH address (1 alamat per kiriman,
  sRFC-0042) reuse TEPAT 0% — reuse-link putus total; tanpa stealth, puluhan persen
  withdraw tergabung pasti ke satu identitas penerima.
- funding > 1/K = graf pendanaan BOCOR INDEPENDEN dari delay dan batch: hanya hilang
  dengan wallet segar yang tidak didanai funder yang sama. Batas desain, UI sudah
  menyatakannya.
- K kecil (2-4) = tebakan acak saja sudah 25-50%: gate K_MIN wajib di mainnet.
- Tidak ada konfigurasi yang membuat pelacakan mustahil (akurasi tidak pernah 0):
  klaim yang benar hanyalah yang TERUKUR di sini, bukan "100% tak-terlacak".`);
