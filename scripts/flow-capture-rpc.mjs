// Complete capture from Solana RPC: pool signatures -> transactions -> buys.
// The GeckoTerminal trades feed returns only the latest 300 trades per pool, so busy
// minutes are lost between polls. getSignaturesForAddress over the pool account has
// no such cap: every transaction touching the pool in the window is listed.
// Usage: node scripts/flow-capture-rpc.mjs A|B
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const WINDOWS = {
  A: { start: Date.UTC(2026, 11, 14, 10, 30), end: Date.UTC(2026, 11, 14, 11, 30) },
  B: { start: Date.UTC(2026, 11, 14, 14, 30), end: Date.UTC(2026, 11, 14, 15, 30) },
};
const id = process.argv[2];
const w = WINDOWS[id];
if (!w) { console.error("usage: flow-capture-rpc.mjs A|B"); process.exit(1); }
const start = w.start / 1000, end = w.end / 1000;

const RPC = process.env.SOLANA_RPC || "https://solana-rpc.publicnode.com";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const prereg = JSON.parse(readFileSync("evidence/flow/prereg-pools.json", "utf8"));
const OUT = "evidence/flow/raw-rpc";
mkdirSync(OUT, { recursive: true });
const indexFile = join(OUT, "index.jsonl");
const seenFile = join(OUT, "seen.txt");
const seen = new Set(existsSync(seenFile) ? readFileSync(seenFile, "utf8").split("\n").filter(Boolean) : []);

let rid = 0;
async function rpc(method, params) {
  for (let i = 0; i < 6; i++) {
    try {
      const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++rid, method, params }) });
      if (res.status === 429 || res.status === 403) { await new Promise((s) => setTimeout(s, 1200 * (i + 1))); continue; }
      const j = await res.json();
      if (j.error) { await new Promise((s) => setTimeout(s, 600)); continue; }
      return j.result;
    } catch { await new Promise((s) => setTimeout(s, 800)); }
  }
  return null;
}

await import("../web-src/assets/trace.js");

const rows = [];
for (const [ticker, p] of Object.entries(prereg.pools)) {
  const pool = p.chosen?.address, stock = p.mint;
  if (!pool) continue;
  // 1. every signature on the pool in the window
  const sigs = [];
  let before = null;
  for (let page = 0; page < 20; page++) {
    const r = await rpc("getSignaturesForAddress", [pool, before ? { limit: 1000, before } : { limit: 1000 }]);
    if (!r || !r.length) break;
    let stop = false;
    for (const s of r) {
      const bt = s.blockTime;
      if (bt == null) continue;
      if (bt >= end) continue;
      if (bt < start) { stop = true; break; }
      if (s.err === null) sigs.push(s.signature);
    }
    before = r[r.length - 1].signature;
    if (stop) break;
  }
  console.log(ticker, "signatures in window:", sigs.length);
  // 2. read each transaction and keep the buys
  let reads = 0, buys = 0;
  for (const sig of sigs) {
    if (seen.has(sig)) continue;
    const t = await rpc("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" }]);
    seen.add(sig);
    if (!t) continue;
    reads++;
    const proj = accessTrace.project(t, sig);
    if (!proj) continue;
    const moves = proj.moves;
    const stockOut = moves.filter((m) => m.mint === stock && m.sourceOwner === pool);
    const usdcIn = moves.filter((m) => m.mint === USDC && m.targetOwner === pool);
    if (!stockOut.length || !usdcIn.length) continue; // not a buy of this stock
    // one row per frame that carries both legs: a frame is one swap
    const byFrame = new Map();
    for (const m of stockOut) byFrame.set(m.frame, { stock: (byFrame.get(m.frame)?.stock || 0n) + BigInt(m.amount), dec: m.decimals });
    for (const m of usdcIn) {
      if (!byFrame.has(m.frame)) continue;
      const f = byFrame.get(m.frame);
      const usdc = usdcIn.filter((x) => x.frame === m.frame).reduce((a, x) => a + BigInt(x.amount), 0n);
      const toAmount = Number(f.stock) / 10 ** f.dec;
      const fromAmount = Number(usdc) / 1e6;
      rows.push({
        sig, pool, ticker, slot: t.slot, ts: new Date(t.blockTime * 1000).toISOString(), side: "buy",
        from: USDC, to: stock, fromAmount: String(fromAmount), toAmount: String(toAmount),
        volumeUsd: String(fromAmount), window: id, captured: new Date().toISOString(), source: "rpc",
      });
      buys++;
    }
  }
  console.log(ticker, "transactions read:", reads, "buy rows:", buys);
  await new Promise((s) => setTimeout(s, 400));
}
for (const r of rows) appendFileSync(indexFile, JSON.stringify(r) + "\n");
appendFileSync(seenFile, seen.size ? [...seen].join("\n") + "\n" : "");
console.log("rows written", rows.length);
