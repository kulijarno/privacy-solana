# Tor onion access (devnet demo)

The web server is also reachable as a Tor onion service (tor expert bundle 16.0.3 from dist.torproject.org, signature NOT verified; torrc: HiddenServicePort 80 -> 127.0.0.1:3777). Not a replacement for the clearnet tunnel; the onion address lives only while this sandbox runs.

Tested: a browser (Chrome via SOCKS to local tor, onion origin treated as secure) loaded the app, sent to a receive code, and the recipient browser proved and relayed the withdraw, all over Tor. The page (~40 MB) took several minutes to load; the full run took about 20 min.

Still visible: the onion host (this sandbox) and the Solana RPC. Devnet RPC calls from the browser (wallet, deposits) go to api.devnet.solana.com directly unless the whole browser uses Tor, as it did here. Not an OHTTP relay. Use Tor Browser; plain Chrome over Tor is fingerprintable.
