// TEST ONLY: can a Vercel Hobby function run nargo + sunspot prove? Devnet test fixture, no secrets of value.
const fs = require('fs'), zlib = require('zlib'), path = require('path'), cp = require('child_process');
function untar(buf, dest) {
  const d = zlib.gunzipSync(buf); let o = 0, n = 0;
  while (o + 512 <= d.length) {
    const h = d.subarray(o, o + 512); if (h.every((b) => b === 0)) break;
    let name = h.subarray(0, 100).toString().replace(/\0.*$/, ''); const pre = h.subarray(345, 500).toString().replace(/\0.*$/, ''); if (pre) name = pre + '/' + name;
    const size = parseInt(h.subarray(124, 136).toString().replace(/\0.*$/, '').trim() || '0', 8); const type = String.fromCharCode(h[156]);
    const mode = parseInt(h.subarray(100, 108).toString().replace(/\0.*$/, '').trim() || '644', 8);
    o += 512; const p = path.join(dest, name.replace(/^\.\//, ''));
    if (type === '5') fs.mkdirSync(p, { recursive: true });
    else if (type === '0' || type === '\0') { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d.subarray(o, o + size), { mode }); n++; }
    o += Math.ceil(size / 512) * 512;
  }
  return n;
}
function run(cmd, args, cwd, env) {
  const t = Date.now(); const r = cp.spawnSync(cmd, args, { cwd, env: { ...process.env, HOME: '/tmp/home', ...env }, encoding: 'utf8', maxBuffer: 1 << 24 });
  return { cmd: path.basename(cmd) + ' ' + args.join(' ').slice(0, 60), status: r.status, signal: r.signal, ms: Date.now() - t, out: ((r.stdout || '') + (r.stderr || '')).slice(-300), err: r.error && String(r.error) };
}
module.exports = async (req, res) => {
  const R = { node: process.version, platform: process.platform + '/' + process.arch, steps: [] };
  const T0 = Date.now();
  try {
    const W = '/tmp/w'; fs.rmSync(W, { recursive: true, force: true }); fs.mkdirSync(W, { recursive: true }); fs.mkdirSync('/tmp/home', { recursive: true });
    let t = Date.now();
    const br = await fetch('https://z5uw3bnrdq67yvoa.public.blob.vercel-storage.com/8-proofbundle.tgz'); const bundle = Buffer.from(await br.arrayBuffer()); R.bundleBytes = bundle.length; R.bundleStatus = br.status;
    R.steps.push({ step: 'download+untar bundle', files: untar(bundle, W), ms: Date.now() - t }); fs.copyFileSync(path.join(__dirname, '..', 'Prover.toml'), W + '/circuit/Prover.toml');
    t = Date.now();
    const r = await fetch('https://github.com/noir-lang/noir/releases/download/v1.0.0-beta.22/nargo-x86_64-unknown-linux-gnu.tar.gz'); const nb = Buffer.from(await r.arrayBuffer());
    R.steps.push({ step: 'download nargo', status: r.status, bytes: nb.length, ms: Date.now() - t });
    t = Date.now(); untar(nb, W); fs.chmodSync(W + '/nargo', 0o755); fs.chmodSync(W + '/sunspot-bin', 0o755);
    R.steps.push({ step: 'untar nargo', ms: Date.now() - t });
    R.steps.push(run(W + '/nargo', ['--version'], W));
    R.steps.push(run(W + '/nargo', ['execute'], W + '/circuit'));
    R.steps.push(run(W + '/sunspot-bin', ['prove', 'target/withdraw.json', 'target/withdraw.gz', 'target/withdraw.ccs', 'target/withdraw.pk'], W + '/circuit'));
    for (const f of ['withdraw.proof', 'withdraw.pw', 'withdraw.gz']) { try { R[f] = fs.statSync(W + '/circuit/target/' + f).size; } catch { R[f] = null; } }
    R.mem = process.memoryUsage().rss >> 20;
  } catch (e) { R.error = String(e && e.stack || e).slice(0, 600); }
  R.totalMs = Date.now() - T0;
  res.setHeader('content-type', 'application/json'); res.statusCode = 200; res.end(JSON.stringify(R, null, 1));
};
