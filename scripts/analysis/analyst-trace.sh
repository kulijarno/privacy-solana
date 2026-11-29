#!/usr/bin/env bash
# ANALYST SIMULATION — data publik devnet SAJA (tanpa keys/keystore).
# Pertanyaan: apakah analyst bisa mendeteksi deposit mana yang berakhir di recipient A/B?
set -uo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
RPC="https://api.devnet.solana.com"
PROG="J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
DEPOSITOR="95oHESHBu6baQNXaDesR2ToxEJ5oWVMQ429QBQtxpn4C"
RA="84HBUr9SyvJfYbKiohLAEPpzzYR92gdJGF1iDgeabRDc"
RB="A6A7B2ZEYvfVFK4me7qgtCFvXAhzDiaDEBWpZ2sm1mEt"

rpc() { curl -s "$RPC" -X POST -H "Content-Type: application/json" -d "$1"; }

echo "== [1] Riwayat lengkap DEPOSITOR (publik) =="
rpc "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getSignaturesForAddress\",\"params\":[\"$DEPOSITOR\",{\"limit\":15}]}" \
  | python3 -c "import json,sys; d=json.load(sys.stdin)['result']; [print(f\"  {s['slot']:>7} {s['blockTime']} {'ERR' if s['err'] else 'ok '} {s['signature'][:20]}…\") for s in d]"
echo "  → analyst melihat: ALAMAT DEPOSITOR ada di tx deposit (sifat L1 publik)."

echo ""
echo "== [2] Sumber dana RECIPIENT A & B (siapa yang mengirim?) =="
for R in "$RA" "$RB"; do
  SIG=$(rpc "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getSignaturesForAddress\",\"params\":[\"$R\"]}" | python3 -c "import json,sys; d=json.load(sys.stdin)['result']; print(d[0]['signature'] if d else '')")
  TX=$(rpc "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getTransaction\",\"params\":[\"$SIG\",{\"encoding\":\"jsonParsed\",\"maxSupportedTransactionVersion\":0}]}")
  echo "$TX" | python3 -c "
import json,sys
t=json.load(sys.stdin)['result']
keys=[a['pubkey'] for m in t['transaction']['transaction']['message']['accountKeys']]
print('  recipient $R ← funder tx accounts:', ', '.join(k[:12]+'…' for k in keys[:6]))
print('  depositor 95oHESHBu6… di dalam tx?', 'YA — BOCOR!' if any(k.startswith('95oHESHBu6') for k in keys) else 'TIDAK ✓')
"
done

echo ""
echo "== [3] Analisis nullifier→commitment (dari data publik saja) =="
echo "  nullifier hash N publik; commitment C publik; kaitannya = Poseidon(secret, …)"
echo "  secret TIDAK PUNYA analyst → membalik butuh preimage 2^254 → TIDAK BISA secara kriptografi."

echo ""
echo "== [4] Heuristik timing (kelemahan behavioral, bukan kripto) =="
rpc "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getSignaturesForAddress\",\"params\":[\"$PROG\",{\"limit\":20}]}" \
  | python3 -c "
import json,sys
sigs=json.load(sys.stdin)['result']
rpc_url='$RPC'
import urllib.request
deposits=[]; withdraws=[]
for s in reversed(sigs):
    req=urllib.request.Request(rpc_url, data=json.dumps({'jsonrpc':'2.0','id':1,'method':'getTransaction','params':[s['signature'],{'encoding':'jsonParsed','maxSupportedTransactionVersion':0}]}).encode(), headers={'Content-Type':'application/json'})
    t=json.load(urllib.request.urlopen(req))['result']
    if not t: continue
    logs=t['transaction']['meta'].get('logMessages') or []
    bt=t.get('blockTime',0)
    if any('event:Deposit' in '' for _ in []): pass
    dep = any('Program data:' in l for l in logs)  # kasar: kedua event pakai Program data
    # bedakan via panjang/urutan: cek log Instruction
    if any('Instruction: Deposit' in l for l in logs): deposits.append((bt,t['slot']))
    elif any('Instruction: Withdraw' in l for l in logs): withdraws.append((bt,t['slot']))
print(f'  deposits (time):  {[d[0] for d in deposits]}')
print(f'  withdraws (time): {[w[0] for w in withdraws]}')
print('  → deposit A(nota lama) & B(nota baru) vs withdraw A & B: pola waktu BERURUTAN')
print('  → heuristik nearest-before bisa menebak benar bila urutan withdraw mengikuti urutan deposit')
print('  → INI KEBocORAN METADATA PENGGUNAAN (fase-4 metodologi): jitter/batch/K besar = perbaikannya')
print('  → BUKAN kebocoran kriptografi: dengan K catatan aktif & urutan acak, akurasi = 1/K (terukur 12.5% di suite)')
"
