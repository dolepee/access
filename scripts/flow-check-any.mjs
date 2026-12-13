// Check any Solana pool: what share of buy volume is routed onward in the same transaction?
// Usage: node scripts/flow-check-any.mjs <poolAddress> [hours=8]
import { readFileSync, writeFileSync } from "node:fs";

const POOL = process.argv[2];
if (!POOL || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(POOL)) { console.error("usage: node scripts/flow-check-any.mjs <poolAddress> [hours]"); process.exit(1); }
const HOURS = Number(process.argv[3] || 8);
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const GT = "https://api.geckoterminal.com/api/v2";
const H = process.env.COINGECKO_API_KEY ? { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY } : {};
const RPC = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";

const res = await fetch(`${GT}/networks/solana/pools/${POOL}/trades?trade_volume_in_usd_greater_than=0`, { headers: H });
if (!res.ok) { console.error("trades http", res.status); process.exit(1); }
const j = await res.json();
const trades = (j?.data || []).map((t) => t.attributes || {});
const cutoff = Date.now() - HOURS * 3600_000;
const buys = trades.filter((t) => t.kind === "buy" && Date.parse(t.block_timestamp) >= cutoff);
const stock = buys[0]?.from_token_address === USDC ? buys[0]?.to_token_address : null;
// from/to as returned are pool-side; normalise by checking which side is USDC
const stockMint = buys.find((b) => b.to_token_address === USDC)?.from_token_address || stock;
if (!stockMint) { console.error("could not infer the stock mint from the feed"); process.exit(1); }

let id = 0;
const tx = async (sig) => {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" }] }) });
    if (r.status === 429) { await new Promise((s) => setTimeout(s, 1500)); continue; }
    const k = await r.json();
    return k.result || null;
  }
  return null;
};
const byOwner = (t) => {
  const pre = t.meta?.preTokenBalances || [], post = t.meta?.postTokenBalances || [];
  const m = new Map();
  for (const b of pre) m.set(`${b.accountIndex}:${b.mint}`, { mint: b.mint, owner: b.owner, amt: Number(b.uiTokenAmount?.uiAmountString || 0) });
  for (const b of post) { const k = `${b.accountIndex}:${b.mint}`; const e = m.get(k) || { mint: b.mint, owner: b.owner, amt: 0 }; e.delta = Number(b.uiTokenAmount?.uiAmountString || 0) - e.amt; m.set(k, e); }
  const owners = new Map();
  for (const x of m.values()) { if (x.delta === undefined || !x.delta) continue; const o = x.owner || "?"; const d = owners.get(o) || {}; d[x.mint] = (d[x.mint] || 0) + x.delta; owners.set(o, d); }
  return owners;
};

let buysUsdc = 0, passUsdc = 0, direct = 0, pass = 0, unresolved = 0;
const rows = [];
for (const b of buys) {
  const usdc = Number(b.from_token_amount || 0);
  const t = await tx(b.tx_hash);
  if (!t) { unresolved++; rows.push({ sig: b.tx_hash, usdc, state: "UNRESOLVED" }); continue; }
  const owners = byOwner(t);
  let traced = null;
  for (const [o, m] of owners) {
    const inStock = m[stockMint] || 0;
    if (inStock <= 0) continue;
    for (const [mint, d] of Object.entries(m)) if (mint !== stockMint && mint !== USDC && d < 0) traced = { o, inStock, mint };
  }
  buysUsdc += usdc;
  if (traced) { passUsdc += usdc; pass++; } else { direct++; }
  rows.push({ sig: b.tx_hash, usdc, state: traced ? "PASS_THROUGH" : "DIRECT", mint: traced?.mint || null });
  await new Promise((s) => setTimeout(s, 220));
}
const out = { pool: POOL, hours: HOURS, stockMint, buys: buys.length, usdc: +buysUsdc.toFixed(2), passUsdc: +passUsdc.toFixed(2), share: buysUsdc ? +(100 * passUsdc / buysUsdc).toFixed(2) : null, pass, direct, unresolved, rows };
writeFileSync(`evidence/flow/any-${POOL.slice(0, 8)}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify({ pool: POOL, buys: out.buys, usdc: out.usdc, share: out.share, pass, direct, unresolved }));
