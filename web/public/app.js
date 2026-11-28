// Kirim Privat UI — app.js v7 KANONIK (sumber tunggal, lengkap)
let walletType = null;      // "phantom" | "keypad" | "browser"
let phantomPk = null;
let KEYPAD_PK = "";
let BROWSER_KP = null;
let RPC = null;             // dari /api/status (local/devnet)

const $ = (id) => document.getElementById(id);
const hexToBytes = (hex) => new Uint8Array(hex.match(/.{1,2}/g).map((b) => parseInt(b, 16)));
const bufHex = (buf) => Array.from(buf).map((b) => b.toString(16).padStart(2, "0")).join("");

async function api(path, body, method = "GET") {
  const opt = { method, headers: { "Content-Type": "application/json" } };
  if (body) opt.body = JSON.stringify(body);
  const r = await fetch(path, opt);
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
}

// ---------- status ----------
async function refreshStatus() {
  const s = await api("/api/status");
  if (s.rpcUrl) RPC = s.rpcUrl;
  $("networkPill").textContent = s.network || RPC;
  $("validatorPill").textContent = s.validator ? "validator ✓" : "validator ✗";
  $("validatorPill").className = "pill " + (s.validator ? "ok" : "bad");
  $("progId").textContent = s.programId;
  $("poolPda").textContent = s.poolPda;
  $("relayerPk").textContent = s.relayer;
  $("relayerBal").textContent = s.relayerBalance;
  // MODE DEMO PUBLIK: Kirim Privat & withdraw dimatikan server-side — tunjukkan jelas.
  if (s.demo) {
    const bp = $("btnPrivateSend");
    bp.disabled = true;
    bp.textContent = "🔒 Kirim Privat (nonaktif di demo)";
    $("psResult").textContent = "MODE DEMO PUBLIK — yang bisa dicoba: buat Browser Wallet, deposit 1 note dari wallet-mu sendiri (Panel lanjutan → Deposit wallet aktif), attack lab, analyst report. Kirim Privat & withdraw dimatikan: proving key hanya ada di PC pemilik, dan TIDAK ADA wallet server di balik demo ini.";
  }
  return s;
}

// ---------- notes ----------
async function refreshNotes() {
  const r = await api("/api/notes");
  const rows = r.notes.map((n, i) => {
    const st = n.leaf_index != null ? `<span class="ok">✓ leaf ${n.leaf_index}</span>` : `<span class="warn">belum deposit</span>`;
    return `<tr><td>${i}</td><td class="mono">0x${(n.commitment_hex || "…").slice(0, 14)}…</td><td>${st}</td></tr>`;
  }).join("");
  $("noteList").innerHTML = "<table><tr><th>#</th><th>commitment</th><th>status</th></tr>" + (rows || "<tr><td colspan=3>(kosong)</td></tr>") + "</table>";
}

// ---------- wallet ----------
let walletLabelStr = "";

function browserKeypair() {
  const raw = localStorage.getItem("pp_browser_kp");
  if (!raw) return null;
  try { return solanaWeb3.Keypair.fromSecretKey(new Uint8Array(JSON.parse(raw))); } catch { return null; }
}
function createBrowserWallet() {
  const kp = solanaWeb3.Keypair.generate();
  localStorage.setItem("pp_browser_kp", JSON.stringify(Array.from(kp.secretKey)));
  BROWSER_KP = kp;
  return kp;
}
function activePk() {
  if (walletType === "phantom") return phantomPk;
  if (walletType === "keypad") return KEYPAD_PK;
  if (walletType === "browser") return BROWSER_KP ? BROWSER_KP.publicKey.toString() : "";
  return "";
}
async function activeBalance() {
  const pk = activePk();
  if (!pk) return "-";
  try {
    const b = await new solanaWeb3.Connection(RPC, "confirmed").getBalance(new solanaWeb3.PublicKey(pk));
    return (b / 1e9).toFixed(4) + " SOL";
  } catch { return "?"; }
}
function walletLabel() {
  if (walletType === "phantom") return "Phantom: " + phantomPk;
  if (walletType === "keypad") return "Vault Server: " + KEYPAD_PK;
  if (walletType === "browser") return "Browser Wallet: " + (BROWSER_KP ? BROWSER_KP.publicKey.toString() : "?");
  return "(belum connect)";
}
function saveWalletState() {
  localStorage.setItem("pp_wallet", JSON.stringify({ type: walletType, pk: activePk() }));
  api("/api/ui-state", { type: walletType, pk: activePk() }, "POST"); // server backup — anti storage-wipe webview
}
function loadWalletState() {
  try { return JSON.parse(localStorage.getItem("pp_wallet") || "null"); } catch { return null; }
}
async function refreshWallet() {
  await refreshStatus();
  walletLabelStr = walletLabel();
  $("walletInfo").textContent = walletLabelStr;
  $("activePk").textContent = activePk();
  $("activeBal").textContent = await activeBalance();
}

// ---------- signer per tipe wallet ----------
async function signAndSend(instructions) {
  const conn = new solanaWeb3.Connection(RPC, "confirmed");
  const bh = await conn.getLatestBlockhash();
  if (walletType === "browser") {
    const kp = BROWSER_KP || browserKeypair();
    const tx = new solanaWeb3.Transaction({ feePayer: kp.publicKey, recentBlockhash: bh.blockhash });
    for (const ix of instructions) tx.add(ix);
    tx.sign(kp);
    const sig = await conn.sendRawTransaction(tx.serialize());
    await conn.confirmTransaction(sig, "confirmed");
    return sig;
  }
  if (walletType === "phantom") {
    const payer = new solanaWeb3.PublicKey(phantomPk);
    const tx = new solanaWeb3.Transaction({ feePayer: payer, recentBlockhash: bh.blockhash });
    for (const ix of instructions) tx.add(ix);
    // FIX v9: argumen kedua [conn] BUKAN API Phantom — Phantom menolak dengan
    // "Missing or invalid parameters" sebelum popup tanda tangan muncul.
    const { signature } = await window.phantom.solana.signAndSendTransaction(tx);
    await conn.confirmTransaction(signature, "confirmed");
    return signature;
  }
  throw new Error("mode wallet tidak mendukung signing di browser (pakai Vault Server)");
}

// ---------- vault server deposits (keypad) ----------
async function depositServer(noteIdx) {
  const r = await api("/api/deposit/server", { noteIndex: noteIdx }, "POST");
  if (!r.ok) throw new Error((r.out || "deposit server gagal").slice(-200));
  return r.sig;
}

// ---------- deposit helper (signer = wallet aktif) ----------
// FIX v8: JANGAN tambahkan SystemProgram.transfer manual — program on-chain
// SUDAH melakukan CPI transfer 1 SOL di dalam instruksi deposit (lib.rs).
// Versi lama mengirim transfer + instruksi = wallet terdebit 2 SOL untuk 1 note;
// 1 SOL tersangkut di vault tanpa commitment (tidak bisa di-withdraw siapa pun).
// Terbukti di devnet 2026-11-28: tx 3kn9SNVmW… mendebit 2.000005 SOL, 1 leaf.
async function depositNote(noteIdx) {
  const prep = await api("/api/deposit/prep", { noteIndex: noteIdx }, "POST");
  if (!prep.commitment) throw new Error(prep.error || "commitment belum tersimpan");
  const pool = new solanaWeb3.PublicKey(prep.poolPda);
  const prog = new solanaWeb3.PublicKey(prep.programId);
  const payerPk = new solanaWeb3.PublicKey(activePk());
  const disc = new Uint8Array((await crypto.subtle.digest("SHA-256", new TextEncoder().encode("global:deposit"))).slice(0, 8));
  const data = new Uint8Array(8 + 32);
  data.set(disc, 0); data.set(hexToBytes(prep.commitment), 8);
  const ixs = [
    new solanaWeb3.TransactionInstruction({
      programId: prog,
      keys: [
        { pubkey: pool, isSigner: false, isWritable: true },
        { pubkey: payerPk, isSigner: true, isWritable: true },
        { pubkey: solanaWeb3.SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    }),
  ];
  return signAndSend(ixs);
}

// ---------- kirim SOL biasa ----------
async function sendPlain(to, amount) {
  const payerPk = new solanaWeb3.PublicKey(activePk());
  const ixs = [solanaWeb3.SystemProgram.transfer({ fromPubkey: payerPk, toPubkey: new solanaWeb3.PublicKey(to), lamports: Math.round(amount * 1e9) })];
  return signAndSend(ixs);
}

// ---------- withdraw (relayer = fee payer, server-side) ----------
async function withdrawRelayer(noteIdx, recipient) {
  const r = await api("/api/withdraw", { noteIndex: noteIdx, recipient, mode: "relayer" }, "POST");
  if (!r.ok) throw new Error("withdraw ditolak on-chain" + (r.errorCode ? ": " + r.errorCode : ""));
  return r.sig;
}

// ---------- anonymity set (K) — transparan ke pengguna ----------
// K = note hidup yang BELUM di-withdraw = (deposit pernah = pool.next_index)
// dikurangi (jumlah PDA nullifier = note terpakai). Withdraw-mu menyamar di
// antara K note itu: K kecil → mudah ditebak. Ditampilkan apa adanya.
async function refreshAnonSet() {
  try {
    const s = await api("/api/status");
    const conn = new solanaWeb3.Connection(RPC, "confirmed");
    const prog = new solanaWeb3.PublicKey(s.programId);
    const pool = new solanaWeb3.PublicKey(s.poolPda);
    const acc = await conn.getAccountInfo(pool);
    const nextIndex = Number(acc.data.readBigUInt64LE(9));
    const nullifiers = await conn.getProgramAccounts(prog, { filters: [{ dataSize: 41 }] });
    const k = nextIndex - nullifiers.length;
    const el = $("anonSet");
    if (el) {
      el.textContent = `anonymity set: K = ${k} note hidup (${nextIndex} deposit, ${nullifiers.length} terpakai)`;
      el.className = "hint " + (k < 5 ? "bad" : k < 20 ? "warn" : "ok");
      if (k < 5) el.textContent += " — KECIL: withdraw sekarang mudah dikaitkan. Tambah deposit / tunggu pool ramai.";
    }
    return k;
  } catch { return null; }
}

// ---------- PRIVATE SEND orkestrasi ----------
function shuffleArr(v) {
  for (let i = v.length - 1; i > 0; i--) {
    const kp = solanaWeb3.Keypair.generate();
    const b = kp.publicKey.toBytes();
    const j = (b[0] + (b[1] << 8)) % (i + 1);
    const tmp = v[i]; v[i] = v[j]; v[j] = tmp;
  }
  return v;
}

const sleepSec = (s) => new Promise((r) => setTimeout(r, s * 1000));
const randBetween = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

async function privateSend(recipient, amount, useJitter) {
  const log = (s) => { $("psResult").textContent = s; };
  // sanity: self-send merusak privasi (link A→A tetap terbaca sebagai milikmu)
  if (recipient === activePk()) throw new Error("wallet B = wallet pengirim — tidak ada privasi. Pakai address lain (🎲).");
  const indexes = [];
  for (let k = 0; k < amount; k++) {
    const r = await api("/api/note/new", {}, "POST");
    if (!r.ok) throw new Error("note baru gagal: " + (r.out || ""));
    indexes.push(r.index);
  }
  log(`✓ ${amount} note dibuat. Deposit ${amount} × 1 SOL dari wallet-mu…`);
  for (let k = 0; k < amount; k++) {
    log(`deposit ${k + 1}/${amount}…`);
    const sig = await depositNote(indexes[k]);
    log(`✓ deposit ${k + 1}/${amount}: ${sig}`);
    if (useJitter && k < amount - 1) { const d = randBetween(5, 20); log(`jitter ${d}s (pola waktu acak)…`); await sleepSec(d); }
  }
  await api("/api/sync", {}, "POST");
  const order = shuffleArr([...indexes]);
  const sigs = [];
  for (let k = 0; k < amount; k++) {
    log(`withdraw ${k + 1}/${amount} via relayer (proving lokal ~5 dtk)…`);
    const sig = await withdrawRelayer(order[k], recipient);
    sigs.push(sig);
    log(`✓ withdraw ${k + 1}/${amount}: ${sig}`);
    if (useJitter && k < amount - 1) { const d = randBetween(10, 45); log(`jitter ${d}s (pola waktu acak)…`); await sleepSec(d); }
  }
  return sigs;
}

// ---------- kontrol positif: 1 deposit langsung dari wallet aktif ----------
async function doDeposit(noteIdx) {
  const sig = walletType === "keypad"
    ? await (async () => { await api("/api/deposit/server", { noteIndex: noteIdx }, "POST"); return "(server-signed)"; })()
    : await depositNote(noteIdx);
  await api("/api/sync", {}, "POST");
  return sig;
}

// ---------- event handlers ----------
$("btnBrowser").onclick = async () => {
  const isNew = !browserKeypair();
  if (!browserKeypair()) createBrowserWallet();
  walletType = "browser";
  saveWalletState();
  if (isNew) await api("/api/airdrop", { address: activePk() }, "POST");
  await refreshWallet();
  $("walletInfo").textContent += isNew ? " — didanai faucet ✓" : " — dipulihkan ✓";
};
$("btnKeypad").onclick = async () => {
  await api("/api/keypad/new", {}, "POST");
  const st = await refreshStatus();
  KEYPAD_PK = st.payer;
  walletType = "keypad";
  saveWalletState(); refreshWallet();
};
$("btnPhantom").onclick = async () => {
  const p = window.phantom?.solana;
  if (!p) { alert("Phantom tidak tersedia di webview ini.\nBuka situs ini di browser utama (Chrome/Edge) yang terpasang Phantom,\natau pakai 🪪 Browser Wallet / Vault Server."); return; }
  const r = await p.connect();
  phantomPk = r.publicKey.toString();
  walletType = "phantom";
  saveWalletState(); refreshWallet();
};
$("btnDisconnect").onclick = () => {
  walletType = null; phantomPk = null;
  localStorage.removeItem("pp_wallet");
  try { window.phantom?.solana?.disconnect(); } catch {}
  refreshWallet();
};
$("btnFaucet").onclick = async () => {
  const pk = activePk();
  if (!pk) { alert("connect wallet dulu"); return; }
  const r = await api("/api/airdrop", { address: pk }, "POST");
  alert(r.ok ? "5 SOL airdropped ✓" : "airdrop gagal (rate limit?)");
  refreshWallet(); refreshStatus();
};
$("btnFreshRecip").onclick = () => {
  const kp = solanaWeb3.Keypair.generate();
  $("psRecipient").value = kp.publicKey.toString();
  localStorage.setItem("fresh_" + kp.publicKey.toString(), JSON.stringify(Array.from(kp.secretKey)));
};
$("btnPrivateSend").onclick = async () => {
  const recipient = $("psRecipient").value.trim();
  const amount = parseInt($("psAmount").value || "1");
  if (!recipient) { alert("isi address wallet B"); return; }
  if (!(amount >= 1)) { alert("jumlah minimal 1 SOL"); return; }
  if (!walletType) { alert("connect wallet dulu"); return; }
  const btn = $("btnPrivateSend");
  btn.disabled = true;
  try {
    const useJitter = $("psJitter") ? $("psJitter").checked : true;
    const sigs = await privateSend(recipient, amount, useJitter);
    const links = sigs.map((s) => `<div class="mono"><a href="https://solscan.io/tx/${s}${RPC.includes("devnet") ? "?cluster=devnet" : ""}" target="_blank">${s.slice(0, 24)}…</a></div>`).join("");
    $("psResult").innerHTML = `<span class="ok">✓ PRIVATE SEND ${amount} SOL SELESAI → ${recipient}</span><br>${links}
      <div class="hint">🔑 Note tersimpan server lokal — bukti kepemilikan. Solscan: deposit dan withdraw TIDAK saling terhubung.</div>`;
    refreshNotes();
  } catch (e) {
    $("psResult").innerHTML = `<span class="bad">✗ ${e.message || e}</span>`;
  } finally {
    btn.disabled = false;
  }
};
$("btnNewNote").onclick = async () => {
  const r = await api("/api/note/new", {}, "POST");
  if (r.ok) { await refreshNotes(); $("depNote").value = r.index; }
};
$("btnDepWallet").onclick = async () => {
  try {
    const sig = walletType === "keypad"
      ? (await api("/api/deposit/server", { noteIndex: +$("depNote").value }, "POST")).sig
      : await depositNote(+$("depNote").value);
    $("depResult").innerHTML = `<span class="ok">✓ deposit: ${sig}</span>`;
    refreshNotes();
  } catch (e) { $("depResult").innerHTML = `<span class="bad">✗ ${e.message || e}</span>`; }
};
$("btnDepServer").onclick = async () => {
  const r = await api("/api/deposit/server", { noteIndex: +$("depNote").value }, "POST");
  $("depResult").textContent = r.ok ? "✓ deposit: " + r.sig : "✗ " + (r.out || "").slice(-200);
  refreshNotes();
};
$("btnSend").onclick = async () => {
  try {
    const sig = await sendPlain($("sendTo").value.trim(), parseFloat($("sendAmount").value || "0"));
    $("sendResult").innerHTML = `<span class="ok">✓ terkirim: ${sig}</span><div class="banner">⚠ transfer biasa = <b>100% TERLACAK</b> (bandingkan dengan Kirim Privat)</div>`;
  } catch (e) { $("sendResult").innerHTML = `<span class="bad">✗ ${e.message || e}</span>`; }
};
$("btnAttack").onclick = async () => {
  const t = $("atkType").value;
  const expected = { corrupt_proof: "proof error", fake_root: "StaleRoot", tamper_naive: "RecipientMismatch", tamper_smart: "PiMismatch" }[t];
  $("atkResult").textContent = "menjalankan serangan…";
  const r = await api("/api/withdraw", { noteIndex: 0, recipient: activePk() || "4Nd1mB2o9ANONYMoUs1111111111111111111111", mode: "relayer", attack: t }, "POST");
  $("atkResult").innerHTML = !r.ok
    ? `<span class="ok">✓ SERANGAN DITOLAK</span> — ${r.errorCode || "(unknown)"} (expected: ${expected})`
    : `<span class="bad">✗✗ SERANGAN DITERIMA — VERIFIER BOCOR!!</span>`;
};
$("btnAnalyst").onclick = async () => {
  $("analystOut").textContent = "menjalankan analyst…";
  const r = await api("/api/analyst");
  $("analystOut").textContent = r.report || "(kosong)";
};
$("btnVerdict").onclick = async () => {
  $("verdictOut").textContent = "mengkalibrasi via Jev…";
  const r = await api("/api/verdict", {}, "POST");
  if (r.unavailable) { $("verdictOut").textContent = "Jev tidak tersedia: " + (r.hint || ""); return; }
  const a = r.answers || {};
  const bar = (label, v) => `<div class="row"><span style="width:200px">${label}</span><div style="flex:1;background:var(--panel2);border-radius:6px"><div style="width:${Math.round(v*100)}%;background:var(--accent);height:10px;border-radius:6px"></div></div><span>${(v*100).toFixed(0)}%</span></div>`;
  $("verdictOut").innerHTML =
    bar("B tidak terdeteksi", a.b_undetectable?.noul ?? 0) +
    bar("Timing = pola penggunaan", a.residual_timing?.noul ?? 0) +
    `<div class="row"><span style="width:200px">Kekuatan jaminan</span><span>${(a.claim_strength?.score ?? 0).toFixed(2)} / 4</span></div>`;
};

// ---------- boot ----------
// FIX v8: autoReconnect dipanggil di boot tapi TIDAK PERNAH didefinisikan di
// kode asli — ReferenceError memutus seluruh boot (refreshNotes, K indicator,
// dan restore wallet tidak pernah jalan). Definisi di bawah memulihkan sesi
// wallet dari localStorage (browser) / reconnect Phantom bila masih trusted.
async function autoReconnect() {
  const st = loadWalletState();
  if (!st || !st.type) return;
  walletType = st.type;
  if (walletType === "browser") BROWSER_KP = browserKeypair();
  if (walletType === "phantom") {
    try {
      const r = await window.solana.connect({ onlyIfTrusted: true });
      phantomPk = r.publicKey.toString();
    } catch { walletType = null; }
  }
  if (!activePk()) { walletType = null; return; }
  $("btnDisconnect").style.display = "";
}
(async () => {
  await refreshStatus();
  await autoReconnect();
  await refreshWallet();
  await refreshNotes();
  await refreshAnonSet();
  setInterval(refreshAnonSet, 60000);
})();
