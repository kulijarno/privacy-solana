#!/usr/bin/env bash
cd /root/buffer-build
/usr/bin/node node_modules/browserify/bin/cmd.js -r buffer -s Buffer -o buffer-bundle.js
wc -c buffer-bundle.js
/usr/bin/node -e "require('/root/buffer-build/buffer-bundle.js'); console.log('Buffer:', typeof Buffer, '| from:', typeof Buffer.from, '| alloc:', typeof Buffer.alloc)"
cp buffer-bundle.js "/mnt/d/privacy solana/web/public/vendor/buffer.min.js"
echo COPIED
