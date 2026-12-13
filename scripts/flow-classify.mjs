// Classify captured buys as direct or pass-through from finalized Solana transactions.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";

const RPCS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
let rpcIdx = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const prereg = JSON.parse(readFileSync("evidence/flow/prereg-pools.json", "utf8"));
const INDEX = "evidence/flow/raw/index.jsonl";
if (!existsSync(INDEX)) { console.log("no captures yet"); process.exit(0); }

const rows = readFileSync(INDEX, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const stockOf = Object.fromEntries(Object.entries(prereg.pools).map(([t, p]) => [p.chosen.address, p.mint]));

let rpcId = 0;
async function tx(sig) {
  for (let i = 0; i < 6; i++) {
    const url = RPCS[rpcIdx % RPCS.length];
    try {
      const res = await fetch(url, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" }] }),
      });
      if (res.status === 429 || res.status === 403) { rpcIdx++; await sleep(1500 * (i + 1)); continue; }
      const j = await res.json();
      if (j?.result) return j.result;
      if (j?.error) { await sleep(600); continue; }
      return null;
    } catch { rpcIdx++; await sleep(800); }
  }
  return null;
}

function deltas(t) {
  const pre = t.meta?.preTokenBalances || [], post = t.meta?.postTokenBalances || [];
  const map = new Map();
  const key = (b) => `${b.accountIndex}:${b.mint}`;
  for (const b of pre) map.set(key(b), { mint: b.mint, owner: b.owner, amount: Number(b.uiTokenAmount?.uiAmountString || 0) });
  for (const b of post) {
    const k = key(b);
    const before = map.get(k)?.amount || 0;
    map.set(k, { mint: b.mint, owner: b.owner, amount: before, delta: Number(b.uiTokenAmount?.uiAmountString || 0) - before });
  }
  return [...map.values()].filter((x) => x.delta !== undefined && x.delta !== 0);
}

const out = [];
for (const r of rows) {
  if (r.side !== "buy") continue;
  const stock = stockOf[r.pool];
  const t = await tx(r.sig);
  if (!t) { out.push({ ...r, state: "UNRESOLVED_NO_TX" }); continue; }
  const d = deltas(t);
  // A pass-through needs a second swap in the same transaction: an owner that receives the
  // stock and sends out a different mint (the stock is the input to that second swap).
  const byOwner = new Map();
  for (const x of d) {
    const o = x.owner || "unknown";
    const m = byOwner.get(o) || {};
    m[x.mint] = (m[x.mint] || 0) + x.delta;
    byOwner.set(o, m);
  }
  let traced = null;
  for (const [owner, m] of byOwner) {
    const stockIn = m[stock] || 0;
    if (stockIn <= 0) continue;
    for (const [mint, delta] of Object.entries(m)) {
      if (mint === stock || mint === USDC) continue;
      if (delta < 0) traced = { owner, received: +stockIn.toFixed(6), sentOther: +(-delta).toFixed(6), mint };
    }
  }
  const inflow = d.filter((x) => x.mint === stock && x.delta > 0);
  const stockNet = d.filter((x) => x.mint === stock).reduce((a, x) => a + x.delta, 0);
  const state = traced ? "PASS_THROUGH"
    : inflow.length && Math.abs(stockNet) < 1e-6 ? "DIRECT"
    : "UNRESOLVED_MOVES";
  const otherIn = d.filter((x) => x.delta > 0 && x.mint !== stock && x.mint !== USDC);
  out.push({ ...r, state, traced, stock, otherMints: [...new Set(otherIn.map((x) => x.mint))].slice(0, 3) });
  await new Promise((r2) => setTimeout(r2, 250));
}

const summary = {};
for (const row of out) {
  const k = `${row.ticker}|${row.window}`;
  const s = summary[k] ||= { ticker: row.ticker, window: row.window, buys: 0, usdc: 0, passUsdc: 0, counts: {}, unresolved: 0 };
  const usdc = Number(row.fromAmount || row.volumeUsd || 0);
  s.buys++;
  s.counts[row.state] = (s.counts[row.state] || 0) + 1;
  if (row.state.startsWith("UNRESOLVED")) { s.unresolved++; continue; }
  s.usdc += usdc;
  if (row.state === "PASS_THROUGH") s.passUsdc += usdc;
}
for (const s of Object.values(summary)) s.passShare = s.usdc ? +(100 * s.passUsdc / s.usdc).toFixed(2) : null;

mkdirSync("evidence/flow", { recursive: true });
writeFileSync("evidence/flow/classification.json", JSON.stringify({ generated_at: new Date().toISOString(), rows: out, summary }, null, 1));
console.log(JSON.stringify(Object.values(summary), null, 1));
