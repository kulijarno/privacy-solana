#!/usr/bin/env bash
python3 << 'EOF'
root = int('2486360564745100405825235204643331465839387055066066919615198653011619663866')
nh = int('1786778664548493414086186219115199836173128836748755001930553102880801312815')
print('root BE:', root.to_bytes(32, 'big').hex())
print('root LE:', root.to_bytes(32, 'little').hex())
print('nh   BE:', nh.to_bytes(32, 'big').hex())
print('nh   LE:', nh.to_bytes(32, 'little').hex())
print()
pw = open('/root/privacy-solana/circuits/withdraw/target/withdraw.pw', 'rb').read()
print('pw hex:', pw.hex())
print('entries:')
for i in range(4):
    print(f'  entry{i}:', pw[12 + 32 * i : 12 + 32 * (i + 1)].hex())
EOF
