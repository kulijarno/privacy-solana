// Privacy Pool — local web server (localhost demo, single trust domain).
// Server = proving backend + relayer (produksi: proving client-side, relayer network).
// Semua operasi kripto lewat spc CLI yang SUDAH TERUJI (bukan reimplementasi).
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { execFileSync, spawnSync } = require("child_process");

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
// Delay acak sebelum withdraw (privasi waktu — lit.: korelasi menit mudah dilacak).
// Default 60–180 dtk agar bisa dites di devnet; untuk privasi nyata pakai menit–jam.
const WD_MIN = parseInt(process.env.WITHDRAW_DELAY_MIN_SEC || "60", 10);
const WD_MAX = parseInt(process.env.WITHDRAW_DELAY_MAX_SEC || "180", 10);
const WQ = new Map(); let WQ_SEQ = 1;
function runWithdrawJob(j) {
  j.status = "running"; j.startedAt = Date.now();
  if (DEMO_CODE) {
    // DEMO PUBLIK: SIMULASI yang JELAS — tidak pernah withdraw sungguhan di sini.
    j.status = "simulated";
    j.note = "SIMULASI (demo publik): proving key hanya ada di PC pemilik. Jalankan website ini di PC (bash start-web-devnet.sh) — langkah ini benar-benar mengirim " + ((NOTE_LAMPORTS - j.fee) / 1e9) + " SOL ke wallet B di sana.";
    return;
  }
  const r = spc(["--wallet", RELAYER, "--keystore", NOTES, "--rpc", RPC, "withdraw", "--note", String(j.noteIndex), "--recipient", j.recipient, "--fee", String(j.fee)]);
  const out = r.stdout + r.stderr;
  if (r.status === 0) {
    j.status = "done";
    j.sig = (out.match(/✓ withdraw: (\S+)/) || [])[1] || null;
    const nn = notes(); if (nn[j.noteIndex]) { nn[j.noteIndex].recipient = j.recipient; saveNotes(nn); }
  } else {
    j.status = "error"; j.errorCode = (out.match(/Error Code: (\w+)/) || [])[1] || null; j.error = out.slice(-400);
  }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (DEMO_CODE) {
    const cookie = req.headers.cookie || "";
    if (url.searchParams.get("code") === DEMO_CODE) {
      res.setHeader("Set-Cookie", `demo=${DEMO_CODE}; Path=/; HttpOnly; SameSite=Lax`);
    } else if (!cookie.split(";").some((c) => c.trim() === `demo=${DEMO_CODE}`)) {
      res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" });
      return res.end("<h3>Demo privat — butuh kode akses.</h3><p>Minta link lengkap ke pemilik demo.</p>");
    }
    if (DEMO_BLOCKED.includes(url.pathname)) {
      return json(res, 403, { error: "dinonaktifkan di demo publik (deposit-only, tanpa wallet server)" });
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
        const mime = { ".js": "application/javascript", ".html": "text/html; charset=utf-8", ".css": "text/css" }[path.extname(f)] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": mime });
        return res.end(fs.readFileSync(f));
      }
      return json(res, 404, { error: "not found" });
    }

    // ---- API ----
    if (url.pathname === "/api/status") {
      const alive = spawnSync(path.join(SOLBIN, "solana"), ["--url", RPC, "cluster-version"], { encoding: "utf8" }).status === 0;
      const { pda } = poolPda();
      return json(res, 200, {
        validator: alive,
        network: NETWORK,
        rpcUrl: RPC,
        programId: PROGRAM_ID,
        poolPda: pda,
        demo: !!DEMO_CODE,
        noteLamports: NOTE_LAMPORTS,
        feeLamports: FEE_LAMPORTS,
        withdrawDelaySec: [WD_MIN, WD_MAX],
        payer: readKeypairPub(PAYER),
        relayer: readKeypairPub(RELAYER),
        payerBalance: sol(["--url", RPC, "balance", readKeypairPub(PAYER)]).stdout.trim(),
        relayerBalance: sol(["--url", RPC, "balance", readKeypairPub(RELAYER)]).stdout.trim(),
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
        const eta = Math.max(0, Math.min(3600, parseInt(b.delaySec ?? (WD_MIN + Math.floor(Math.random() * (WD_MAX - WD_MIN + 1))), 10)));
        const j = { id: WQ_SEQ++, noteIndex: +b.noteIndex, recipient: b.recipient, fee: FEE_LAMPORTS, etaSec: eta, status: "scheduled", createdAt: Date.now(), demo: !!DEMO_CODE };
        WQ.set(j.id, j);
        setTimeout(() => runWithdrawJob(j), eta * 1000);
        return json(res, 200, { ok: true, queued: true, jobId: j.id, etaSec: eta, feeLamports: j.fee, simulated: !!DEMO_CODE });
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
      return json(res, 200, { ok: true, job: j });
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

server.listen(3777, "127.0.0.1", () => console.log("Privacy Pool UI → http://127.0.0.1:3777 (program " + PROGRAM_ID + ")"));
