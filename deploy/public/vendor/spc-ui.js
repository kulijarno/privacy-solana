// Private path: everything secret happens in this page. The server only gets public inputs + proof.
const SPCUI = (() => {
  const files = new Map(), fds = new Map(); let nextfd = 10, wasmReady = false; const out = [];
  const err = (c) => { const e = new Error(c); e.code = c; return e; };
  const st = (n, d) => ({ dev: 0, ino: 0, mode: d ? 0o40755 : 0o100644, nlink: 1, uid: 0, gid: 0, rdev: 0, size: n, blksize: 4096, blocks: 0, atimeMs: 0, mtimeMs: 0, ctimeMs: 0, isDirectory: () => !!d });
  function installFs() {
    if (wasmReady) return; wasmReady = true; const fsx = globalThis.fs, ow = fsx.write, dec = new TextDecoder();
    fsx.open = (p, fl, m, cb) => { if (!files.has(p)) { if (fl & 64) files.set(p, new Uint8Array(0)); else return cb(err("ENOENT")); } if ((fl & 64) && (fl & 512)) files.set(p, new Uint8Array(0)); const fd = nextfd++; fds.set(fd, { p, pos: 0 }); cb(null, fd); };
    fsx.close = (fd, cb) => { fds.delete(fd); cb(null); };
    fsx.fstat = (fd, cb) => cb(null, st(files.get(fds.get(fd).p).length));
    fsx.stat = fsx.lstat = (p, cb) => files.has(p) ? cb(null, st(files.get(p).length)) : (p === "." || p === "/" || p === "" ? cb(null, st(0, 1)) : cb(err("ENOENT")));
    fsx.read = (fd, buf, off, len, pos, cb) => { const f = fds.get(fd), d = files.get(f.p), at = pos == null ? f.pos : pos, n = Math.max(0, Math.min(len, d.length - at)); buf.set(d.subarray(at, at + n), off); if (pos == null) f.pos += n; cb(null, n); };
    fsx.write = (fd, buf, off, len, pos, cb) => { if (fd <= 2) { out.push(dec.decode(buf.subarray(off, off + len))); return ow.call(fsx, fd, buf, off, len, pos, cb); } const f = fds.get(fd); let d = files.get(f.p); const at = pos == null ? f.pos : pos; if (at + len > d.length) { const n = new Uint8Array(at + len); n.set(d); d = n; files.set(f.p, d); } d.set(buf.subarray(off, off + len), at); if (pos == null) f.pos += len; cb(null, len); };
  }
  const base = "/vendor/client/";
  const get = async (f) => { const r = await fetch(base + f); if (!r.ok) throw new Error("could not load " + f); return new Uint8Array(await r.arrayBuffer()); };
  async function prove(inputs) {
    installFs();
    const circ = JSON.parse(new TextDecoder().decode(await get("withdraw.json")));
    const wit = await SPC.witness(circ, inputs, base + "acvm_js_bg.wasm", base + "noirc_abi_wasm_bg.wasm");
    for (const f of ["withdraw.json", "withdraw.ccs", "withdraw.pk"]) files.set(f, await get(f));
    files.set("withdraw.gz", new Uint8Array(wit)); files.delete("withdraw.proof"); files.delete("withdraw.pw"); out.length = 0;
    const go = new Go(); go.argv = ["sunspot", "prove", "withdraw.json", "withdraw.gz", "withdraw.ccs", "withdraw.pk"];
    const { instance } = await WebAssembly.instantiateStreaming(fetch(base + "sunspot.wasm"), go.importObject);
    await go.run(instance);
    const pr = files.get("withdraw.proof"), pw = files.get("withdraw.pw");
    if (!pr || !pw) throw new Error("proof generation failed on this device");
    const packed = new Uint8Array(4 + pr.length + pw.length); new DataView(packed.buffer).setUint32(0, pr.length, true); packed.set(pr, 4); packed.set(pw, 4 + pr.length);
    return packed;
  }
  // storage key comes from the wallet itself, so no passphrase prompt
  async function storageKey(walletType, browserSecret) {
    if (walletType === "phantom") {
      const r = await window.phantom.solana.signMessage(new TextEncoder().encode("privacy-solana: encrypt my notes on this device"), "utf8");
      return SPC.hex(r.signature);
    }
    return SPC.hex(browserSecret);
  }
  // Backup file = the same AES-GCM boxes already stored in localStorage (ciphertext only).
  async function exportBackup(skey) {
    const boxes = JSON.parse(localStorage.getItem("spc_notes") || "[]");
    if (!boxes.length) throw new Error("no notes to back up on this device");
    for (const b of boxes) { try { await SPC.openBox(skey, b); } catch { throw new Error("these notes were saved with a different wallet"); } }
    const blob = new Blob([JSON.stringify({ v: 1, notes: boxes })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "privacy-notes-backup.json"; document.body.appendChild(a); a.click(); a.remove();
    return boxes.length;
  }
  async function importBackup(skey, text) {
    const j = JSON.parse(text); if (!j || j.v !== 1 || !Array.isArray(j.notes)) throw new Error("not a notes backup file");
    const have = JSON.parse(localStorage.getItem("spc_notes") || "[]"), seen = new Set(have.map((b) => b.ct));
    let added = 0;
    for (const b of j.notes) { try { await SPC.openBox(skey, b); } catch { throw new Error("this backup belongs to a different wallet"); } if (!seen.has(b.ct)) { have.push(b); added++; } }
    localStorage.setItem("spc_notes", JSON.stringify(have)); return added;
  }
  return { prove, storageKey, exportBackup, importBackup };
})();
window.SPCUI = SPCUI;
