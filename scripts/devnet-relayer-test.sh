#!/usr/bin/env bash
# DEMO: self-relay (bocor) vs relayer terpisah (tidak bocor) — di devnet sungguhan.
set -uo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.nargo/bin:$PATH"
export GNARK_VERIFIER_BIN="$HOME/sunspot-repo/gnark-solana/crates/verifier-bin"
export SPC_PROGRAM_ID="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
export SPC_CIRCUIT_DIR="$HOME/privacy-solana/circuits/withdraw"
cd ~/privacy-solana
KEYW="$HOME/privacy-solana/keys-devnet/wallet.json"          # depositor
KEYS="$HOME/privacy-solana/keys-devnet"
RPC="https://api.devnet.solana.com"
SPC="$HOME/privacy-solana/client/target/release/spc"
DEPOSITOR=$(solana-keygen pubkey "$KEYW")

echo "=== [A] siapkan RELAYER terpisah (pihak ketiga) + deposit note baru ==="
if [ ! -f "$KEYS/relayer.json" ]; then
  solana-keygen new -o "$KEYS/relayer.json" --no-bip39-passphrase >/dev/null
fi
RELAYER=$(solana-keygen pubkey "$KEYS/relayer.json")
# pendanaan relayer 1,2 SOL (CATATAN JUJUR: hop ini publik — produksi: relayer network bersama)
solana transfer --from "$KEYW" "$RELAYER" 1.2 --allow-unfunded-recipient >/dev/null || \
  { echo "fund relayer FAIL"; exit 1; }
echo "relayer: $RELAYER (dibiayai 1.2 SOL)"
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" new-note >/dev/null
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" deposit --note 3 || { echo "DEPOSIT FAIL"; exit 1; }
sleep 15
$SPC --wallet "$KEYW" --keystore "$KEYS/notes.json" --rpc "$RPC" sync

echo "=== [B] withdraw VIA RELAYER (fee payer = relayer, BUKAN depositor) ==="
solana-keygen new --force -o "$KEYS/recipientC.json" --no-bip39-passphrase >/dev/null
RC=$(solana-keygen pubkey "$KEYS/recipientC.json")
$SPC --wallet "$KEYS/relayer.json" --keystore "$KEYS/notes.json" --rpc "$RPC" withdraw --note 3 --recipient "$RC" || { echo "WC FAIL"; exit 1; }
sleep 15
echo "saldo recipientC: $(solana balance "$RC")"

echo "=== [C] ANALYST CHECK: apakah tx withdraw memuat address depositor? ==="
python3 << 'EOF'
import json, urllib.request
RPC = "https://api.devnet.solana.com"
DEP = "95oHESHBu6baQNXaDesR2ToxEJ5oWVMQ429QBQtxpn4C"
def rpc(m, p):
    req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req))["result"]

def tx_accounts(sig):
    t = rpc("getTransaction", [sig, {"encoding":"jsonParsed","maxSupportedTransactionVersion":0,"commitment":"confirmed"}])
    if not t: return None
    return [a["pubkey"] for a in t["transaction"]["transaction"]["message"]["accountKeys"]]

# tx withdraw TERAKHIR milik relayer (fee payer relayer) vs self-relay lama
prog_sigs = rpc("getSignaturesForAddress", ["J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv", {"limit":12,"commitment":"confirmed"}])
withdraw_txs = []
for s in reversed(prog_sigs):
    t = rpc("getTransaction", [s["signature"], {"encoding":"jsonParsed","maxSupportedTransactionVersion":0,"commitment":"confirmed"}])
    if not t: continue
    logs = t["transaction"]["meta"].get("logMessages") or []
    if any("Instruction: Withdraw" in l for l in logs):
        keys = [a["pubkey"] for a in t["transaction"]["transaction"]["message"]["accountKeys"]]
        fee_payer = keys[0]
        withdraw_txs.append((s["slot"], fee_payer, keys, DEP in keys))
print(f"{'slot':>10} {'fee-payer/relayer':<12} {'depositor ikut?'}")
leak = 0; total = 0
for slot, fp, keys, has_dep in withdraw_txs:
    total += 1
    leak += 1 if has_dep else 0
    print(f"{slot:>10} {fp[:10]+'…':<12} {'YA — BOCOR (self-relay)' if has_dep else 'TIDAK ✓ (relayer terpisah)'}")
print(f"\nVERDICT: {leak}/{total} tx withdraw memuat address depositor")
print("→ self-relay = terdeteksi; relayer terpisah = tidak (bukti di atas)")
EOF
