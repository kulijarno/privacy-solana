// Kirim Privat UI — app.js v7 KANONIK (sumber tunggal, lengkap)
let walletType = null;      // "phantom" | "keypad" | "browser"
let phantomPk = null;
let KEYPAD_PK = "";
let BROWSER_KP = null;
let RPC = null;             // dari /api/status (local/devnet)
let NOTE_LAMPORTS = 1_000_000_000; // dari /api/status
let FEE_LAMPORTS = 10_000_000;     // dari /api/status
let WD_RANGE = [60, 180];          // rentang delay withdraw (detik)
let IS_DEMO = false;

const $ = (id) => document.getElementById(id);
const hexToBytes = (hex) => new Uint8Array(hex.match(/.{1,2}/g).map((b) => parseInt(b, 16)));
const bufHex = (buf) => Array.from(buf).map((b) => b.toString(16).padStart(2, "0")).join("");

const ACCESS_CODE = new URLSearchParams(location.search).get("code") || localStorage.getItem("pp_code") || "";
if (new URLSearchParams(location.search).get("code")) localStorage.setItem("pp_code", ACCESS_CODE);
async function api(path, body, method = "GET") {
  const opt = { method, headers: { "Content-Type": "application/json" }, credentials: "same-origin" };
  if (body) opt.body = JSON.stringify(body);
  const url = ACCESS_CODE ? path + (path.includes("?") ? "&" : "?") + "code=" + encodeURIComponent(ACCESS_CODE) : path;
  let r;
  try { r = await fetch(url, opt); } catch (e) { return { status: 0, ok: false, error: "cannot reach the server (" + (e.message || e) + "). The demo link may have changed." }; }
  const txt = await r.text(); let j = {};
  try { j = JSON.parse(txt); } catch { j = { error: "server membalas HTTP " + r.status + " bukan JSON" + (r.status === 403 ? " (kode akses tidak valid/hilang — buka link lengkap dengan ?code=…)" : r.status >= 500 ? " (server/tunnel bermasalah, coba lagi sebentar lagi)" : "") }; }
  return { status: r.status, ...j };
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
  if (s.noteLamports) NOTE_LAMPORTS = s.noteLamports;
  if (s.feeLamports != null) FEE_LAMPORTS = s.feeLamports;
  if (s.withdrawDelaySec) WD_RANGE = s.withdrawDelaySec;
  IS_DEMO = !!s.demo;
  // MODE DEMO PUBLIK: deposit SUNGGUHAN (devnet), withdraw = SIMULASI berlabel jelas
  // (proving key hanya ada di PC pemilik). Tidak ada wallet bernilai di balik demo.
  if (IS_DEMO && !$("demoBanner")) {
    $("btnPrivateSend").textContent = "🔒 Send (off on this demo host)";
    $("btnPrivateSend").disabled = true;
    const bn = document.createElement("div");
    bn.id = "demoBanner"; bn.className = "warn"; bn.style.cssText = "margin:10px 0;padding:10px;border:2px solid #d9822b;border-radius:8px";
    bn.innerHTML = "⚠ <b>Demo host (no prover).</b> Real withdrawals are not available here, so sending is off.";
    const anchor = $("btnPrivateSend").parentNode; anchor.parentNode.insertBefore(bn, anchor);
  }
  updatePreview();
  return s;
}

// ---------- notes ----------
async function refreshNotes() {
  const r = await api("/api/notes");
  const rows = r.notes.map((n, i) => {
    const st = n.leaf_index != null ? `<span class="ok">✓ leaf ${n.leaf_index}</span>` : `<span class="warn">not deposited yet</span>`;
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
  return "(not connected)";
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
  resumePending();
  checkIncoming();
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
    // v10: tanda tangan di Phantom, kirim lewat RPC DEVNET kita sendiri — tidak bergantung pada jaringan yang dipilih di Phantom.
    const signed = await window.phantom.solana.signTransaction(tx);
    const signature = await conn.sendRawTransaction(signed.serialize());
    await conn.confirmTransaction(signature, "confirmed");
    return signature;
  }
  throw new Error("this wallet type cannot sign in the browser");
}

// ---------- vault server deposits (keypad) ----------
async function depositServer(noteIdx) {
  if (IS_DEMO) throw new Error("Deposits are off on this demo host.");
  const r = await api("/api/deposit/server", { noteIndex: noteIdx }, "POST");
  if (!r.ok) throw new Error((r.out || "server deposit failed").slice(-200));
  return r.sig;
}

// ---------- deposit helper (signer = wallet aktif) ----------
// FIX v8: JANGAN tambahkan SystemProgram.transfer manual — program on-chain
// SUDAH melakukan CPI transfer 1 SOL di dalam instruksi deposit (lib.rs).
// Versi lama mengirim transfer + instruksi = wallet terdebit 2 SOL untuk 1 note;
// 1 SOL tersangkut di vault tanpa commitment (tidak bisa di-withdraw siapa pun).
// Terbukti di devnet 2026-11-28: tx 3kn9SNVmW… mendebit 2.000005 SOL, 1 leaf.

// Privacy: one deposit transaction PER note (a single tx with n commitments links the n notes
// together for any observer). Sent with random gaps. Phantom: one approval signs all.
async function depositNotesSeparate(noteIdxs) {
  if (IS_DEMO) throw new Error("Deposits are off on this demo host.");
  const conn = new solanaWeb3.Connection(RPC, "confirmed");
  const payerPk = new solanaWeb3.PublicKey(activePk());
  const disc = new Uint8Array((await crypto.subtle.digest("SHA-256", new TextEncoder().encode("global:deposit"))).slice(0, 8));
  const build = async (noteIdx, bh) => {
    const cached = window.__prep && window.__prep.notes.find((x) => x.index === noteIdx);
    const prep = cached ? { commitment: cached.commitment_hex, programId: window.__prep.programId, poolPda: window.__prep.poolPda } : await api("/api/deposit/prep", { noteIndex: noteIdx }, "POST");
    if (!prep.commitment) throw new Error(prep.error || "commitment not saved yet");
    const data = new Uint8Array(40); data.set(disc, 0); data.set(hexToBytes(prep.commitment), 8);
    const tx = new solanaWeb3.Transaction({ feePayer: payerPk, recentBlockhash: bh.blockhash });
    tx.add(solanaWeb3.ComputeBudgetProgram.setComputeUnitLimit({ units: 60000 }));
    tx.add(new solanaWeb3.TransactionInstruction({ programId: new solanaWeb3.PublicKey(prep.programId), keys: [
      { pubkey: new solanaWeb3.PublicKey(prep.poolPda), isSigner: false, isWritable: true },
      { pubkey: payerPk, isSigner: true, isWritable: true },
      { pubkey: solanaWeb3.SystemProgram.programId, isSigner: false, isWritable: false }], data }));
    return tx;
  };
  const order = shuffleArr([...noteIdxs]);
  const sigs = [];
  const phantom = walletType === "phantom" && window.phantom && window.phantom.solana;
  if (phantom && phantom.signAllTransactions && order.length > 1) {
    const bh = await conn.getLatestBlockhash();
    const txs = await Promise.all(order.map((i) => build(i, bh)));
    const signed = await phantom.signAllTransactions(txs);
    for (let k = 0; k < signed.length; k++) {
      if (k) await sleepSec(randBetween(2, 5));
      const sig = await conn.sendRawTransaction(signed[k].serialize());
      await conn.confirmTransaction(sig, "confirmed"); sigs.push(sig);
    }
  } else {
    for (let k = 0; k < order.length; k++) {
      if (k) await sleepSec(walletType === "phantom" ? randBetween(2, 5) : randBetween(3, 12));
      const bh = await conn.getLatestBlockhash();
      const tx = await build(order[k], bh);
      let raw;
      if (walletType === "browser") { const kp = BROWSER_KP || browserKeypair(); tx.sign(kp); raw = tx.serialize(); }
      else raw = (await window.phantom.solana.signTransaction(tx)).serialize();
      const sig = await conn.sendRawTransaction(raw);
      await conn.confirmTransaction(sig, "confirmed"); sigs.push(sig);
    }
  }
  return sigs;
}
async function depositNote(noteIdx) { return depositNotes([noteIdx]); }
// v6: SEMUA deposit dalam SATU transaksi => satu kali approve di wallet (total = n x note).
async function depositNotes(noteIdxs) {
  if (IS_DEMO) throw new Error("Deposits are off on this demo host: real withdrawals are not available here and funds could get stuck.");
  const payerPk = new solanaWeb3.PublicKey(activePk());
  const disc = new Uint8Array((await crypto.subtle.digest("SHA-256", new TextEncoder().encode("global:deposit"))).slice(0, 8));
  const ixs = [solanaWeb3.ComputeBudgetProgram.setComputeUnitLimit({ units: 40000 * noteIdxs.length + 20000 })];
  for (const noteIdx of noteIdxs) {
    const cached = window.__prep && window.__prep.notes.find((x) => x.index === noteIdx);
    const prep = cached ? { commitment: cached.commitment_hex, programId: window.__prep.programId, poolPda: window.__prep.poolPda } : await api("/api/deposit/prep", { noteIndex: noteIdx }, "POST");
    if (!prep.commitment) throw new Error(prep.error || "commitment not saved yet");
    const data = new Uint8Array(8 + 32);
    data.set(disc, 0); data.set(hexToBytes(prep.commitment), 8);
    ixs.push(new solanaWeb3.TransactionInstruction({
      programId: new solanaWeb3.PublicKey(prep.programId),
      keys: [
        { pubkey: new solanaWeb3.PublicKey(prep.poolPda), isSigner: false, isWritable: true },
        { pubkey: payerPk, isSigner: true, isWritable: true },
        { pubkey: solanaWeb3.SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    }));
  }
  return signAndSend(ixs);
}

// ---------- kirim SOL biasa ----------
async function sendPlain(to, amount) {
  const payerPk = new solanaWeb3.PublicKey(activePk());
  const ixs = [solanaWeb3.SystemProgram.transfer({ fromPubkey: payerPk, toPubkey: new solanaWeb3.PublicKey(to), lamports: Math.round(amount * 1e9) })];
  return signAndSend(ixs);
}

// ---------- withdraw terjadwal (one-click): delay acak + polling status ----------
async function scheduleWithdraw(noteIdx, recipient, delaySec) {
  const r = await api("/api/withdraw", { noteIndex: noteIdx, recipient, delaySec }, "POST");
  if (!r.ok) throw new Error("withdraw schedule rejected" + (r.error ? ": " + r.error : ""));
  return r;
}
async function pollWithdraw(jobId, onTick) {
  for (;;) {
    const r = await api(`/api/withdraw/status?jobId=${jobId}`);
    if (!r.ok) throw new Error(r.error || "withdraw status failed");
    const j = r.job;
    if (onTick) onTick(j, r.queue);
    if (j.status === "done" || j.status === "simulated" || j.status === "error") return j;
    await sleepSec(5);
  }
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
      el.textContent = `anonymity set: K = ${k} unspent notes (${nextIndex} deposits, ${nullifiers.length} spent)`;
      el.className = "hint " + (k < 5 ? "bad" : k < 20 ? "warn" : "ok");
      if (k < 5) el.textContent += " — small: a withdraw now is easy to link.";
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

const MAX_NOTES = 10; // batas per-kirim: jaga pola jumlah + waktu tetap wajar
window.__depSigs = [];
async function privateSend(recipient, solAmount, useJitter) {
  window.__depSigs = [];
  const log = (s) => { $("psResult").textContent = s; };
  if (!activePk()) throw new Error("Wallet not connected. Connect Phantom (top right) first.");
  if (walletType === "keypad") throw new Error("Connect Phantom or the browser wallet to send.");
  const toCode = /^spc1/.test(recipient);
  if (!toCode) { try { new solanaWeb3.PublicKey(recipient); } catch { throw new Error("The recipient is not a valid Solana address or receive code (leave empty for a new address)."); } }
  // sanity: self-send merusak privasi (link A→A tetap terbaca sebagai milikmu)
  if (recipient === activePk()) throw new Error("The recipient is your own wallet, so there is no privacy. Use another address (🎲).");
  try { await refreshStatus(); } catch {}
  const n = Math.min(MAX_NOTES, Math.floor(Math.round(solAmount * 1e9) / NOTE_LAMPORTS));
  if (n < 1) throw new Error("amount is below " + fmtSol(NOTE_LAMPORTS) + " SOL");
  // preflight: saldo DEVNET wallet terpilih (bukan mainnet) harus cukup
  try {
    const bal = await new solanaWeb3.Connection(RPC, "confirmed").getBalance(new solanaWeb3.PublicKey(activePk()));
    const need = n * NOTE_LAMPORTS + 30000 * n;
    if (bal < need) throw new Error(`this wallet has ${fmtSol(bal)} devnet SOL and needs about ${fmtSol(need)}. Get devnet SOL at https://faucet.solana.com and make sure Phantom is on Devnet.`);
  } catch (e) { if (/saldo DEVNET/.test(e.message)) throw e; }
  await SPC.init();
  const skey = await SPCUI.storageKey(walletType, walletType === "browser" ? (BROWSER_KP || browserKeypair()).secretKey : null);
  const cfgp = await api("/api/leaves");
  if (!cfgp.programId) throw new Error("could not read the pool from the server");
  const st0 = await api("/api/status");
  const mine = [];
  for (let i = 0; i < n; i++) { const nt = await SPC.newNote(); const idx = await SPC.saveNote(skey, nt); mine.push({ index: idx, commitment_hex: nt.commitment, note: nt }); }
  const nb = { ok: true, programId: cfgp.programId, poolPda: st0.poolPda, notes: mine.map((x) => ({ index: x.index, commitment_hex: x.commitment_hex })) };
  const indexes = nb.notes.map((x) => x.index);
  localStorage.setItem("pp_pending", JSON.stringify({ stage: "created", indexes, recipient, ts: Date.now() }));
  window.__prep = nb;
  log(`✓ ${n} note(s) created.`);
  log(`Approve in your wallet: ${n} × ${fmtSol(NOTE_LAMPORTS)} = ${fmtSol(n * NOTE_LAMPORTS)} SOL total (devnet), as separate transactions with small random gaps…`);
  const dsigs = await depositNotesSeparate(indexes);
  const dsig = dsigs[0];
  dsigs.forEach((x) => window.__depSigs.push(x));
  localStorage.setItem("pp_pending", JSON.stringify({ stage: "deposited", indexes, recipient, dsig, ts: Date.now() }));
  log(`✓ ${n} deposit(s) in one transaction: ${dsig}`);
  if (toCode) {
    // Receive code: hand each note to the recipient, encrypted to their key. No address is involved.
    const mbid = await SPC.mailboxId(recipient);
    for (const x of mine) {
      const blob = await SPC.encryptTo(recipient, { secret: x.note.secret, nullifier: x.note.nullifier, commitment: x.note.commitment });
      const r = await api("/api/mailbox", { id: mbid, blob }, "POST");
      if (!r.ok) throw new Error("could not deliver the note: " + (r.error || "HTTP " + r.status));
    }
    log(`✓ ${n} note(s) delivered to the receive code. The recipient collects them privately.`);
    localStorage.removeItem("pp_pending");
    return [];
  }
  const order = shuffleArr([...indexes]);
  // Each note is withdrawn after its own random delay, chosen here. The plan is stored encrypted,
  // so closing the page only pauses it: it resumes when the same wallet reconnects.
  const t0 = Date.now();
  const items = order.map((idx) => ({ box: idx, at: t0 + 1000 * randBetween(WD_RANGE[0], WD_RANGE[1] + (WD_RANGE[1] - WD_RANGE[0]) * (n - 1)) })).sort((x, y) => x.at - y.at);
  localStorage.setItem("spc_pending", JSON.stringify(await SPC.seal(skey, { recipient, items })));
  const results = await runWithdrawPlan(skey, recipient, items, log);
  localStorage.removeItem("pp_pending");
  return results;
}
let PLAN_RUNNING = false;
async function runWithdrawPlan(skey, recipient, items, log) {
  PLAN_RUNNING = true;
  const results = [], n = items.length;
  try {
    for (let k = 0; k < items.length; k++) {
      const wait = items[k].at - Date.now();
      if (wait > 0) log(`note ${k + 1}/${n}: waiting for its random delay (~${Math.round(wait / 1000)}s). You can close this page; it resumes when you reconnect.`);
      if (wait > 0) await sleepSec(wait / 1000);
      log(`note ${k + 1}/${n}: building the proof on this device…`);
      const lv = await api("/api/leaves");
      if (!lv.leaves) throw new Error("could not read pool leaves");
      const note = await SPC.loadNote(skey, items[k].box);
      const w = await SPC.witnessInputs(note, lv.leaves, items[k].to || recipient, FEE_LAMPORTS);
      const packed = await SPCUI.prove(w.inputs);
      log(`note ${k + 1}/${n}: sending the proof to the relayer…`);
      let r = await api("/api/relay", { ...w.pub, proof: SPC.hex(packed) }, "POST");
      while (r.status === 425) { log(`note ${k + 1}/${n}: waiting for more users in the pool (${r.k}/${r.kMin})…`); await new Promise((z) => setTimeout(z, 30000)); r = await api("/api/relay", { ...w.pub, proof: SPC.hex(packed) }, "POST"); }
      if (!r.ok) throw new Error("withdraw rejected" + (r.error ? ": " + r.error : ""));
      results.push({ status: "done", sig: r.sig });
      { const sp = JSON.parse(localStorage.getItem("spc_spent") || "[]"); sp.push(note.commitment); localStorage.setItem("spc_spent", JSON.stringify(sp)); }
      const rest = items.slice(k + 1);
      if (rest.length) localStorage.setItem("spc_pending", JSON.stringify(await SPC.seal(skey, { recipient, items: rest })));
      else localStorage.removeItem("spc_pending");
    }
  } finally { PLAN_RUNNING = false; }
  return results;
}
async function resumePending() {
  if (PLAN_RUNNING || !localStorage.getItem("spc_pending") || !activePk() || walletType === "keypad") return;
  const log = (t) => { if ($("psResult")) $("psResult").textContent = t; };
  try {
    const skey = await notesKey();
    let plan; try { plan = await SPC.openBox(skey, JSON.parse(localStorage.getItem("spc_pending"))); } catch { return; }
    log("Resuming your pending send…");
    const res = await runWithdrawPlan(skey, plan.recipient, plan.items, log);
    log(`✓ sent ${res.length} note(s).`);
  } catch (e) { log("✗ " + e.message); }
}

const fmtSol = (lam) => (lam / 1e9).toFixed(9).replace(/\.?0+$/, "");
const fmtDelay = () => WD_RANGE[0] >= 3600 ? `~${Math.round(WD_RANGE[0] / 3600)}–${Math.round(WD_RANGE[1] / 3600)} h` : `~${WD_RANGE[0]}–${WD_RANGE[1]}s`;

// ---------- preview satu-klik: pembulatan, fee, jumlah PERSIS yang diterima B ----------
function updatePreview() {
  const el = $("psPreview");
  if (!el) return;
  const raw = parseFloat($("psAmount").value || "0");
  const recipient = $("psRecipient") ? $("psRecipient").value.trim() : "";
  if (!(raw > 0)) { el.innerHTML = ""; return; }
  const nAll = Math.floor(Math.round(raw * 1e9) / NOTE_LAMPORTS);
  const n = Math.min(MAX_NOTES, nAll);
  if (n < 1) { el.innerHTML = `<span class="bad">Minimum ${fmtSol(NOTE_LAMPORTS)} SOL.</span>`; return; }
  const gross = n * NOTE_LAMPORTS;
  const fee = n * FEE_LAMPORTS;
  const net = n * (NOTE_LAMPORTS - FEE_LAMPORTS);
  const dust = Math.round(raw * 1e9) - gross;
  const dustTxt = dust > 0 ? `<div class="hint">${fmtSol(dust)} SOL stays in your wallet${nAll > MAX_NOTES ? " (max " + MAX_NOTES + " notes per send)" : ""}.</div>` : "";
  const demoTxt = IS_DEMO ? `<div class="warn">DEMO MODE: the deposit is real (devnet) but the withdraw is <b>SIMULATED</b>. Treat the devnet SOL as lost.</div>` : "";
  el.innerHTML = `<div class="ok">✓ ${n} × ${fmtSol(NOTE_LAMPORTS)} = ${fmtSol(gross)} SOL deposited from your wallet</div>
    <div>Relayer fee: −${fmtSol(fee)} SOL (taken from the withdrawal)</div>
    <div class="ok" style="font-size:15px"><b>Recipient gets exactly ${fmtSol(net)} SOL</b>${recipient ? " → " + recipient.slice(0, 12) + "…" : ""}</div>
    ${dustTxt}${demoTxt}
    <div class="hint">Random delay ${fmtDelay()} per note.</div>`;
}

// ---------- kontrol positif: 1 deposit langsung dari wallet aktif ----------
async function doDeposit(noteIdx) {
  const sig = walletType === "keypad"
    ? await (async () => { await api("/api/deposit/server", { noteIndex: noteIdx }, "POST"); return "(server-signed)"; })()
    : await depositNote(noteIdx);
  await api("/api/sync", {}, "POST");
  return sig;
}


// ---------- receiving: receive code + incoming notes (all client-side) ----------
async function receiveKey(skey) {
  const raw = localStorage.getItem("spc_rk");
  if (raw) return SPC.openBox(skey, JSON.parse(raw));
  const k = await SPC.rkGen(); localStorage.setItem("spc_rk", JSON.stringify(await SPC.seal(skey, k))); return k;
}
async function checkIncoming() {
  if (!activePk() || walletType === "keypad" || !$("rxStatus")) return;
  try {
    const skey = await notesKey(); const rk = await receiveKey(skey);
    $("rxCode").value = rk.code;
    const r = await api("/api/mailbox?id=" + (await SPC.mailboxId(rk.code)));
    if (!r.ok) return;
    const have = new Set(); const boxes = JSON.parse(localStorage.getItem("spc_notes") || "[]");
    for (let i = 0; i < boxes.length; i++) { try { have.add((await SPC.loadNote(skey, i)).commitment); } catch {} }
    let got = 0;
    for (const b of r.blobs) { try { const nt = await SPC.decryptWith(rk.priv, b); if (nt.commitment && !have.has(nt.commitment)) { await SPC.saveNote(skey, { ...nt, received: true }); have.add(nt.commitment); got++; } } catch {} }
    const spent = JSON.parse(localStorage.getItem("spc_spent") || "[]");
    const ready = []; const all = JSON.parse(localStorage.getItem("spc_notes") || "[]");
    for (let i = 0; i < all.length; i++) { try { const nt = await SPC.loadNote(skey, i); if (nt.received && !spent.includes(nt.commitment)) ready.push(i); } catch {} }
    $("rxStatus").textContent = ready.length ? `${ready.length} incoming note(s) ready` : "no incoming notes";
    window.__rxReady = ready;
  } catch (e) { $("rxStatus").textContent = "✗ " + e.message; }
}
if ($("btnRxCheck")) $("btnRxCheck").onclick = checkIncoming;
if ($("btnRxWithdraw")) $("btnRxWithdraw").onclick = async () => {
  try {
    await checkIncoming(); const ready = window.__rxReady || []; if (!ready.length) throw new Error("no incoming notes");
    let addr = $("rxAddr").value.trim(); let fan = false;
    if (addr) new solanaWeb3.PublicKey(addr); else fan = true; // empty = one new one-time address per note, derived from the receive key
    const skey = await notesKey(); const t0 = Date.now(); const n = ready.length;
    const items = ready.map((box) => ({ box, at: t0 + 1000 * randBetween(WD_RANGE[0], WD_RANGE[1] + (WD_RANGE[1] - WD_RANGE[0]) * (n - 1)) })).sort((a, b) => a.at - b.at);
    if (fan) { const rk0 = await receiveKey(skey); let ix = parseInt(localStorage.getItem("spc_exit_idx") || "0", 10); for (const it of items) { it.to = (await SPC.exitKey(rk0.priv, ix++)).publicKey.toString(); } localStorage.setItem("spc_exit_idx", String(ix)); window.__exitAddrs = items.map((x) => x.to); $("rxAddr").value = items.map((x) => x.to.slice(0, 6) + "…").join(" "); addr = items[0].to; }
    localStorage.setItem("spc_pending", JSON.stringify(await SPC.seal(skey, { recipient: addr, items })));
    const log = (t) => { $("rxStatus").textContent = t; };
    const res = await runWithdrawPlan(skey, addr, items, log);
    log(`✓ ${res.length} note(s) withdrawn to ${addr}`);
  } catch (e) { $("rxStatus").textContent = "✗ " + e.message; }
};

// ---------- encrypted notes backup ----------
async function notesKey() { return SPCUI.storageKey(walletType, walletType === "browser" ? (BROWSER_KP || browserKeypair()).secretKey : null); }
if ($("btnBackup")) $("btnBackup").onclick = async () => {
  try { if (!activePk()) throw new Error("connect a wallet first"); const n = await SPCUI.exportBackup(await notesKey()); $("backupMsg").textContent = n + " note(s) saved to a file."; } catch (e) { $("backupMsg").textContent = "✗ " + e.message; }
};
if ($("btnRestore")) $("btnRestore").onclick = () => $("restoreFile").click();
if ($("restoreFile")) $("restoreFile").onchange = async (ev) => {
  try { if (!activePk()) throw new Error("connect a wallet first"); const f = ev.target.files[0]; if (!f) return; const n = await SPCUI.importBackup(await notesKey(), await f.text()); $("backupMsg").textContent = n + " note(s) restored."; } catch (e) { $("backupMsg").textContent = "✗ " + e.message; } ev.target.value = "";
};

// ---------- event handlers ----------
$("btnBrowser").onclick = async () => {
  const isNew = !browserKeypair();
  if (!browserKeypair()) createBrowserWallet();
  BROWSER_KP = BROWSER_KP || browserKeypair();
  walletType = "browser";
  saveWalletState();
  if (isNew) await api("/api/airdrop", { address: activePk() }, "POST");
  await refreshWallet();
  $("walletInfo").textContent += isNew ? " — didanai faucet ✓" : " — dipulihkan ✓";
};
if ($("btnKeypad")) $("btnKeypad").onclick = async () => {
  await api("/api/keypad/new", {}, "POST");
  const st = await refreshStatus();
  KEYPAD_PK = st.payer;
  walletType = "keypad";
  saveWalletState(); refreshWallet();
};
$("btnPhantom").onclick = async () => {
  const p = window.phantom?.solana;
  if (!p) { alert("Phantom is not available in this browser. Open this page in a browser with Phantom, or use a browser wallet."); return; }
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
  alert(r.ok ? "5 SOL airdropped ✓" : "airdrop failed (rate limit?)");
  refreshWallet(); refreshStatus();
};
window.__fresh = () => {
  const kp = solanaWeb3.Keypair.generate();
  $("psRecipient").value = kp.publicKey.toString();
  localStorage.setItem("fresh_" + kp.publicKey.toString(), JSON.stringify(Array.from(kp.secretKey)));
};
$("btnPrivateSend").onclick = async () => {
  let recipient = $("psRecipient").value.trim();
  const amount = parseFloat($("psAmount").value || "0");
  if (!(amount > 0)) { alert("Enter an amount"); return; }
  if (!walletType) { alert("Connect a wallet first (top right)."); return; }
  if (!recipient) { window.__fresh(); recipient = $("psRecipient").value.trim(); window.__freshAuto = recipient; }
  const btn = $("btnPrivateSend");
  btn.disabled = true;
  try {
    const useJitter = $("psJitter") ? $("psJitter").checked : true;
    const results = await privateSend(recipient, amount, useJitter);
    if (!results.length) { $("psResult").innerHTML = `<span class="ok">✓ Sent to the receive code</span>`; return; }
    const n = results.length;
    const net = fmtSol(n * (NOTE_LAMPORTS - FEE_LAMPORTS));
    const rows = results.map((j) => {
      if (j.status === "simulated") return `<div class="warn">⚠ SIMULATED — ${j.note || "no real withdraw in the public demo"}</div>`;
      return `<div class="mono"><a href="https://solscan.io/tx/${j.sig}${RPC.includes("devnet") ? "?cluster=devnet" : ""}" target="_blank">${(j.sig || "").slice(0, 24)}…</a></div>`;
    }).join("");
    const anySim = results.some((j) => j.status === "simulated");
    $("psResult").innerHTML = `<span class="${anySim ? "warn" : "ok"}">${anySim ? "⚠ Done: deposit real, withdraw SIMULATED" : `✓ Done: recipient received ${net} SOL`}</span><br>${rows}
      <div class="hint">Deposit and withdrawal are not linked on-chain, but both are public.</div>`;
    if (window.__freshAuto === recipient) {
      const sk = localStorage.getItem("fresh_" + recipient);
      $("psResult").innerHTML += `<div class="warn">Recipient is a new address <span class="mono">${recipient}</span>. This is the only copy of its key: <a id="dlkey" href="data:application/json;charset=utf-8,${encodeURIComponent(sk)}" download="recipient-${recipient.slice(0, 6)}.json">download key</a>.</div>`;
    }
    refreshNotes();
    if (window.showTxPopup) window.showTxPopup({ deposits: window.__depSigs.slice(), withdraws: results.filter((j) => j.status !== "simulated" && j.sig).map((j) => j.sig), simulated: anySim, net });
  } catch (e) {
    $("psResult").innerHTML = `<span class="bad">✗ ${e.message || e}</span>`;
    try { const st = JSON.parse(localStorage.getItem("pp_pending") || "null"); if (st && st.stage === "deposited") { $("psResult").innerHTML += `<div class="warn">Deposit is in. Reconnect your wallet to continue.</div>`; } } catch {}
  } finally {
    btn.disabled = false;
  }
};
$("psAmount").oninput = updatePreview;
$("psRecipient").oninput = updatePreview;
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
    $("sendResult").innerHTML = `<span class="ok">✓ sent: ${sig}</span><div class="banner">⚠ a plain transfer is fully traceable</div>`;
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


// ---------- Stealth address (sRFC-0042-style, inline, no deps; divalidasi vs @noble/curves + @solana/web3.js) ----------
const B58A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58enc(buf) {
  let zeros = 0; while (zeros < buf.length && buf[zeros] === 0) zeros++;
  let n = 0n; for (const b of buf) n = n * 256n + BigInt(b);
  let s = ""; while (n > 0n) { s = B58A[Number(n % 58n)] + s; n /= 58n; }
  return "1".repeat(zeros) + s;
}
function b58dec(str) {
  let n = 0n; for (const c of str) { const i = B58A.indexOf(c); if (i < 0) throw new Error("base58 invalid"); n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = "0" + hex;
  let zeros = 0; while (zeros < str.length && str[zeros] === "1") zeros++;
  const body = hex.match(/../g) ? hex.match(/../g).map((h) => parseInt(h, 16)) : [];
  return Uint8Array.from([...new Array(zeros).fill(0), ...body]);
}
const STEALTH = (() => {
// Stealth address (gaya sRFC-0042 / silent payments) untuk ed25519/Solana.
// Meta address R = r·G. Pembayar: ephemeral e, E=e·G (disimpan pengguna), S=e·R,
// tweak t=SHA512("stealth"||S) mod l, alamat sekali pakai P = R + t·G.
// Penerima: t = SHA512("stealth"||r·E), kunci privat = (r + t) mod l.
// Tanpa dependensi (BigInt murni) — aman untuk browser. DEVNET/prototipe.
const P_FIELD = 2n ** 255n - 19n;
const L_ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;
const D_ED = (() => { const i = powmod(121666n, P_FIELD - 2n, P_FIELD); return (P_FIELD - 121665n) * i % P_FIELD; })();
const I_SQRTM1 = powmod(2n, (P_FIELD - 1n) / 4n, P_FIELD);
function mod(a, m = P_FIELD) { const r = a % m; return r >= 0n ? r : r + m; }
function powmod(b, e, m) { let r = 1n, x = mod(b, m); while (e > 0n) { if (e & 1n) r = r * x % m; x = x * x % m; e >>= 1n; } return r; }
// Extended twisted Edwards coords (X,Y,Z,T), a=-1.
const G = (() => {
  const gy = mod(4n * powmod(5n, P_FIELD - 2n, P_FIELD));
  const gx = xrecover(gy);
  return { X: gx, Y: gy, Z: 1n, T: mod(gx * gy) };
})();
function xrecover(y) {
  const xx = mod(mod(y * y - 1n) * powmod(mod(D_ED * y * y + 1n), P_FIELD - 2n, P_FIELD));
  let x = powmod(xx, (P_FIELD + 3n) / 8n, P_FIELD);
  if (mod(x * x - xx) !== 0n) x = mod(x * I_SQRTM1);
  if (x & 1n) x = P_FIELD - x;
  return x;
}
function pAdd(p, q) {
  const A = mod((p.Y - p.X) * (q.Y - q.X)), B = mod((p.Y + p.X) * (q.Y + q.X));
  const C = mod(2n * D_ED * p.T * q.T), Dd = mod(2n * p.Z * q.Z);
  const E = B - A, F = Dd - C, Gg = Dd + C, H = B + A;
  return { X: mod(E * F), Y: mod(Gg * H), Z: mod(F * Gg), T: mod(E * H) };
}
function pDouble(p) { return pAdd(p, p); }
function pMul(p, s) {
  let r = { X: 0n, Y: 1n, Z: 1n, T: 0n }, q = p;
  while (s > 0n) { if (s & 1n) r = pAdd(r, q); q = pDouble(q); s >>= 1n; }
  return r;
}
function encodePoint(p) {
  const iz = powmod(p.Z, P_FIELD - 2n, P_FIELD);
  const x = mod(p.X * iz), y = mod(p.Y * iz);
  const b = y.toString(16).padStart(64, "0").match(/../g).map((h) => parseInt(h, 16)).reverse();
  if (x & 1n) b[31] |= 0x80;
  return Uint8Array.from(b);
}
function hexLE(b) { return Array.from(b).reverse().map((v) => v.toString(16).padStart(2, "0")).join(""); }
function decodePoint(b) {
  const y = BigInt("0x" + hexLE(b)) & ((1n << 255n) - 1n);
  const sign = (b[31] & 0x80) ? 1n : 0n;
  let x = xrecover(y);
  if ((x & 1n) !== sign) x = P_FIELD - x;
  return { X: x, Y: y, Z: 1n, T: mod(x * y) };
}
async function sha512(buf) { return new Uint8Array(await crypto.subtle.digest("SHA-512", buf)); }
function bytesLE(b) { return BigInt("0x" + hexLE(b)); }
function scalarFromSeed(seed32) { // ed25519 secret expansion: clamp(sha512(seed)[:32])
  return sha512(seed32).then((h) => { const a = h.slice(0, 32); a[0] &= 248; a[31] &= 127; a[31] |= 64; return bytesLE(a); });
}
async function tweak(S_enc) {
  const tag = new TextEncoder().encode("privacy-solana-stealth-v1");
  const h = await sha512(Uint8Array.from([...tag, ...S_enc]));
  return bytesLE(h) % L_ORDER;
}


  return { L_ORDER, G, pMul, pAdd, encodePoint, decodePoint, scalarFromSeed, tweak };
})();
async function stealthNewMeta() {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const r = await STEALTH.scalarFromSeed(seed);
  const R = STEALTH.pMul(STEALTH.G, r);
  const meta = b58enc(STEALTH.encodePoint(R));
  localStorage.setItem("stealthMeta", JSON.stringify({ seedHex: [...seed].map((b) => b.toString(16).padStart(2, "0")).join(""), meta }));
  return meta;
}
function stealthLoadMeta() { try { return JSON.parse(localStorage.getItem("stealthMeta") || "null"); } catch { return null; } }
async function stealthDeriveAddr(metaAddr) {
  const R = STEALTH.decodePoint(b58dec(metaAddr));
  const e = (() => { const b = crypto.getRandomValues(new Uint8Array(32)); return BigInt("0x" + [...b].map((v) => v.toString(16).padStart(2, "0")).join("")) % STEALTH.L_ORDER; })();
  const E = STEALTH.pMul(STEALTH.G, e);
  const S = STEALTH.pMul(R, e);
  const t = await STEALTH.tweak(STEALTH.encodePoint(S));
  const P = STEALTH.pAdd(R, STEALTH.pMul(STEALTH.G, t));
  return { addr: b58enc(STEALTH.encodePoint(P)), ephemeral: b58enc(STEALTH.encodePoint(E)) };
}
async function stealthRecover(metaSeedHex, ephemeral) {
  const seed = Uint8Array.from(metaSeedHex.match(/../g).map((h) => parseInt(h, 16)));
  const r = await STEALTH.scalarFromSeed(seed);
  const E = STEALTH.decodePoint(b58dec(ephemeral));
  const S = STEALTH.pMul(E, r);
  const t = await STEALTH.tweak(STEALTH.encodePoint(S));
  const priv = (r + t) % STEALTH.L_ORDER;
  const addr = b58enc(STEALTH.encodePoint(STEALTH.pMul(STEALTH.G, priv)));
  return { addr, privHex: priv.toString(16) };
}
function bindStealthUI() {
  const out = () => $("stealthOut");
  const meta = stealthLoadMeta();
  if (meta && out()) out().textContent = "meta address: " + meta.meta;
  const bm = $("btnStealthMeta");
  if (bm) bm.onclick = async () => { const m = await stealthNewMeta(); out().innerHTML = "meta address (aman dibagikan): <b>" + m + "</b><br>Seed meta tersimpan LOKAL di browser ini. Backup: pulihkan lewat tombol yang sama di perangkat lain TIDAK bisa — catat seed dari localStorage bila perlu."; };
  const ba = $("btnStealthAddr");
  if (ba) ba.onclick = async () => {
    const m = stealthLoadMeta();
    if (!m) { out().textContent = "Buat meta address dulu."; return; }
    const r = await stealthDeriveAddr(m.meta);
    if ($("psRecipient")) { $("psRecipient").value = r.addr; if (typeof updatePreview === "function") updatePreview(); }
    out().innerHTML = "alamat sekali pakai: <b>" + r.addr + "</b> (sudah diisi ke wallet B)<br>ephemeral E: " + r.ephemeral + " — SIMPAN bersama backup note; tanpa memo on-chain, E dibutuhkan untuk memulihkan kunci alamat ini.";
  };
  const br = $("btnStealthRecover");
  if (br) br.onclick = async () => {
    const m = stealthLoadMeta();
    if (!m) { out().textContent = "Tidak ada meta address di browser ini."; return; }
    const eph = prompt("Tempel ephemeral E dari kiriman:");
    if (!eph) return;
    try {
      const r = await stealthRecover(m.seedHex, eph.trim());
      out().innerHTML = "alamat: <b>" + r.addr + "</b><br>private key (skalar mentah hex, 64 char): " + r.privHex + "<br>Catatan jujur: ini skalar hasil tweak, bukan seed standar — import butuh tooling khusus (devnet).";
    } catch (e) { out().textContent = "E tidak valid: " + e.message; }
  };
}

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
  bindStealthUI();
  setInterval(refreshAnonSet, 60000);
})();


// Resume of an interrupted send lives in resumePending() above (encrypted plan, in-browser proving).
setTimeout(resumePending, 1500);
