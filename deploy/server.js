// Privacy Pool — local web server (localhost demo, single trust domain).
// Server = proving backend + relayer (produksi: proving client-side, relayer network).
// Semua operasi kripto lewat spc CLI yang SUDAH TERUJI (bukan reimplementasi).
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { execFileSync, spawnSync, spawn } = require("child_process");

const HOME = os.homedir();
const ROOT = path.join(HOME, "privacy-solana");
const WEBKEYS = path.join(ROOT, "web", "keys");
const PUBLIC = path.join(ROOT, "web", "public");
const SOLBIN = path.join(HOME, ".local/share/solana/install/active_release/bin");
// Konfigurasi jaringan via env: LOCAL (default) atau DEVNET asli
const RPC = process.env.RPC_URL || "http://127.0.0.1:8899";
const NETWORK = process.env.NETWORK || (RPC.includes("devnet") ? "devnet" : "local");

const PROG_ID_FILE = path.join(ROOT, "target/deploy/shielded_pool-keypair.json");
let PROGRAM_ID = process.env.PROG_ID || "";
if (!PROGRAM_ID) {
  try { PROGRAM_ID = execFileSync(path.join(SOLBIN, "solana-keygen"), ["pubkey", PROG_ID_FILE]).toString().trim(); } catch {}
}

const ENV = {
  ...process.env,
  SPC_PROGRAM_ID: PROGRAM_ID,
  SPC_CIRCUIT_DIR: path.join(ROOT, "circuits/withdraw"),
  GNARK_VERIFIER_BIN: path.join(HOME, "sunspot-repo/gnark-solana/crates/verifier-bin"),
  PATH: `${SOLBIN}:${process.env.PATH || ""}`,
  RPC_URL: RPC,
};

// Wallet: env override (devnet: keys-devnet) atau default web/keys (local)
const PAYER = process.env.PAYER || path.join(WEBKEYS, "payer.json");
const RELAYER = process.env.RELAYER || path.join(WEBKEYS, "relayer.json");
const NOTES = process.env.NOTES || path.join(WEBKEYS, "notes.json");

function ensureWallets() {
  for (const f of [PAYER, RELAYER]) {
    if (!fs.existsSync(f)) {
      execFileSync(path.join(SOLBIN, "solana-keygen"), ["new", "-o", f, "--no-bip39-passphrase", "--force"], { env: ENV });
    }
  }
  if (!fs.existsSync(NOTES)) fs.writeFileSync(NOTES, "[]");
}
ensureWallets();

function spc(args) {
  return spawnSync(SPC_PATH(), args, { encoding: "utf8", env: ENV, cwd: ROOT });
}
function SPC_PATH() { return path.join(ROOT, "client/target/release/spc"); }

const _memoA = new Map();
async function memoAsync(key, ttlMs, fn) { const h = _memoA.get(key); if (h && Date.now() - h.t < ttlMs) return h.v; const v = await fn(); _memoA.set(key, { t: Date.now(), v }); return v; }
const _memo = new Map();
function memo(key, ttlMs, fn) { const h = _memo.get(key); if (h && Date.now() - h.t < ttlMs) return h.v; const v = fn(); _memo.set(key, { t: Date.now(), v }); return v; }
function sol(args) {
  return spawnSync(path.join(SOLBIN, "solana"), args, { encoding: "utf8", env: { ...ENV, RPC_URL: RPC } });
}

function poolPda() {
  // PDA ["pool"] atas program id — standard findProgramAddress (bump 255 turun).
  // FIX v8: dua bug lama — (1) PROGRAM_ID di-decode "base64" padahal base58;
  // (2) isOnCurve lama logikanya TERBALIK (mengembalikan PDA yang on-curve → alamat salah).
  const pid = b58dec(PROGRAM_ID);
  for (let nonce = 255; nonce >= 0; nonce--) {
    const h = crypto.createHash("sha256")
      .update(Buffer.from("pool")).update(Buffer.from([nonce])).update(pid)
      .update(Buffer.from("ProgramDerivedAddress")).digest();
    if (!isOnCurve(h)) return { pda: bs58(h), bump: nonce };
  }
  throw new Error("PDA tidak ditemukan");
}

// ---- minimal base58 ----
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function bs58(buf) {
  let n = BigInt("0x" + buf.toString("hex")), s = "";
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = "1" + s; else break; }
  return s;
}
function b58dec(s) {
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(B58.indexOf(c));
  let hex = n.toString(16).padStart(2, "0");
  if (hex.length % 2) hex = "0" + hex;
  return Buffer.from(hex, "hex");
}

// ---- ed25519 on-curve check (decompression RFC 8032: x²v ≡ u (mod p)) ----
// FIX v8: menggantikan versi lama yang terbalik + tidak mem-mask bit tanda.
function isOnCurve(p) {
  const P = 2n ** 255n - 19n;
  const d = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
  const bytes = Buffer.from(p);
  bytes[31] &= 0x7f; // buang bit tanda x
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(bytes[i]);
  if (y >= P) return false;
  const y2 = (y * y) % P;
  const u = (y2 - 1n + P) % P;          // y² - 1
  const v = ((d * y2) % P + 1n) % P;    // d·y² + 1
  let x = u * modPow(v, 3n, P) % P * modPow(u * modPow(v, 7n, P) % P, (P - 5n) / 8n, P) % P;
  const ok = () => ((x * x % P) * v) % P === u;
  if (ok()) return true;
  x = x * modPow(2n, (P - 1n) / 4n, P) % P; // kalikan sqrt(-1)
  return ok();
}
function modPow(b, e, m) {
  let r = 1n; b %= m;
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; }
  return r;
}

// ---- helpers ----
function notes() { return JSON.parse(fs.readFileSync(NOTES, "utf8")); }
function saveNotes(n) { fs.writeFileSync(NOTES, JSON.stringify(n, null, 1)); }

function json(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj, null, 1));
}
function body(req) {
  return new Promise((resolve) => {
    let d = "";
    req.on("data", (c) => (d += c));
    req.on("end", () => { try { resolve(JSON.parse(d || "{}")); } catch { resolve({}); } });
  });
}

// ---- server ----
// DEMO PUBLIK (opsional): set DEMO_CODE untuk mewajibkan kode akses dan
// mengunci surface ke deposit-only. Endpoint yang memakai wallet server
// (deposit/server, send, privatesend, airdrop, keypad, bw/*) diblok; withdraw
// sungguhan diblok (attack lab tetap jalan = negative tests gratis).
// Tidak ada wallet bernilai nyata di balik mode ini.
const DEMO_CODE = process.env.DEMO_CODE || "";
const DEMO_BLOCKED = ["/api/airdrop", "/api/keypad/new", "/api/deposit/server", "/api/send", "/api/bw/new", "/api/bw/secret", "/api/bw/backup", "/api/privatesend"];
// ---- one-click private send: fee + antrean withdraw tertunda ----
// Fee relayer diambil dari jumlah kirim (penerima terima note − fee) — sudah
// didukung on-chain (amount = DEPOSIT_LAMPORTS − fee); di sini fee di-set eksplisit
// karena default CLI spc = 0.
const NOTE_LAMPORTS = parseInt(process.env.POOL_NOTE_LAMPORTS || "1000000000", 10);
const FEE_LAMPORTS = parseInt(process.env.POOL_FEE_LAMPORTS || "0", 10) || Math.min(Math.floor(NOTE_LAMPORTS / 100), 10_000_000); // default 1%, cap 0.01 SOL
// Delay acak sebelum withdraw (privasi waktu). DEFAULT JAM — korelasi menit mudah
// dilacak (lit.: FIFO/recency heuristic). Override singkat HANYA untuk testing devnet
// (WITHDRAW_DELAY_*_SEC eksplisit, atau DEVNET_FAST_QUEUE=1).
const FAST_QUEUE = process.env.DEVNET_FAST_QUEUE === "1";
const WD_MIN = parseInt(process.env.WITHDRAW_DELAY_MIN_SEC || (FAST_QUEUE ? "60" : "3600"), 10);
const WD_MAX = parseInt(process.env.WITHDRAW_DELAY_MAX_SEC || (FAST_QUEUE ? "180" : "10800"), 10);
// Throughput: worker pool PARALEL (cap env). Delay privasi terpisah dari proving —
// antrean tidak serial: banyak pengguna tidak menumpuk menunggu proving satu-satu.
const WORKERS = Math.max(1, parseInt(process.env.PROVE_WORKERS || "3", 10));
// MODE SLOT (mixnet-style, TERUKUR di analyst-harness.js): eksekusi 1 job acak eligible
// per interval tetap. Waktu withdraw membawa nol info per-job (rate konstan) — delay iid
// + eksekusi segera terukur MENJAGA urutan deposit (fifo lift ~13x di K=64). 0 = nonaktif.
const SLOT_SEC = parseInt(process.env.WITHDRAW_SLOT_SEC || "0", 10);
let LAST_FIRE_AT = 0;
let PUMPING = false;
// Multi-relayer: daftar keypair relayer (RELAYER_KEYPAIRS, koma-separasi). Withdraw
// memilih relayer ACAK per job — memecah pola "semua withdraw dari 1 alamat relayer".
// JUJUR: alamat relayer tetap publik; analis bisa meng-cluster lewat sumber pendanaan
// gas. Tiap relayer butuh gas sendiri. Tor-friendly: server bind 127.0.0.1 (bisa di
// belakang hidden service/cloudflared); RPC tetap melihat IP server — untuk produksi
// pakai RPC sendiri atau proxy.
const RELAYER_PATHS = (process.env.RELAYER_KEYPAIRS || "").split(",").map((s) => s.trim()).filter(Boolean);
if (!RELAYER_PATHS.length) RELAYER_PATHS.push(RELAYER);
// Gate efektif-K: withdraw DITAHAN sampai anonymity set >= K_MIN (0 = nonaktif;
// produksi disarankan 10+). Fee SERAGAM untuk semua withdraw (output identik).
// default K_MIN: 0 hanya untuk uji cepat devnet (DEVNET_FAST_QUEUE=1); mode nyata (jeda jam-an) default 10
const K_MIN = parseInt(process.env.POOL_K_MIN || (process.env.DEVNET_FAST_QUEUE === "1" ? "0" : "10"), 10);
const MIN_RELAYER = parseInt(process.env.MIN_RELAYER_LAMPORTS || "3000000", 10);
const PROVE_EST = parseInt(process.env.PROVE_EST_SEC || "30", 10);
const WQ = new Map(); let WQ_SEQ = 1; let RUNNING = 0;
// v6: antrean withdraw DURABLE — disimpan ke disk, dipulihkan saat server restart (job yang sedang jalan diulang).
const QFILE = path.join(WEBKEYS, "queue.json");
try {
  const saved = JSON.parse(fs.readFileSync(QFILE, "utf8"));
  for (const j of saved.jobs || []) { if (j.status === "running") j.status = "scheduled"; WQ.set(j.id, j); }
  WQ_SEQ = Math.max(saved.seq || 1, ...[...WQ.keys()].map((k) => k + 1), 1);
} catch {}
let _qLast = "";
setInterval(() => { try { const t = JSON.stringify({ seq: WQ_SEQ, jobs: [...WQ.values()] }); if (t !== _qLast) { fs.writeFileSync(QFILE, t, { mode: 0o600 }); _qLast = t; } } catch {} }, 2000).unref();
let K_CACHE = { k: null, at: 0 };
const RPC_LIST = (process.env.RPC_URLS || RPC + ",https://devnet.rpcpool.com").split(",").map((x) => x.trim()).filter(Boolean);
async function rpcPost(method, params) {
  let last;
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(RPC_LIST[i % RPC_LIST.length], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15000) });
      if (r.status === 429 || r.status >= 500) { last = "http " + r.status; await new Promise((x) => setTimeout(x, 500 * (i + 1))); continue; }
      const d = await r.json();
      if (d.error) throw new Error(d.error.message || "rpc error");
      return d.result;
    } catch (e) { last = e; if (/rpc error|Invalid|invalid/.test(String(e.message))) throw e; await new Promise((x) => setTimeout(x, 400 * (i + 1))); }
  }
  throw new Error("rpc gagal setelah retry: " + (last && last.message || last));
}
// Cache state pool (append-only → aman di-cache 20 dtk): K = next_index − nullifier PDA.
async function fetchK() {
  if (K_CACHE.k != null && Date.now() - K_CACHE.at < 20000) return K_CACHE.k;
  try {
    const { pda } = poolPda();
    const acc = await rpcPost("getAccountInfo", [pda, { encoding: "base64" }]);
    const buf = Buffer.from(acc.value.data[0], "base64");
    const next = Number(buf.readBigUInt64LE(9));
    const np = await rpcPost("getProgramAccounts", [PROGRAM_ID, { filters: [{ dataSize: 41 }] }]);
    K_CACHE = { k: next - np.length, at: Date.now() };
  } catch {}
  return K_CACHE.k;
}
function spcAsync(args) {
  return new Promise((resolve) => {
    const p = spawn(SPC_PATH(), args, { env: ENV, cwd: ROOT });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    const killer = setTimeout(() => { out += "\nTIMEOUT: prover/withdraw melebihi 240 detik, dihentikan"; try { p.kill("SIGKILL"); } catch {} }, 240000);
    p.on("close", (code) => { clearTimeout(killer); resolve({ status: code, out }); });
  });
}
async function runWithdrawJob(j) {
  j.status = "running"; j.startedAt = Date.now();
  let rpath = RELAYER_PATHS[Math.floor(Math.random() * RELAYER_PATHS.length)];
  // pilih relayer yang masih punya gas (acak di antara yang cukup)
  try {
    const ok = [];
    for (const rp of RELAYER_PATHS) { const pub = readKeypairPub(rp); const bal = await memoAsync("rbal:" + pub, 15000, async () => (await rpcPost("getBalance", [pub])).value); if (bal >= MIN_RELAYER) ok.push(rp); }
    if (ok.length) rpath = ok[Math.floor(Math.random() * ok.length)];
  } catch {}
  try { j.relayer = readKeypairPub(rpath); } catch {}
  if (DEMO_CODE && !process.env.REAL_WITHDRAW) {
    // DEMO PUBLIK: SIMULASI yang JELAS — tidak pernah withdraw sungguhan di sini.
    j.status = "simulated";
    j.note = "SIMULASI (demo publik): proving key hanya ada di PC pemilik. Jalankan website ini di PC (bash start-web-devnet.sh) — langkah ini benar-benar mengirim " + ((NOTE_LAMPORTS - j.fee) / 1e9) + " SOL ke wallet B di sana.";
    return;
  }
  // Cek gas relayer TERPILIH SEBELUM proving — gagal cepat dengan pesan jelas.
  try {
    const bal = await rpcPost("getBalance", [j.relayer || readKeypairPub(rpath)]);
    if (bal.value < MIN_RELAYER) {
      j.status = "error"; j.error = "relayer " + (j.relayer || "?").slice(0, 8) + "… kehabisan gas (<" + MIN_RELAYER + " lamports) — top up relayer, lalu jadwalkan ulang"; return;
    }
  } catch {}
  const r = await spcAsync(["--wallet", rpath, "--keystore", NOTES, "--rpc", RPC, "withdraw", "--note", String(j.noteIndex), "--recipient", j.recipient, "--fee", String(j.fee)]);
  const out = r.out;
  if (r.status === 0) {
    j.status = "done";
    j.sig = (out.match(/✓ withdraw: (\S+)/) || [])[1] || null;
    const nn = notes(); if (nn[j.noteIndex]) { nn[j.noteIndex].recipient = j.recipient; saveNotes(nn); }
  } else {
    const transient = /ROOT MISMATCH|missing leaf|429|rate|rpc failed|fetch failed|timeout|TIMEOUT|ECONN|ETIMEDOUT|blockhash|missing leaf|socket|network|Unable to confirm|was not confirmed/i.test(out) && !/Error Code: \w+/.test(out);
    j.attempts = (j.attempts || 0) + 1;
    if (transient && j.attempts < 5) {
      j.status = "scheduled"; j.createdAt = Date.now(); j.etaSec = 8 * j.attempts + Math.floor(Math.random() * 10); j.lastError = out.slice(-160);
    } else {
      j.status = "error"; j.errorCode = (out.match(/Error Code: (\w+)/) || [])[1] || null; j.error = out.slice(-400);
    }
  }
}
// Pompa antrean: syarat eksekusi = delay privasi SUDAH lewat DAN K >= K_MIN.
// Mode slot: maksimal 1 job per slot; pilihan ACAK di antara yang eligible.
// Mode non-slot: worker memilih ACAK (bukan FIFO vs urutan deposit).
async function pumpQueue() {
  if (PUMPING || RUNNING >= WORKERS) return;
  const now = Date.now();
  if (SLOT_SEC > 0 && LAST_FIRE_AT && now - LAST_FIRE_AT < SLOT_SEC * 1000) return;
  const cands = [...WQ.values()].filter((j) => (j.status === "scheduled" || j.status === "awaiting-k") && now - j.createdAt >= j.etaSec * 1000);
  if (!cands.length) return;
  PUMPING = true; // kunci: cek-rate → pilih → set LAST_FIRE_AT atomik thd pompa lain
  try {
    const j = cands[Math.floor(Math.random() * cands.length)];
    if (K_MIN > 0) {
      const k = await fetchK();
      if (k == null || k < K_MIN) { j.status = "awaiting-k"; j.k = k; j.kMin = K_MIN; return; }
    }
    LAST_FIRE_AT = Date.now(); // rate konstan: minimal SLOT_SEC antar withdraw saat ada backlog
    RUNNING++;
    runWithdrawJob(j).finally(() => { RUNNING--; setTimeout(pumpQueue, 500); });
  } finally { PUMPING = false; }
}
setInterval(pumpQueue, 5000).unref();
function queueInfo(j) {
  const eligibleAhead = [...WQ.values()].filter((o) => o.id !== j.id && (o.status === "scheduled" || o.status === "awaiting-k") && Date.now() - o.createdAt >= o.etaSec * 1000).length;
  return { workers: WORKERS, running: RUNNING, kMin: K_MIN, k: K_CACHE.k, delayRangeSec: [WD_MIN, WD_MAX], eligibleAhead,
    slotSec: SLOT_SEC, nextSlotInSec: SLOT_SEC > 0 && LAST_FIRE_AT ? Math.max(0, Math.ceil((LAST_FIRE_AT + SLOT_SEC * 1000 - Date.now()) / 1000)) : 0,
    etaRemainingSec: Math.max(0, Math.ceil((j.createdAt + j.etaSec * 1000 - Date.now()) / 1000)),
    etaProveSec: Math.ceil((eligibleAhead + 1) / WORKERS) * PROVE_EST };
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  // normalize-path: lowercase, collapse slashes, strip trailing slash BEFORE any block check,
  // so case/slash variants cannot reach a handler the block list names.
  try {
    let np = decodeURIComponent(url.pathname).toLowerCase().replace(/\/{2,}/g, "/");
    if (np.length > 1) np = np.replace(/\/+$/, "");
    url.pathname = np;
  } catch (e) { res.writeHead(400); return res.end("bad path"); }
  if (DEMO_CODE) {
    const cookie = req.headers.cookie || "";
    if (url.searchParams.get("code") === DEMO_CODE) {
      res.setHeader("Set-Cookie", `demo=${DEMO_CODE}; Path=/; HttpOnly; SameSite=Lax`);
    } else if (!cookie.split(";").some((c) => c.trim() === `demo=${DEMO_CODE}`)) {
      res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" });
      return res.end("<h3>Demo privat — butuh kode akses.</h3><p>Minta link lengkap ke pemilik demo.</p>");
    }
    // Host demo (tanpa prover): blok juga endpoint yang membuat deposit/note, menjalankan perintah server, atau membaca file wallet.
    const DEMO_ONLY_BLOCKED = ["/api/deposit/prep", "/api/note/new", "/api/note/newbatch", "/api/graphtrace", "/api/analyst", "/api/verdict", "/api/bw/restore", "/api/ui-state"];
    const ALWAYS_BLOCKED = ["/api/graphtrace", "/api/analyst", "/api/verdict", "/api/bw/restore", "/api/ui-state"];
    if (ALWAYS_BLOCKED.includes(url.pathname) || (!process.env.REAL_WITHDRAW && DEMO_ONLY_BLOCKED.includes(url.pathname))) {
      return json(res, 403, { error: "dinonaktifkan di host demo (tanpa prover): tidak ada deposit atau note baru di sini" });
    }
    if (DEMO_BLOCKED.includes(url.pathname)) {
      return json(res, 403, { error: "dinonaktifkan di demo publik (deposit-only, tanpa wallet server)" });
    }
    // Public pool data only (commitments in leaf order). Lets a client build its own Merkle path.
    if (url.pathname === "/api/leaves" && req.method === "GET") {
      try {
        const out = await memoAsync("leaves", 8000, async () => (await spcAsync(["leaves"])).out);
        const arr = JSON.parse(out.trim().split("\n").pop());
        return json(res, 200, { leaves: arr, programId: PROGRAM_ID });
      } catch (e) { return json(res, 500, { error: "leaves unavailable" }); }
    }
    // Mailbox: stores ONLY opaque ciphertext addressed to a pseudonymous id (hash of a receive key).
    // The server cannot read it and does not learn sender, recipient address or amount from it.
    if (url.pathname === "/api/mailbox") {
      const MB = path.join(WEBKEYS, "mailbox.json");
      const load = () => { try { return JSON.parse(fs.readFileSync(MB, "utf8")); } catch { return {}; } };
      if (req.method === "GET") {
        const id = url.searchParams.get("id") || "";
        if (!/^[0-9a-f]{32}$/.test(id)) return json(res, 400, { error: "bad id" });
        return json(res, 200, { ok: true, blobs: load()[id] || [] });
      }
      if (req.method === "POST") {
        const b = await body(req);
        if (!/^[0-9a-f]{32}$/.test(b.id || "") || !b.blob || JSON.stringify(b.blob).length > 4096) return json(res, 400, { error: "bad mailbox post" });
        const all = load(); const n = Object.values(all).reduce((a, v) => a + v.length, 0);
        if (n >= 5000) return json(res, 429, { error: "mailbox full" });
        (all[b.id] = all[b.id] || []).push(b.blob); fs.writeFileSync(MB, JSON.stringify(all), { mode: 0o600 });
        return json(res, 200, { ok: true });
      }
    }
    // Blind relay: accepts ONLY public inputs + proof (built on the client). No note secrets,
    // no note index. The relayer pays gas; the client chooses when to call this (its own delay).
    if (url.pathname === "/api/relay" && req.method === "POST") {
      if (!process.env.REAL_WITHDRAW) return json(res, 403, { error: "real relay disabled" });
      const b = await body(req);
      const hex = (v, n) => typeof v === "string" && /^[0-9a-f]+$/i.test(v) && (n ? v.length === n * 2 : v.length > 0 && v.length <= 4096);
      if (!(hex(b.root, 32) && hex(b.nullifier_hash, 32) && hex(b.recipient_hash, 32) && hex(b.proof) && typeof b.recipient === "string" && Number.isInteger(b.fee)))
        return json(res, 400, { error: "bad bundle: need root, nullifier_hash, recipient_hash (32-byte hex), proof (hex), recipient, fee" });
      if (b.fee !== FEE_LAMPORTS) return json(res, 400, { error: "fee must equal the pool fee " + FEE_LAMPORTS });
      if (K_MIN > 0) { const k = await fetchK(); if (k == null || k < K_MIN) return json(res, 425, { error: "anonymity set too small: K=" + k + " < " + K_MIN + ". Try again later.", retryable: true, k, kMin: K_MIN }); }
      const own = new Set([readKeypairPub(PAYER), readKeypairPub(RELAYER), ...RELAYER_PATHS.map((p) => { try { return readKeypairPub(p); } catch { return ""; } })]);
      if (own.has(b.recipient)) return json(res, 400, { error: "recipient is a depositor or relayer wallet: use a fresh address" });
      try { const sg = await rpcPost("getSignaturesForAddress", [b.recipient, { limit: 1 }]); if (Array.isArray(sg) && sg.length) return json(res, 400, { error: "recipient already has on-chain history: use a fresh address", code: "RECIPIENT_NOT_FRESH" }); } catch {}
      const rp = RELAYER_PATHS.length ? RELAYER_PATHS[Math.floor(Math.random() * RELAYER_PATHS.length)] : RELAYER;
      const tf = path.join(os.tmpdir(), "relay-" + crypto.randomBytes(8).toString("hex") + ".json");
      fs.writeFileSync(tf, JSON.stringify({ root: b.root, nullifier_hash: b.nullifier_hash, recipient: b.recipient, recipient_hash: b.recipient_hash, fee: b.fee, proof: b.proof }), { mode: 0o600 });
      const r = await spcAsync(["--wallet", rp, "--keystore", NOTES, "--rpc", RPC, "relay", "--bundle", tf]);
      try { fs.unlinkSync(tf); } catch {}
      const sig = (r.out.match(/✓ withdraw: (\S+)/) || [])[1] || null;
      if (r.status === 0 && sig) return json(res, 200, { ok: true, sig });
      return json(res, 400, { ok: false, error: (r.out.match(/Error Code: (\w+)/) || [])[1] || "relay failed" });
    }

    if (url.pathname === "/api/withdraw" && req.method === "POST") {
      const b0 = await body(req);
      // Demo publik: withdraw langsung diblok; withdraw TERJADWAL (one-click) jalan
      // tapi dieksekusi sebagai SIMULASI berlabel jelas (lihat runWithdrawJob).
      if (!b0.attack && !b0.delaySec && b0.delaySec !== 0) return json(res, 403, { error: "withdraw sungguhan dinonaktifkan di demo publik — attack lab (negative tests) tetap bisa" });
      req._demoBody = b0; // body sudah terkonsumsi — teruskan ke handler
    }
  }
  try {
    // ---- static ----
    const NOCACHE = { "Cache-Control": "no-store, must-revalidate" };
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...NOCACHE });
      return res.end(fs.readFileSync(path.join(PUBLIC, "index.html")));
    }
    if (req.method === "GET" && url.pathname === "/app.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", ...NOCACHE });
      return res.end(fs.readFileSync(path.join(PUBLIC, "app.js")));
    }
    // static vendor files (path-traversal guard)
    if (req.method === "GET" && url.pathname.startsWith("/vendor/")) {
      const f = path.normalize(path.join(PUBLIC, url.pathname));
      if (!f.startsWith(PUBLIC)) return json(res, 403, { error: "forbidden" });
      if (fs.existsSync(f) && fs.statSync(f).isFile()) {
        const mime = { ".js": "application/javascript", ".html": "text/html; charset=utf-8", ".css": "text/css", ".wasm": "application/wasm" }[path.extname(f)] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": mime });
        return res.end(fs.readFileSync(f));
      }
      return json(res, 404, { error: "not found" });
    }

    // ---- API ----
    if (url.pathname === "/api/status") {
      // non-blocking: balas dari cache, segarkan di latar belakang (spawnSync memblokir event loop)
      if (global.__alive === undefined) global.__alive = true;
      if (!global.__aliveT || Date.now() - global.__aliveT > 30000) { global.__aliveT = Date.now(); rpcPost("getHealth", []).then(() => (global.__alive = true), () => (global.__alive = false)); }
      const alive = global.__alive;
      const { pda } = poolPda();
      return json(res, 200, {
        validator: alive,
        network: NETWORK,
        rpcUrl: RPC,
        programId: PROGRAM_ID,
        poolPda: pda,
        demo: !!DEMO_CODE && !process.env.REAL_WITHDRAW,
        noteLamports: NOTE_LAMPORTS,
        feeLamports: FEE_LAMPORTS,
        withdrawDelaySec: [WD_MIN, WD_MAX],
        fastQueue: FAST_QUEUE,
        workers: WORKERS,
        kMin: K_MIN,
        feeUniform: true,
        relayerCount: RELAYER_PATHS.length,
        payer: readKeypairPub(PAYER),
        relayer: readKeypairPub(RELAYER),
        payerBalance: memo("pb", 30000, () => sol(["--url", RPC, "balance", readKeypairPub(PAYER)]).stdout.trim()),
        relayerBalance: memo("rb", 30000, () => sol(["--url", RPC, "balance", readKeypairPub(RELAYER)]).stdout.trim()),
      });
    }

    if (url.pathname === "/api/airdrop" && req.method === "POST") {
      const b = await body(req);
      const to = b.address || readKeypairPub(PAYER);
      const r = sol(["--url", RPC, "airdrop", "5", to]);
      return json(res, 200, { ok: r.status === 0, out: r.stdout + r.stderr });
    }

    if (url.pathname === "/api/keypad/new" && req.method === "POST") {
      ensureWallets();
      const r = sol(["--url", RPC, "airdrop", "5", readKeypairPub(PAYER)]);
      return json(res, 200, { pubkey: readKeypairPub(PAYER), funded: r.status === 0 });
    }

    if (url.pathname === "/api/note/newbatch" && req.method === "POST") {
      const b = await body(req); const cnt = Math.max(1, Math.min(20, parseInt(b.count || "1", 10)));
      // mutex: indeks + tulis keystore tidak boleh berebut antar-request
      const prevLock = global.__NB_LOCK || Promise.resolve(); let unlock; global.__NB_LOCK = new Promise((rs) => (unlock = rs)); await prevLock;
      let r, n, before;
      try {
        before = notes().length;
        r = await spcAsync(["--wallet", PAYER, "--keystore", NOTES, "--rpc", RPC, "new-note", "--count", String(cnt)]);
        n = notes();
      } finally { unlock(); }
      const made = n.slice(before).map((x, i) => ({ index: before + i, commitment_hex: x.commitment_hex }));
      return json(res, 200, { ok: r.status === 0 && made.length === cnt, notes: made, programId: PROGRAM_ID, poolPda: poolPda().pda, error: r.status === 0 ? undefined : r.out.slice(-200) });
    }
    if (url.pathname === "/api/note/new" && req.method === "POST") {
      const r = spc(["--wallet", PAYER, "--keystore", NOTES, "--rpc", RPC, "new-note"]);
      const n = notes();
      const last = n[n.length - 1] || {};
      // FIX v8: jangan kirim secret/nullifier ke respons HTTP — UI hanya butuh index + commitment.
      return json(res, 200, { ok: r.status === 0, index: n.length - 1, commitment_hex: last.commitment_hex || null, out: r.stdout });
    }

    if (url.pathname === "/api/notes" && req.method === "GET") {
      // REDACT: jangan pernah kirim secret/nullifier ke respons HTTP — halaman
      // hanya butuh commitment + status. (Sebelumnya secret_hex ikut terkirim:
      // situs/proses lokal mana pun bisa membaca note rahasia dari 127.0.0.1:3777.)
      const safe = notes().map((n) => ({ commitment_hex: n.commitment_hex || null, leaf_index: n.leaf_index ?? null, deposit_sig: n.deposit_sig || null, recipient: n.recipient || null }));
      return json(res, 200, { notes: safe });
    }

    if (url.pathname === "/api/sync" && req.method === "POST") {
      const r = spc(["--wallet", PAYER, "--keystore", NOTES, "--rpc", RPC, "sync"]);
      return json(res, 200, { ok: r.status === 0, out: r.stdout + r.stderr });
    }

    if (url.pathname === "/api/deposit/prep" && req.method === "POST") {
      const b = await body(req);
      const n = notes();
      const note = n[b.noteIndex];
      if (!note) return json(res, 404, { error: "note tidak ada" });
      const { pda } = poolPda();
      const bh = sol(["--url", RPC, "getLatestBlockhash"]);
      return json(res, 200, {
        commitment: note.commitment_hex || note.commitmentHex || null, // FIX v8: keystore menyimpan snake_case (note.rs) — camelCase lama selalu null → deposit browser gagal "commitment belum tersimpan"
        poolPda: pda,
        programId: PROGRAM_ID,
        payer: readKeypairPub(PAYER),
        noteIndex: b.noteIndex,
        out: bh.stdout + bh.stderr,
      });
    }

    if (url.pathname === "/api/deposit/server" && req.method === "POST") {
      const b = await body(req);
      const r = spc(["--wallet", PAYER, "--keystore", NOTES, "--rpc", RPC, "deposit", "--note", String(b.noteIndex)]);
      const tail = (r.stdout + r.stderr).trim().split("\n").filter((l) => l.includes("deposit:"));
      return json(res, r.status === 0 ? 200 : 500, { ok: r.status === 0, sig: tail.length ? tail[0].split("deposit:")[1]?.trim() : null, out: (r.stdout + r.stderr).slice(-600) });
    }

    if (url.pathname === "/api/send" && req.method === "POST") {
      const b = await body(req);
      const r = sol(["--url", RPC, "transfer", "--from", PAYER, b.to, String(b.amount), "--allow-unfunded-recipient"]);
      const sig = (r.stdout.match(/Signature: (\S+)/) || [])[1] || null;
      return json(res, r.status === 0 ? 200 : 500, { ok: r.status === 0, sig, out: (r.stdout + r.stderr).slice(-400) });
    }

    if (url.pathname === "/api/withdraw" && req.method === "POST") {
      const b = req._demoBody || await body(req);
      // One-click: withdraw terjadwal (delay acak untuk privasi waktu). Serangan
      // (attack lab) tetap dieksekusi langsung seperti semula.
      if (!b.attack) {
        // Fresh-recipient enforcement (heuristic #6/#7): refuse the depositor wallet, relayers,
        // and any address that already has on-chain history, unless allowUsed is set.
        if (process.env.REAL_WITHDRAW) {
          const own = new Set([readKeypairPub(PAYER), readKeypairPub(RELAYER), ...RELAYER_PATHS.map((p) => { try { return readKeypairPub(p); } catch { return ""; } })]);
          if (own.has(b.recipient)) return json(res, 400, { error: "recipient is a depositor or relayer wallet: use a fresh address" });
          if (!b.allowUsed) {
            try {
              const sg = await rpcPost("getSignaturesForAddress", [b.recipient, { limit: 1 }]);
              if (Array.isArray(sg) && sg.length) return json(res, 400, { error: "recipient already has on-chain history: use a fresh address (or pass allowUsed to override)", code: "RECIPIENT_NOT_FRESH" });
            } catch {}
          }
        }
        const eta = Math.max(0, Math.min(86400, parseInt(b.delaySec ?? (WD_MIN + Math.floor(Math.random() * (WD_MAX - WD_MIN + 1))), 10)));
        const dup = [...WQ.values()].find((o) => o.noteIndex === +b.noteIndex && o.status !== "error");
        if (dup) return json(res, 200, { ok: true, queued: true, duplicate: true, jobId: dup.id, etaSec: dup.etaSec, feeLamports: dup.fee, simulated: !!(DEMO_CODE && !process.env.REAL_WITHDRAW), queue: queueInfo(dup) });
        // Same recipient already queued: space this job after the latest one by a random gap
        // (>= WD_MAX) so two notes to one recipient do not land within about a minute.
        let eta2 = eta;
        const prior = [...WQ.values()].filter((o) => o.recipient === b.recipient && o.status !== "error");
        if (prior.length) {
          const last = Math.max(...prior.map((o) => Math.round((o.createdAt || Date.now()) / 1000) + (o.etaSec || 0)));
          eta2 = Math.min(86400, Math.max(eta, last - Math.round(Date.now() / 1000) + WD_MAX + Math.floor(Math.random() * (WD_MAX - WD_MIN + 1))));
        }
        const j = { id: WQ_SEQ++, noteIndex: +b.noteIndex, recipient: b.recipient, fee: FEE_LAMPORTS, etaSec: eta2, status: "scheduled", createdAt: Date.now(), demo: !!DEMO_CODE };
        WQ.set(j.id, j);
        setTimeout(pumpQueue, Math.min(eta * 1000, 5000));
        return json(res, 200, { ok: true, queued: true, jobId: j.id, etaSec: eta, feeLamports: j.fee, simulated: !!(DEMO_CODE && !process.env.REAL_WITHDRAW), queue: queueInfo(j) });
      }
      const args = ["--wallet", b.mode === "self" ? PAYER : RELAYER, "--keystore", NOTES, "--rpc", RPC,
        "withdraw", "--note", String(b.noteIndex), "--recipient", b.recipient];
      if (b.attack === "corrupt_proof") args.push("--corrupt-proof");
      if (b.attack === "fake_root") args.push("--fake-root");
      if (b.attack === "tamper_naive") args.push("--tamper-recipient", b.tamperTarget || b.recipient);
      if (b.attack === "tamper_smart") args.push("--tamper-recipient-smart", b.tamperTarget || b.recipient);
      const r = spc(args);
      const out = r.stdout + r.stderr;
      const code = (out.match(/Error Code: (\w+)/) || [])[1] || null;
      const sig = (out.match(/✓ withdraw: (\S+)/) || [])[1] || null;
      if (r.status === 0) {
        const nn = notes();
        if (nn[b.noteIndex]) { nn[b.noteIndex].recipient = b.recipient; saveNotes(nn); }
      }
      return json(res, r.status === 0 ? 200 : 400, { ok: r.status === 0, sig, errorCode: code, out: out.slice(-900) });
    }

    if (url.pathname === "/api/withdraw/status" && req.method === "GET") {
      const j = WQ.get(parseInt(url.searchParams.get("jobId") || "0", 10));
      if (!j) return json(res, 404, { error: "job tidak ada" });
      return json(res, 200, { ok: true, job: j, queue: queueInfo(j) });
    }

    if (url.pathname === "/api/bw/new" && req.method === "POST") {
      const BW = path.join(WEBKEYS, "browser-wallet.json");
      execFileSync(path.join(SOLBIN, "solana-keygen"), ["new", "-o", BW, "--no-bip39-passphrase", "--force"], { env: ENV });
      const kp = JSON.parse(fs.readFileSync(BW, "utf8"));
      const pub = readKeypairPub(BW);
      const r = sol(["--url", RPC, "airdrop", "5", pub]);
      fs.writeFileSync(path.join(WEBKEYS, "ui-state.json"), JSON.stringify({ type: "browser", pk: pub }));
      return json(res, 200, { ok: true, pubkey: pub, funded: r.status === 0, secretHex: Buffer.from(kp.slice(0, 64)).toString("hex") });
    }
    if (url.pathname === "/api/bw/secret" && req.method === "GET") {
      const BW = path.join(WEBKEYS, "browser-wallet.json");
      if (!fs.existsSync(BW)) return json(res, 404, { error: "belum ada browser wallet" });
      const kp = JSON.parse(fs.readFileSync(BW, "utf8"));
      return json(res, 200, { secretHex: Buffer.from(kp.slice(0, 64)).toString("hex"), pubkey: readKeypairPub(BW) });
    }
    if (url.pathname === "/api/privatesend" && req.method === "POST") {
      const b = await body(req);
      if (!b.recipient) return json(res, 400, { error: "recipient wajib" });
      // DENOMINASI BAKU (prinsip #2 user): jumlah = kelipatan 1 SOL. Private send
      // N SOL = N note × 1 SOL, deposit dari WALLET BERBEDA (anonymity lebih baik),
      // withdraw via relayer ke recipient. Fraksi < 1 SOL tetap di wallet pengirim.
      const amount = Math.max(1, Math.min(8, Math.floor(b.amount || 1)));

      // sumber deposit = semua wallet server berbeda dengan saldo cukup
      const sources = [
        { w: PAYER, label: "payer" },
        { w: RELAYER, label: "relayer" },
        { w: path.join(ROOT, "keys-devnet/recipientA.json"), label: "recA" },
        { w: path.join(ROOT, "keys-devnet/recipientB.json"), label: "recB" },
        { w: path.join(ROOT, "keys-devnet/recipientC.json"), label: "recC" },
        { w: path.join(ROOT, "keys-devnet/recipient.json"), label: "recGGVf" },
      ].filter((s) => fs.existsSync(s.w));
      const funded = [];
      for (const s of sources) {
        const bal = sol(["--url", RPC, "balance", readKeypairPub(s.w)]).stdout.trim();
        const lam = Math.round(parseFloat(bal || "0") * 1e9);
        if (lam >= 1_000_005_000) funded.push(s); // 1 SOL deposit + fee
      }
      if (funded.length < amount) {
        return json(res, 400, { error: `butuh ${amount} depositor terdanai (≥1.001 SOL each), tersedia ${funded.length} — topup faucet.solana.com ke address payer/relayer/recipient` });
      }

      const results = [];
      for (let k = 0; k < amount; k++) {
        const src = funded[k];
        const keystore = src.w.replace(/\.json$/, "-notes.json");
        const r1 = spc(["--wallet", src.w, "--keystore", keystore, "--rpc", RPC, "new-note"]);
        if (r1.status !== 0) return json(res, 500, { error: `new-note ${k} gagal`, out: (r1.stdout + r1.stderr).slice(-300) });
        const idx = JSON.parse(fs.readFileSync(keystore, "utf8")).length - 1;
        const r2 = spc(["--wallet", src.w, "--keystore", keystore, "--rpc", RPC, "deposit", "--note", String(idx)]);
        if (r2.status !== 0) return json(res, 500, { error: `deposit ${k} gagal`, out: (r2.stdout + r2.stderr).slice(-300) });
        const depSig = ((r2.stdout + r2.stderr).match(/✓ deposit: (\S+)/) || [])[1] || null;
        spawnSync("sleep", ["4"]); // finalisasi devnet
        spc(["--wallet", src.w, "--keystore", keystore, "--rpc", RPC, "sync"]);
        const r4 = spc(["--wallet", RELAYER, "--keystore", keystore, "--rpc", RPC, "withdraw", "--note", String(idx), "--recipient", b.recipient]);
        if (r4.status !== 0) return json(res, 500, { error: `withdraw ${k} gagal`, out: (r4.stdout + r4.stderr).slice(-400) });
        const witSig = ((r4.stdout + r4.stderr).match(/✓ withdraw: (\S+)/) || [])[1] || null;
        const dir = path.join(WEBKEYS, "private-notes");
        fs.mkdirSync(dir, { recursive: true });
        const noteFile = path.join(dir, `note-${Date.now()}-${k}.json`);
        fs.writeFileSync(noteFile, JSON.stringify(JSON.parse(fs.readFileSync(keystore, "utf8"))[idx], null, 1));
        results.push({ depositSig: depSig, withdrawSig: witSig, noteFile: path.basename(noteFile) });
        spawnSync("sleep", ["2"]);
      }
      return json(res, 200, { ok: true, count: results.length, recipient: b.recipient, results });
    }
    if (url.pathname === "/api/bw/backup" && req.method === "POST") {
      const b = await body(req);
      if (!b.secret || String(b.secret).length < 80 || !b.pubkey) return json(res, 400, { error: "secret/p pubkey invalid" });
      fs.writeFileSync(path.join(WEBKEYS, "browser-wallet.json"), JSON.stringify({ secret: b.secret, pubkey: b.pubkey }), { mode: 0o600 });
      return json(res, 200, { ok: true, pubkey: b.pubkey });
    }
    if (url.pathname === "/api/bw/restore" && req.method === "GET") {
      const BW = path.join(WEBKEYS, "browser-wallet.json");
      if (!fs.existsSync(BW)) return json(res, 404, { error: "belum ada backup" });
      return json(res, 200, JSON.parse(fs.readFileSync(BW, "utf8")));
    }
    if (url.pathname === "/api/ui-state" && req.method === "POST") {
      fs.writeFileSync(path.join(WEBKEYS, "ui-state.json"), JSON.stringify(await body(req)));
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/api/ui-state" && req.method === "GET") {
      const f = path.join(WEBKEYS, "ui-state.json");
      return json(res, 200, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {});
    }
    if (url.pathname === "/api/analyst" && req.method === "GET") {
      // truth dari vault: overview mode (single-payer web vault)
      const n = notes();
      const truth = { overview: true };
      n.forEach((nt, i) => {
        if (nt.leaf_index != null) {
          truth[`d${i + 1}`] = { wallet: readKeypairPub(PAYER), leaf: nt.leaf_index, recipient: nt.recipient || null };
        }
      });
      fs.writeFileSync(path.join(WEBKEYS, "truth.json"), JSON.stringify(truth));
      const r = spawnSync("python3", ["-I", path.join(ROOT, "scripts/analyst-report.py"), path.join(WEBKEYS, "truth.json")], { encoding: "utf8", env: ENV });
      return json(res, 200, { report: (r.stdout + r.stderr).slice(-6000) });
    }

    if (url.pathname === "/api/verdict" && req.method === "POST") {
      if (!process.env.TYPESAFE_API_KEY && fs.existsSync(path.join(HOME, ".privacy-env"))) {
        process.env.TYPESAFE_API_KEY = fs.readFileSync(path.join(HOME, ".privacy-env"), "utf8").trim();
      }
      if (!process.env.TYPESAFE_API_KEY) return json(res, 200, { unavailable: true, hint: "TYPESAFE_API_KEY tidak terbaca di server" });
      const report = fs.existsSync(path.join(WEBKEYS, "last-analyst.txt"))
        ? fs.readFileSync(path.join(WEBKEYS, "last-analyst.txt"), "utf8").slice(-4000) : "(belum ada analyst report)";
      const reqJson = {
        state: { report_excerpt: report, scope: "devnet prototipe, insecure-test setup, K=8" },
        model: "jev-latest",
        questions: {
          b_undetectable: { type: "noul", instructions: "Berdasarkan report_excerpt, pengguna disiplin TIDAK terdeteksi sebagai penerima dan tidak terlacak (heuristik = tebak acak 1/K, tanpa edge depositor)." },
          residual_timing: { type: "noul", instructions: "Residual timing pada report merupakan kebocoran pola penggunaan yang dimitigasi jitter/batching produksi, bukan kegagalan protokol." },
          claim_strength: { type: "score", instructions: "Kekuatan jaminan privasi sebenarnya.", criteria: ["Tidak ada jaminan", "Lemah", "Sedang — ada celah diketahui", "Kuat — analyst hanya tebak acak, celah terdokumentasi", "Penuh tanpa syarat"] },
        },
      };
      const reqFile = path.join(WEBKEYS, "jev-request.json");
      fs.writeFileSync(reqFile, JSON.stringify(reqJson));
      const jevPath = "/mnt/c/Users/ikhsa/.agents/skills/jev/scripts/jev.mjs";
      const r = spawnSync("node", [jevPath, reqFile, "--raw"], { encoding: "utf8", env: process.env });
      try { return json(res, 200, JSON.parse(r.stdout)); } catch { return json(res, 500, { error: r.stdout + r.stderr }); }
    }

    if (url.pathname === "/api/graphtrace" && req.method === "GET") {
      const t = url.searchParams.get("targets") || "";
      const r = spawnSync("python3", ["-I", path.join(ROOT, "scripts/graph_trace.py"), "--rpc", RPC, "--targets", t, "--depth", "3", "--min-amount", "0.0005", "--limit", "25"], { encoding: "utf8", env: ENV });
      return json(res, 200, { out: (r.stdout + r.stderr).slice(-4000) });
    }

    json(res, 404, { error: "not found" });
  } catch (e) {
    json(res, 500, { error: String(e && e.message || e) });
  }
});

function readKeypairPub(f) {
  const raw = fs.readFileSync(f, "utf8");
  const arr = JSON.parse(raw);
  const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt("0x" + Buffer.from(arr.slice(32)).toString("hex")), s = "";
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of arr.slice(32)) { if (b === 0) s = "1" + s; else break; }
  return s;
}

server.listen(parseInt(process.env.PORT || "3777", 10), process.env.HOST || "127.0.0.1", () => console.log("Privacy Pool UI listening (program " + PROGRAM_ID + ")"));
