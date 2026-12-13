// Classify captured buys as pass-through or retained from finalized Solana transactions.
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

await import('../web-src/assets/trace.js');
const out = [];
for(const r of rows){
  if(r.side!=='buy'||r.from!==USDC||stockOf[r.pool]!==r.to)continue;
  const t=await tx(r.sig);
  const projection=accessTrace.project(t,r.sig);
  out.push({...r,...accessTrace.classify(r,projection)});
  await sleep(250);
}
const summary = {};
for (const row of out) {
  const k = `${row.ticker}|${row.window}`;
  const s = summary[k] ||= { ticker: row.ticker, window: row.window, buys: 0, usdc: 0, passUsdc: 0, counts: {}, unresolved: 0 };
  const usdc = Number(row.fromAmount || row.volumeUsd || 0);
  s.buys++;
  s.counts[row.state] = (s.counts[row.state] || 0) + 1;
  s.usdc += usdc;
  if (row.state.startsWith("UNRESOLVED")) { s.unresolved++; continue; }
  if (row.state === "PASS_THROUGH") s.passUsdc += usdc;
}
for (const s of Object.values(summary)) s.passShare = s.usdc ? +(100 * s.passUsdc / s.usdc).toFixed(2) : null;

mkdirSync("evidence/flow", { recursive: true });
writeFileSync("evidence/flow/classification.json", JSON.stringify({ generated_at: new Date().toISOString(), rows: [...JSON.parse(readFileSync("evidence/flow/classification.json","utf8")).rows.filter(r=>r.window==="FULL"), ...out], summary }, null, 1));
console.log(JSON.stringify(Object.values(summary), null, 1));
