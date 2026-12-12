// Build the site dataset from committed evidence only.
// Inputs: evidence/census-saturday.json (per-mint facts), evidence/panel-saturday.json (two-way quotes).
// Output: web/app-data.json
// CoinGecko bulk feeds are not redistributed here; only per-mint facts needed to explain a result.

import { readFileSync, writeFileSync } from "node:fs";

const census = JSON.parse(readFileSync("evidence/census-saturday.json", "utf8"));
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));

const issuerOf = (c) => {
  const id = String(c.coingecko_id || "").toLowerCase();
  const n = String(c.name || "").toLowerCase();
  if (id.includes("ondo") || n.includes("ondo tokenized")) return "ondo";
  if (id.includes("xstock") || n.endsWith("xstock")) return "xstock";
  if (id.includes("securitize") || n.includes("securitize")) return "securitize";
  if (id.includes("dinari")) return "dinari";
  if (id.includes("backed")) return "backed";
  return "other";
};

const companyOf = (name = "") =>
  name.replace(/\s*\(Ondo Tokenized[^)]*\)|\s*\(Ondo Tokenized\)/i, "")
      .replace(/\s*xStock$/i, "")
      .replace(/\s*\(Securitize Tokenized Stock\)/i, "")
      .trim();

const panelOf = new Map();
for (const r of panel.rows) panelOf.set(`${r.mint}:${r.size_usdc}`, r);

const slot = (c, size) => {
  const key = `${c.mint}:${size}`;
  const p = panelOf.get(key);
  if (p) {
    return {
      state: p.state,
      back_usdc: p.back_usdc,
      return_pct: p.return_pct,
      route: p.buy?.route ?? null,
      routing_test: p.routing_test ?? null,
      quoted_at: p.quoted_at ?? null,
    };
  }
  const q = size === 100 ? c.v2_100 : c.v2_1000;
  return { state: "NOT_IN_PANEL", reachable: !!(q && q.ok), back_usdc: null, return_pct: null, route: q?.route ?? null };
};

const assets = census.map((c) => ({
  mint: c.mint,
  symbol: c.symbol,
  name: c.name,
  company: companyOf(c.name || c.symbol || ""),
  issuer: issuerOf(c),
  pools: c.pools ?? null,
  reserve_usd: c.reserve_usd ?? null,
  supply: c.supply ?? null,
  at100: slot(c, 100),
  at1000: slot(c, 1000),
}));

writeFileSync("web/app-data.json", JSON.stringify({
  run: panel.run,
  quoted_at: panel.quoted_at,
  methodology: panel.methodology,
  disclaimer: "Quotes only. Nothing executed. Two sequential quotes cannot measure how a real first leg would move the market.",
  assets,
  companies: [...new Set(assets.map((a) => a.company))].sort(),
}));

console.log(`assets ${assets.length}, companies ${new Set(assets.map((a) => a.company)).size}`);
