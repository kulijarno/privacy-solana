#!/usr/bin/env python3
import re, urllib.request
app = urllib.request.urlopen("http://127.0.0.1:3777/app.js").read().decode()
defs = set(re.findall(r'function\s+([A-Za-z_$][\w$]*)\s*\(', app))
consts = set(re.findall(r'(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=', app))
avail = defs | consts
needed = ["walletLabel", "browserKeypair", "signSendBrowser", "loadBrowserKeypair",
          "bufHex", "hexToBytes", "activePk", "saveWalletState", "loadWalletState",
          "api", "refreshStatus", "refreshNotes", "refreshWallet", "autoReconnect",
          "expand_tilde"]
print("defined:", sorted(avail & set(needed)))
print("MISSING:", sorted(set(needed) - avail))
