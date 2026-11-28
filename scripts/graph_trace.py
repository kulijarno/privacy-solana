#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
graph_trace.py -- chain-analyst SOL flow tracer for Solana (devnet).

Python 3 stdlib only (json, urllib.request, time, sys, argparse, re).
Simulates a chain analyst tracing SOL flows using ONLY public RPC data:

  1. For every address of interest (seeds, targets, and discovered
     intermediate addresses) it pulls recent signatures via
     getSignaturesForAddress, then each transaction via getTransaction
     (jsonParsed, maxSupportedTransactionVersion 0, commitment confirmed).
  2. Per-account SOL deltas are computed from meta.preBalances vs
     meta.postBalances, mapped onto the transaction account keys
     (jsonParsed accountKeys are objects with "pubkey"/"writable").
     delta > 0 -> receiver, delta < 0 -> payer. The fee payer's
     fee-sized negative delta is skipped (fees are treated as burn).
     Payers are paired with receivers largest-first, which is exact for
     the common one-payer / matched-amount cases.
  3. A BACKWARD breadth-first search walks incoming edges from each
     target ("who funded this address?") up to --depth hops, ignoring
     edges smaller than --min-amount SOL.
  4. Mixer semantics: if a hop reaches the pool program address
     J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv -- or any pooled account
     owned by that program (the SOL vault the program actually moves
     funds through; on Solana a program account itself can never spend
     lamports, so the pool always pays out of program-owned accounts) --
     it is reported as a MIXER TERMINUS and tracing through it STOPS
     (an analyst never enumerates depositors through a mixer; "reached
     mixer" is the terminal finding).
  5. Rate limiting: >= 1.0 s sleep between RPC calls; HTTP 429 is
     retried with exponential backoff (5 s, 15 s, 45 s). Null
     getTransaction results are skipped, never fatal.

Example (self-test against real devnet data):
  python3 graph_trace.py \
      --targets 84HBUr9SyvJfYbKiohLAEPpzzYR92gdJGF1iDgeabRDc,A6A7B2ZEYvfVFK4me7qgtCFvXAhzDiaDEBWpZ2sm1mEt,AYjvgV2FUTdbDx77WE1HNBjbbytf7RrevD2Gziau836A \
      --seeds 95oHESHBu6baQNXaDesR2ToxEJ5oWVMQ429QBQtxpn4C \
      --depth 3 --min-amount 0.05 --limit 25
"""

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from collections import deque

LAMPORTS_PER_SOL = 1_000_000_000
MIXER_PROGRAM = "J1yB5VQyQRugu48a2uxMFmammv5HTjnMiYBSjzysrdtv"
PUBKEY_RE = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
CALL_INTERVAL_S = 1.0
BACKOFFS_S = (5.0, 15.0, 45.0)
HTTP_TIMEOUT_S = 60.0

TERMINAL_NOTES = {
    "mixer": "MIXER TERMINUS (trace stopped)",
    "seed": "SEED HIT (watchlist)",
    "depth": "depth limit reached",
    None: "traced through",
}


def terminal_note(rec):
    if rec["terminal"] == "mixer":
        if rec.get("mixer_kind") == "program":
            return "MIXER TERMINUS (pool program; trace stopped)"
        return "MIXER TERMINUS (program-owned pool account; trace stopped)"
    return TERMINAL_NOTES[rec["terminal"]]


def log(msg):
    """Progress/diagnostics. Everything goes to stdout so redirected /
    captured output never interleaves two streams; the JSON summary is
    delimited by the '=== JSON SUMMARY ===' marker."""
    print(msg)
    sys.stdout.flush()


def to_sol(lamports):
    return lamports / LAMPORTS_PER_SOL


class Rpc(object):
    """Minimal JSON-RPC client: 1 s pacing between calls,
    HTTP 429 -> exponential backoff 5/15/45 s, then give up (skip)."""

    def __init__(self, url):
        self.url = url
        self._next_id = 0
        self.calls = 0

    def call(self, method, params):
        for attempt in range(len(BACKOFFS_S) + 1):
            time.sleep(CALL_INTERVAL_S)  # pace every request, incl. retries
            self._next_id += 1
            self.calls += 1
            body = json.dumps({
                "jsonrpc": "2.0",
                "id": self._next_id,
                "method": method,
                "params": params,
            }).encode("utf-8")
            req = urllib.request.Request(
                self.url, data=body, headers={"Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
            except urllib.error.HTTPError as exc:
                if exc.code == 429 and attempt < len(BACKOFFS_S):
                    wait = BACKOFFS_S[attempt]
                    log("[rpc] 429 on %s -> backoff %gs (try %d)" % (method, wait, attempt + 1))
                    time.sleep(wait)
                    continue
                log("[rpc] HTTP %s on %s -> skipping" % (exc.code, method))
                return None
            except Exception as exc:  # timeouts, DNS, decode errors ...
                log("[rpc] %s on %s -> skipping (%s)" % (type(exc).__name__, method, exc))
                return None
            if not isinstance(data, dict):
                log("[rpc] malformed response on %s -> skipping" % method)
                return None
            err = data.get("error")
            if err is not None:
                msg = err.get("message") if isinstance(err, dict) else err
                log("[rpc] %s rpc-error -> skipping (%s)" % (method, msg))
                return None
            return data.get("result")
        log("[rpc] %s exhausted backoffs -> skipping" % method)
        return None


def extract_edges(tx):
    """Return [(src, dst, lamports)] SOL-flow edges from one getTransaction
    result. Null/unusable results yield [] (this never raises)."""
    if not isinstance(tx, dict):
        return []
    meta = tx.get("meta") or {}
    pre = meta.get("preBalances") or []
    post = meta.get("postBalances") or []
    message = (tx.get("transaction") or {}).get("message") or {}
    raw_keys = message.get("accountKeys") or []
    keys = []
    for k in raw_keys:
        # jsonParsed accountKeys are objects: {"pubkey": ..., "writable": ...}
        keys.append(k.get("pubkey") if isinstance(k, dict) else k)
    fee = int(meta.get("fee") or 0)
    n = min(len(pre), len(post), len(keys))
    if n == 0:
        return []
    deltas = {}
    order = []
    for i in range(n):
        pk = keys[i]
        if not pk:
            continue
        d = int(post[i]) - int(pre[i])
        if pk in deltas:
            deltas[pk] += d
        else:
            deltas[pk] = d
            order.append(pk)
    fee_payer = keys[0]  # first account key is always the fee payer
    payers = []      # (pubkey, outgoing lamports, net of fee when fee payer)
    receivers = []   # (pubkey, incoming lamports)
    for pk in order:
        d = deltas[pk]
        if d < 0:
            if pk == fee_payer and (-d) == fee:
                continue  # fee payer's fee-sized negative delta: burn, not an edge
            out = -d - (fee if pk == fee_payer else 0)
            if out > 0:
                payers.append((pk, out))
        elif d > 0:
            receivers.append((pk, d))
    if not payers or not receivers:
        return []
    # Largest-first payer/receiver matching. Conservation holds
    # (sum of net payer outs == sum of receiver ins), so this pairs
    # amounts exactly whenever they line up: one payer -> N receivers,
    # N payers -> one receiver, and matched multi-payer splits all come
    # out exact. Wildly mismatched multi-payer txs degrade to a heuristic.
    payers.sort(key=lambda t: t[1], reverse=True)
    receivers.sort(key=lambda t: t[1], reverse=True)
    edges = []
    pi, ri = 0, 0
    p_rem = payers[0][1] if payers else 0
    r_rem = receivers[0][1] if receivers else 0
    while pi < len(payers) and ri < len(receivers):
        src = payers[pi][0]
        dst = receivers[ri][0]
        amt = min(p_rem, r_rem)
        if amt > 0 and src != dst:
            edges.append((src, dst, amt))
        if p_rem < r_rem:
            r_rem -= p_rem
            pi += 1
            p_rem = payers[pi][1] if pi < len(payers) else 0
        elif r_rem < p_rem:
            p_rem -= r_rem
            ri += 1
            r_rem = receivers[ri][1] if ri < len(receivers) else 0
        else:  # exact match: exhaust payer and receiver together
            pi += 1
            ri += 1
            p_rem = payers[pi][1] if pi < len(payers) else 0
            r_rem = receivers[ri][1] if ri < len(receivers) else 0
    return edges


class Tracer(object):
    def __init__(self, rpc, seeds, depth, min_lamports, limit):
        self.rpc = rpc
        self.seeds = set(seeds)
        self.depth = max(1, depth)
        self.min_lamports = min_lamports
        self.limit = max(1, min(1000, limit))
        self.sig_edges = {}   # signature -> edges list ([] => null/unusable result)
        self.history = {}     # address -> [signature, ...] (successful txs only)
        self.owners = {}      # address -> account owner pubkey (or None)

    def signatures(self, address):
        if address not in self.history:
            res = self.rpc.call("getSignaturesForAddress", [
                address, {"limit": self.limit, "commitment": "confirmed"}])
            sigs = []
            if isinstance(res, list):
                for item in res:
                    if isinstance(item, dict) and item.get("signature") and not item.get("err"):
                        sigs.append(item["signature"])
            self.history[address] = sigs
        return self.history[address]

    def edges(self, sig):
        if sig not in self.sig_edges:
            tx = self.rpc.call("getTransaction", [
                sig,
                {"encoding": "jsonParsed",
                 "maxSupportedTransactionVersion": 0,
                 "commitment": "confirmed"}])
            self.sig_edges[sig] = extract_edges(tx)
        return self.sig_edges[sig]

    def account_owner(self, address):
        if address not in self.owners:
            res = self.rpc.call("getAccountInfo", [
                address, {"encoding": "base64", "commitment": "confirmed"}])
            owner = None
            value = res.get("value") if isinstance(res, dict) else None
            if isinstance(value, dict):
                owner = value.get("owner")
            self.owners[address] = owner
        return self.owners[address]

    def classify_mixer(self, address):
        """None if unrelated to the mixer; 'program' if the address IS the
        mixer program; 'owned' if it is a pooled account owned by it (the
        SOL vault the program pays out of). One getAccountInfo per new
        address, cached."""
        if address == MIXER_PROGRAM:
            return "program"
        if address in self.seeds:
            return None  # watchlist wallets are never mixer termini
        if self.account_owner(address) == MIXER_PROGRAM:
            return "owned"
        return None

    def warm_seeds(self):
        """Graph building pass for seeds: fetch their history up front so
        seed edges are cached when the BFS runs into them."""
        for seed in sorted(self.seeds):
            log("[seed] %s: fetching history" % seed)
            sigs = self.signatures(seed)
            n_edges = 0
            for sig in sigs:
                n_edges += len(self.edges(sig))
            log("[seed] %s: %d successful tx(s), %d SOL-flow edge(s) cached"
                % (seed, len(sigs), n_edges))

    def trace(self, target):
        """Backward BFS from target through incoming edges.
        Returns {address: {address, hops, lamports, terminal}}."""
        sources = {}
        visited = set([target])
        queue = deque([(target, 0)])
        while queue:
            node, hop = queue.popleft()
            terminal = None
            mixer_kind = self.classify_mixer(node)
            if mixer_kind is not None:
                terminal = "mixer"
            elif node in self.seeds:
                terminal = "seed"
            elif hop >= self.depth:
                terminal = "depth"
            if terminal is not None:
                rec = sources.setdefault(node, {
                    "address": node, "hops": hop, "lamports": 0,
                    "terminal": None, "mixer_kind": None})
                if terminal in ("mixer", "seed") or rec["terminal"] is None:
                    rec["terminal"] = terminal
                rec["mixer_kind"] = mixer_kind or rec["mixer_kind"]
                rec["hops"] = min(rec["hops"], hop)
                continue  # mixer/seed/depth terminus: never expand further
            log("[trace] %s: expanding hop-%d node %s" % (target[:10], hop, node))
            for sig in self.signatures(node):
                for src, dst, lam in self.edges(sig):
                    if dst != node or src == node or src == target:
                        continue
                    if lam < self.min_lamports:
                        continue
                    rec = sources.setdefault(src, {
                        "address": src, "hops": hop + 1, "lamports": 0,
                        "terminal": None, "mixer_kind": None})
                    rec["lamports"] += lam
                    rec["hops"] = min(rec["hops"], hop + 1)
                    if src not in visited:
                        visited.add(src)
                        queue.append((src, hop + 1))
        return sources


def parse_pubkey_list(text, label):
    items = []
    for part in text.split(","):
        part = part.strip()
        if not part:
            continue
        if not PUBKEY_RE.match(part):
            log("[warn] skipping invalid %s pubkey: %r" % (label, part))
            continue
        if part not in items:
            items.append(part)
    return items


def print_report(target, sources, seeds):
    print("=" * 78)
    print("TARGET %s" % target)
    print("=" * 78)
    if not sources:
        print("  no incoming SOL flows >= min-amount in traced history")
    else:
        print("  %-46s %5s  %14s  %s" % ("SOURCE ADDRESS", "HOPS", "TRACED SOL", "NOTE"))
        recs = sorted(sources.values(),
                      key=lambda r: (r["hops"], -r["lamports"], r["address"]))
        for r in recs:
            print("  %-46s %5d  %14.9f  %s"
                  % (r["address"], r["hops"], to_sol(r["lamports"]),
                     terminal_note(r)))
    hits = sorted(seeds & set(sources.keys()))
    print("  seed overlap: %s" % (", ".join(hits) if hits else "none"))
    mixer_hit = any(r["terminal"] == "mixer" for r in sources.values())
    print("  mixer terminus reached: %s" % ("YES" if mixer_hit else "no"))
    src_json = []
    for r in sorted(sources.values(),
                    key=lambda r: (r["hops"], -r["lamports"], r["address"])):
        src_json.append({
            "address": r["address"],
            "hops": r["hops"],
            "total_sol": round(to_sol(r["lamports"]), 9),
            "terminal": r["terminal"],  # "mixer" | "seed" | "depth" | null
            "mixer_kind": r.get("mixer_kind"),  # "program" | "owned" | null
        })
    return {
        "target": target,
        "reached_mixer": mixer_hit,
        "seed_hits": hits,
        "sources": src_json,
    }


def main(argv=None):
    try:
        sys.stdout.reconfigure(line_buffering=True)  # keep stderr/stdout in step
    except Exception:
        pass
    ap = argparse.ArgumentParser(
        description="Backward SOL-flow tracer for Solana (public RPC, stdlib only).")
    ap.add_argument("--rpc", default="https://api.devnet.solana.com",
                    help="JSON-RPC endpoint (default: %(default)s)")
    ap.add_argument("--targets", required=True,
                    help="comma-separated target pubkeys to trace backwards from")
    ap.add_argument("--seeds", default="",
                    help="comma-separated seed/watchlist pubkeys "
                         "(trace terminates there; overlaps reported)")
    ap.add_argument("--depth", type=int, default=3,
                    help="max backward hops (default: 3)")
    ap.add_argument("--min-amount", type=float, default=0.05,
                    help="ignore edges below this many SOL (default: 0.05)")
    ap.add_argument("--limit", type=int, default=25,
                    help="signatures per address (default: 25)")
    args = ap.parse_args(argv)

    if args.depth < 1:
        ap.error("--depth must be >= 1")
    if args.min_amount < 0:
        ap.error("--min-amount must be >= 0")
    if not (1 <= args.limit <= 1000):
        ap.error("--limit must be between 1 and 1000")

    targets = parse_pubkey_list(args.targets, "target")
    seeds = parse_pubkey_list(args.seeds, "seed")
    if not targets:
        ap.error("no valid --targets given")

    min_lamports = int(round(args.min_amount * LAMPORTS_PER_SOL))
    rpc = Rpc(args.rpc)
    tracer = Tracer(rpc, seeds, args.depth, min_lamports, args.limit)

    log("graph_trace.py: rpc=%s depth=%d min=%.4f SOL limit=%d seeds=%d targets=%d"
        % (args.rpc, tracer.depth, args.min_amount, tracer.limit,
           len(tracer.seeds), len(targets)))

    if tracer.seeds:
        tracer.warm_seeds()

    target_results = []
    loud_findings = []
    for t in targets:
        sources = tracer.trace(t)
        target_results.append(print_report(t, sources, tracer.seeds))
        for h in sorted(tracer.seeds & set(sources.keys())):
            rec = sources[h]
            line = ("seed %s is a source for target %s (hop %d, %.9f SOL traced)"
                    % (h, t, rec["hops"], to_sol(rec["lamports"])))
            loud_findings.append(line)
            if rec["hops"] == 1:
                print("*** DIRECT SEED FUNDING EDGE *** %s" % line)

    if loud_findings:
        print()
        print("#" * 78)
        for line in loud_findings:
            print("** FINDING: " + line)
        print("#" * 78)

    summary = {
        "rpc": args.rpc,
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "mixer_program": MIXER_PROGRAM,
        "mixer_semantics": ("tracing stops at the mixer program address and any "
                            "account owned by it; depositors are not enumerated"),
        "params": {
            "depth": tracer.depth,
            "min_amount_sol": args.min_amount,
            "signatures_per_address": tracer.limit,
        },
        "rpc_calls_made": rpc.calls,
        "seeds": sorted(tracer.seeds),
        "targets": target_results,
    }
    print()
    print("=== JSON SUMMARY ===")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\n[interrupt] aborted by user", file=sys.stderr)
        sys.exit(130)
