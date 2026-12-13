// Monday flow capture. Polls the pre-registered pools, stores raw trades, dedupes by signature.
// Usage: node scripts/flow-capture.mjs capture|status
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const KEY = process.env.COINGECKO_API_KEY;
// Public GeckoTerminal works without a key at a lower rate. Monday must not depend on a key we may not have.
const H = KEY ? { "x-cg-pro-api-key": KEY } : {};
const PACE = KEY ? 0 : 2200;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!KEY) console.error("no key: using the public feed, paced at one request every 2.2s");
const GT = KEY ? "https://pro-api.coingecko.com/api/v3/onchain" : "https://api.geckoterminal.com/api/v2";
const prereg = JSON.parse(readFileSync("evidence/flow/prereg-pools.json", "utf8"));
const RAW = "evidence/flow/raw";
mkdirSync(RAW, { recursive: true });

// Windows are UTC on 14 Dec 2026; capture from 15 min before open to 10 min after close.
const WINDOWS = [
  { id: "A", start: Date.UTC(2026, 11, 14, 10, 30), end: Date.UTC(2026, 11, 14, 11, 30) },
  { id: "B", start: Date.UTC(2026, 11, 14, 14, 30), end: Date.UTC(2026, 11, 14, 15, 30) },
];
const now = Date.now();
const active = WINDOWS.find((w) => now >= w.start - 15 * 60000 && now <= w.end + 10 * 60000);
if (!active) { console.log(JSON.stringify({ skipped: true, now: new Date(now).toISOString() })); process.exit(0); }

const indexFile = join(RAW, "index.jsonl");
const seen = new Set();
if (existsSync(indexFile)) {
  for (const line of readFileSync(indexFile, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { seen.add(JSON.parse(line).sig); } catch {}
  }
}

let added = 0;
for (const [ticker, p] of Object.entries(prereg.pools)) {
  const pool = p.chosen?.address;
  if (!pool) continue;
  try {
    const res = await fetch(`${GT}/networks/solana/pools/${pool}/trades?trade_volume_in_usd_greater_than=0`, { headers: H });
    if (!res.ok) { console.error(ticker, "http", res.status); continue; }
    const j = await res.json();
    const trades = j?.data || [];
    const dir = join(RAW, ticker);
    mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    writeFileSync(join(dir, `${stamp}.json`), JSON.stringify({ window: active.id, pool, fetched_at: new Date().toISOString(), trades }, null, 0));
    for (const t of trades) {
      const a = t.attributes || {};
      const sig = a.tx_hash;
      if (!sig || seen.has(sig)) continue;
      seen.add(sig);
      const ts = Date.parse(a.block_timestamp);
      if (ts < active.start || ts >= active.end) continue;
      appendFileSync(indexFile, JSON.stringify({
        sig, pool, ticker, slot: a.block_number, ts: new Date(ts).toISOString(), side: a.kind,
        from: a.from_token_address, to: a.to_token_address,
        fromAmount: a.from_token_amount, toAmount: a.to_token_amount, volumeUsd: a.volume_in_usd,
        window: active.id, captured: new Date().toISOString(),
      }) + "\n");
      added++;
    }
  } catch (e) { console.error(ticker, String(e).slice(0, 120)); }
  await new Promise((r) => setTimeout(r, 1500));
}
console.log(JSON.stringify({ window: active.id, polled: Object.keys(prereg.pools).length, added, total: seen.size }));
