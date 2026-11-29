#!/usr/bin/env python3
import re, urllib.request
html = urllib.request.urlopen("http://127.0.0.1:3777/").read().decode()
app = urllib.request.urlopen("http://127.0.0.1:3777/app.js").read().decode()
needed = sorted(set(re.findall(r'\$\("([A-Za-z0-9]+)"\)', app)))
missing = [i for i in needed if f'id="{i}"' not in html]
print(f"ids dirujuk app.js: {len(needed)}")
print(f"HILANG dari index.html tersaji: {missing if missing else '✓ tidak ada — semua lengkap'}")
print(f"index tersaji punya: networkPill={'id=\"networkPill\"' in html}, psRecipient={'id=\"psRecipient\"' in html}, btnPrivateSend={'id=\"btnPrivateSend\"' in html}")
