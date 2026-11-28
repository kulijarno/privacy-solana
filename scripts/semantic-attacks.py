#!/usr/bin/env python3
"""Semantic attack tests — T2 fake-root, T3a naive-tamper, T3b smart-tamper.
Tiap serangan WAJIB ditolak dengan Anchor error code yang SESUAI (bukan alasan lain)."""
import os, subprocess, sys, json, urllib.request

RPC = "http://127.0.0.1:8899"
HOME = os.path.expanduser("~")
ROOT = f"{HOME}/privacy-solana"
KEYA = f"{ROOT}/keys-atk"
KEYW = f"{KEYA}/payer.json"
SPC = f"{ROOT}/client/target/release/spc"
env = {**os.environ, "SPC_PROGRAM_ID": "", "SPC_CIRCUIT_DIR": f"{ROOT}/circuits/withdraw"}

def rpc(m, p):
    req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req))["result"]

def pubkey_of(kp_file):
    out = subprocess.run(["solana-keygen", "pubkey", kp_file], capture_output=True, text=True,
                         env={**os.environ, "PATH": os.environ.get("PATH","") + f":{HOME}/.local/share/solana/install/active_release/bin"}).stdout.strip()
    return out

# env program id dari keypair konvensi
prog = pubkey_of(f"{ROOT}/target/deploy/shielded_pool-keypair.json")
env["SPC_PROGRAM_ID"] = prog

def ensure_keypair(f):
    if not os.path.exists(f):
        subprocess.run(["solana-keygen", "new", "--force", "-o", f, "--no-bip39-passphrase"],
                       capture_output=True, env={**os.environ, "PATH": os.environ.get("PATH","") + f":{HOME}/.local/share/solana/install/active_release/bin"})
    return pubkey_of(f)

def withdraw(note, recipient, extra=()):
    cmd = [SPC, "--wallet", KEYW, "--keystore", f"{KEYA}/notes.json", "--rpc", RPC,
           "withdraw", "--note", str(note), "--recipient", recipient, *extra]
    r = subprocess.run(cmd, capture_output=True, text=True, env=env)
    return r.returncode, (r.stdout + r.stderr)

def attack(name, expected_code, note, recipient, extra, positive=False):
    rc, out = withdraw(note, recipient, extra)
    ok = (rc == 0) if positive else (rc != 0 and expected_code.lower() in out.lower())
    marker = "✓" if ok else "✗"
    detail = ""
    if not positive and rc != 0:
        for line in out.splitlines():
            if "Error Code:" in line or "already in use" in line or "StaleRoot" in line:
                detail = line.strip()[:110]; break
    print(f"{marker} {name}")
    if detail: print(f"   → {detail}")
    if not ok and rc != 0:
        tail = out.strip().splitlines()[-3:]
        for l in tail: print(f"   | {l[:110]}")
    return ok

passed = failed = 0
print("== validator:", rpc("getVersion", [])["solana-core"], "===")

REC1 = ensure_keypair(f"{KEYA}/recipient.json")
REC2 = ensure_keypair(f"{KEYA}/recipient2.json")
REC3 = ensure_keypair(f"{KEYA}/recipient3.json")

# T1 double-spend: withdraw note 1 dua kali (pertama sukses → kedua nullifier sama)
rc1, out1 = withdraw(1, REC1)
t1_ok = rc1 == 0
rc2, out2 = withdraw(1, REC2)
t1_double_rejected = rc2 != 0
t1_pass = t1_ok and t1_double_rejected
print(("✓ " if t1_pass else "✗ ") + f"T1 DOUBLE-SPEND: withdraw#1 {'sukses' if t1_ok else 'GAGAL'}, replay {'DITOLAK ✓' if t1_double_rejected else 'DITERIMA — SERIUS!'}")
if not t1_double_rejected:
    for l in out2.strip().splitlines()[-2:]: print("   |", l[:110])
passed += t1_pass; failed += (not t1_pass)

# T2 fake root (note 2 — tetap unspendable karena penolakan atomik)
if attack("T2 FAKE ROOT → StaleRoot", "StaleRoot", 2, REC2, ["--fake-root"]):
    passed += 1
else:
    failed += 1

# T3a naive tamper (pubkey ganti, hash tetap)
if attack("T3a TAMPER NAIVE → RecipientMismatch", "RecipientMismatch", 2, REC2, ["--tamper-recipient", REC3]):
    passed += 1
else:
    failed += 1

# T3b smart tamper (pubkey + hash diganti → binding pw↔args menangkap)
if attack("T3b TAMPER SMART → PiMismatch", "PiMismatch", 2, REC2, ["--tamper-recipient-smart", REC3]):
    passed += 1
else:
    failed += 1

print(f"\nSEMANTIC ATTACKS: {passed} PASS / {failed} FAIL")
sys.exit(1 if failed else 0)
