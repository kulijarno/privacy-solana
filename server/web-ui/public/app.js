// Private Send UI. Devnet only. Minimal on purpose.
const $ = (id) => document.getElementById(id);
const CODE = new URLSearchParams(location.search).get("code") || sessionStorage.getItem("pp_code") || "";
if (CODE) sessionStorage.setItem("pp_code", CODE);

let RPC = "https://api.devnet.solana.com", NOTE = 10_000_000, FEE = 1_000_000, WD = [60, 180], DEMO = false;
let walletType = null, phantomPk = null, TEMP = null, BUSY = false;
const sol = (l) => (l / 1e9).toFixed(9).replace(/\.?0+$/, "") || "0";
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const hex = (h) => new Uint8Array(h.match(/.{1,2}/g).map((b) => parseInt(b, 16)));
const log = (t, cls) => { const el = $("log"); el.textContent = t; el.className = cls || ""; };

async function api(path, body, method) {
  const opt = { method: method || (body ? "POST" : "GET"), headers: { "Content-Type": "application/json" }, credentials: "same-origin" };
  if (body) opt.body = JSON.stringify(body);
  const url = CODE ? path + (path.includes("?") ? "&" : "?") + "code=" + encodeURIComponent(CODE) : path;
  let r;
  try { r = await fetch(url, opt); } catch (e) { return { ok: false, error: "Cannot reach the server. The demo link may have changed." }; }
  const t = await r.text(); let j = {};
  try { j = JSON.parse(t); } catch { j = { error: "Server answered HTTP " + r.status }; }
  return { status: r.status, ...j };
}

function pk() { return walletType === "phantom" ? phantomPk : walletType === "temp" && TEMP ? TEMP.publicKey.toString() : ""; }

async function refreshStatus() {
  const s = await api("/api/status");
  if (s.rpcUrl) RPC = s.rpcUrl;
  if (s.noteLamports) NOTE = s.noteLamports;
  if (s.feeLamports != null) FEE = s.feeLamports;
  if (s.withdrawDelaySec) WD = s.withdrawDelaySec;
  DEMO = !!s.demo;
  $("net").textContent = "Solana " + (s.network || "devnet") + ", test funds only";
  $("amount").step = sol(NOTE);
  if (DEMO) { $("btnSend").disabled = true; log("Sending is switched off on this host. It cannot create proofs.", "bad"); }
  update();
  return s;
}

async function refreshK() {
  try {
    const s = await api("/api/status");
    const conn = new solanaWeb3.Connection(RPC, "confirmed");
    const acc = await conn.getAccountInfo(new solanaWeb3.PublicKey(s.poolPda));
    const next = Number(acc.data.readBigUInt64LE(9));
    const used = (await conn.getProgramAccounts(new solanaWeb3.PublicKey(s.programId), { filters: [{ dataSize: 41 }] })).length;
    const k = next - used;
    $("kline").textContent = "Right now " + k + " unspent notes are in the pool" + (k < 20 ? ", which is a small set." : ".");
  } catch {}
}

async function balance() {
  if (!pk()) return "";
  try { return (await new solanaWeb3.Connection(RPC, "confirmed").getBalance(new solanaWeb3.PublicKey(pk()))) / 1e9; } catch { return ""; }
}

async function showWallet() {
  if (!pk()) { $("walletInfo").textContent = "Not connected"; update(); return; }
  const b = await balance();
  $("walletInfo").textContent = pk() + (b !== "" ? "  (" + Number(b).toFixed(4) + " SOL)" : "");
  update();
}

function validRecipient() { try { new solanaWeb3.PublicKey($("recipient").value.trim()); return $("recipient").value.trim().length >= 32; } catch { return false; } }

function notes() { const v = parseFloat($("amount").value); return Math.min(10, Math.floor(Math.round(v * 1e9) / NOTE)); }

function update() {
  const n = notes();
  const recv = n * (NOTE - FEE);
  $("sum").textContent = n >= 1
    ? "You deposit " + sol(n * NOTE) + " SOL. The recipient gets " + sol(recv) + " SOL after a " + sol(n * FEE) + " SOL fee. Delay about " + WD[0] + " to " + WD[1] + " s per note."
    : "The amount must be at least " + sol(NOTE) + " SOL (one note). Amounts are rounded down to a multiple of " + sol(NOTE) + ", at most 10 notes.";
  $("btnSend").disabled = DEMO || BUSY || !pk() || n < 1 || !validRecipient();
}

async function signAndSend(ixs) {
  const conn = new solanaWeb3.Connection(RPC, "confirmed");
  const bh = await conn.getLatestBlockhash();
  const payer = new solanaWeb3.PublicKey(pk());
  const tx = new solanaWeb3.Transaction({ feePayer: payer, recentBlockhash: bh.blockhash });
  ixs.forEach((i) => tx.add(i));
  let raw;
  if (walletType === "temp") { tx.sign(TEMP); raw = tx.serialize(); }
  else raw = (await window.phantom.solana.signTransaction(tx)).serialize();
  const sig = await conn.sendRawTransaction(raw);
  await conn.confirmTransaction(sig, "confirmed");
  return sig;
}

async function deposit(prep) {
  const disc = new Uint8Array((await crypto.subtle.digest("SHA-256", new TextEncoder().encode("global:deposit"))).slice(0, 8));
  const ixs = [solanaWeb3.ComputeBudgetProgram.setComputeUnitLimit({ units: 40000 * prep.notes.length + 20000 })];
  for (const n of prep.notes) {
    const data = new Uint8Array(40); data.set(disc, 0); data.set(hex(n.commitment_hex), 8);
    ixs.push(new solanaWeb3.TransactionInstruction({
      programId: new solanaWeb3.PublicKey(prep.programId),
      keys: [
        { pubkey: new solanaWeb3.PublicKey(prep.poolPda), isSigner: false, isWritable: true },
        { pubkey: new solanaWeb3.PublicKey(pk()), isSigner: true, isWritable: true },
        { pubkey: solanaWeb3.SystemProgram.programId, isSigner: false, isWritable: false },
      ], data }));
  }
  return signAndSend(ixs);
}

async function send() {
  const recipient = $("recipient").value.trim(), n = notes();
  if (recipient === pk()) return log("The recipient is your own wallet. That gives no privacy. Use a different address.", "bad");
  BUSY = true; update();
  try {
    const need = n * NOTE + 30000 * n, bal = await balance();
    if (bal !== "" && bal * 1e9 < need) throw new Error("This wallet has " + Number(bal).toFixed(4) + " devnet SOL and needs about " + sol(need) + ". Get devnet SOL at faucet.solana.com.");
    log("Creating " + n + " note" + (n > 1 ? "s" : "") + "...");
    let nb = await api("/api/note/newbatch", { count: n });
    if (!nb.ok) { await sleep(3); nb = await api("/api/note/newbatch", { count: n }); }
    if (!nb.ok) throw new Error("Could not create notes: " + (nb.error || "HTTP " + nb.status));
    log("Approve one transaction in your wallet: " + sol(n * NOTE) + " SOL in total.");
    const dsig = await deposit(nb);
    log("Deposited. Waiting for the pool to sync...");
    await api("/api/sync", {});
    const idx = nb.notes.map((x) => x.index).sort(() => Math.random() - 0.5);
    const jobs = [];
    for (const i of idx) {
      const d = WD[0] + Math.floor(Math.random() * (WD[1] - WD[0] + 1)) * Math.max(1, n);
      const r = await api("/api/withdraw", { noteIndex: i, recipient, delaySec: d });
      if (!r.ok) throw new Error("Withdraw was refused: " + (r.error || "HTTP " + r.status) + ". Your deposit " + dsig + " is in the pool.");
      jobs.push(r.jobId);
    }
    let done = 0, last = "";
    for (const id of jobs) {
      for (;;) {
        const s = await api("/api/withdraw/status?jobId=" + id);
        if (!s.ok) throw new Error(s.error || "Status check failed");
        const j = s.job;
        if (j.status === "done") { done++; last = j.sig; break; }
        if (j.status === "error") throw new Error("The withdrawal failed on-chain. Your deposit is still in the pool.");
        const q = s.queue || {};
        log("Withdrawal " + (done + 1) + " of " + jobs.length + ": " + (j.status === "running" ? "proving and sending..." : j.status === "awaiting-k" ? "waiting for more users in the pool (k " + (j.k ?? "?") + " of " + (j.kMin ?? "?") + ")" : "waiting out the delay, about " + (q.etaRemainingSec ?? "?") + " s left"));
        await sleep(5);
      }
    }
    log("Done. " + sol(done * (NOTE - FEE)) + " SOL sent to " + recipient + ".\nLast withdrawal: " + last + "\nThe deposit and the recipient are both visible on-chain. The pool only breaks the link between them.", "ok");
  } catch (e) { log(e.message || String(e), "bad"); }
  BUSY = false; showWallet();
}

$("mode").onchange = () => { const b = $("mode").value === "bridge"; $("sendPanel").classList.toggle("hide", b); $("bridgePanel").classList.toggle("hide", !b); };
$("btnPhantom").onclick = async () => {
  const p = window.phantom && window.phantom.solana;
  if (!p) return log("Phantom was not found in this browser. Use the temporary wallet, or open this page in a browser with Phantom.", "bad");
  try { phantomPk = (await p.connect()).publicKey.toString(); walletType = "phantom"; log(""); showWallet(); } catch (e) { log("Connection was cancelled.", "bad"); }
};
$("btnTemp").onclick = () => {
  let raw = sessionStorage.getItem("pp_temp");
  TEMP = raw ? solanaWeb3.Keypair.fromSecretKey(new Uint8Array(JSON.parse(raw))) : solanaWeb3.Keypair.generate();
  if (!raw) sessionStorage.setItem("pp_temp", JSON.stringify(Array.from(TEMP.secretKey)));
  walletType = "temp";
  log("Temporary wallet. It lives in this tab only and is lost when you close it. Send devnet SOL to the address above (faucet.solana.com), then reload the balance by clicking this button again.");
  showWallet();
};
$("recipient").oninput = update; $("amount").oninput = update; $("btnSend").onclick = send;
(async () => { await refreshStatus(); showWallet(); refreshK(); })();
