#!/usr/bin/env python3
# Pulihkan keypair devnet dari mnemonic BIP39 (derivasi identik solana-keygen:
# PBKDF2-HMAC-SHA512(salt="mnemonic", 2048) -> seed[:32] -> ed25519 keypair).
import hashlib, json, os

# Jangan pernah hardcode seed phrase di repo. Isi lewat environment variable.
MNEMONIC = os.environ.get("MNEMONIC", "").strip()
if not MNEMONIC:
    raise SystemExit("MNEMONIC env var wajib diisi (devnet-only; jangan commit seed phrase).")
EXPECT_PUB_B58 = os.environ.get("EXPECT_PUB_B58", "95oHESHBu6baQNXaDesR2ToxEJ5oWVMQ429QBQtxpn4C")

# ---- ed25519 reference (RFC 8032) ----
q = 2**255 - 19
l = 2**252 + 27742317777372353535851937790883648493

def H(m): return hashlib.sha512(m).digest()
def inv(x): return pow(x, q - 2, q)

d = (-121665 * inv(121666)) % q
I = pow(2, (q - 1) // 4, q)

def xrecover(y):
    xx = (y * y - 1) * inv(d * y * y + 1)
    x = pow(xx, (q + 3) // 8, q)
    if (x * x - xx) % q != 0:
        x = (x * I) % q
    if x % 2 != 0:
        x = q - x
    return x

By = (4 * inv(5)) % q
Bx = xrecover(By)
B = (Bx % q, By % q)
ident = (0, 1)

def edwards_add(P, Q):
    x1, y1 = P; x2, y2 = Q
    x3 = (x1 * y2 + x2 * y1) * inv(1 + d * x1 * x2 * y1 * y2)
    y3 = (y1 * y2 + x1 * x2) * inv(1 - d * x1 * x2 * y1 * y2)
    return (x3 % q, y3 % q)

def scalarmult(P, e):
    if e == 0: return ident
    Q = scalarmult(P, e // 2)
    Q = edwards_add(Q, Q)
    if e & 1: Q = edwards_add(Q, P)
    return Q

def encodepoint(P):
    x, y = P
    bits = [(y >> i) & 1 for i in range(255)] + [x & 1]
    return bytes(sum(bits[i * 8 + j] << j for j in range(8)) for i in range(32))

def pubkey_from_seed(seed: bytes) -> bytes:
    h = H(seed)
    a_bytes = bytearray(h[:32])
    a_bytes[0] &= 248
    a_bytes[31] &= 63
    a_bytes[31] |= 64
    a = int.from_bytes(a_bytes, "little") % l
    return encodepoint(scalarmult(B, a))

# ---- BIP39 seed (PBKDF2-HMAC-SHA512, salt "mnemonic", 2048 iter) ----
seed = hashlib.pbkdf2_hmac("sha512", MNEMONIC.encode(), b"mnemonic", 2048, 64)[:32]
pub = pubkey_from_seed(seed)

b58alpha = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
def b58(b):
    n = int.from_bytes(b, "big"); s = ""
    while n > 0:
        n, r = divmod(n, 58); s = b58alpha[r] + s
    for byte in b:
        if byte == 0: s = "1" + s
        else: break
    return s

print("pubkey b58:", b58(pub))
print("expected  :", EXPECT_PUB_B58)
assert b58(pub) == EXPECT_PUB_B58, "PUBKEY TIDAK COCOK — derivasi salah"

keypair = list(seed + pub)
with open("/root/privacy-solana/keys-devnet/wallet.json", "w") as f:
    json.dump(keypair, f)
print("wallet.json ditulis ✓")
