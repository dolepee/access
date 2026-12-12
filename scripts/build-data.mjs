// Build the site dataset from local evidence. CoinGecko bulk feeds are not redistributed:
// only per-mint facts needed to explain a result are kept (no raw price history).
import { readFileSync, writeFileSync } from "node:fs";

const census = readFileSync("/workspace/trueflow/census.jsonl", "utf8").trim().split("\n").map(JSON.parse);
const pools  = readFileSync("/workspace/trueflow/out300.jsonl", "utf8").trim().split("\n").map(JSON.parse);
const rwa    = JSON.parse(readFileSync("/workspace/trueflow/rwa.json", "utf8"));
const panel  = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));

const issuerOf = (c) => {
  const id = (c.id || "").toLowerCase(), n = (c.name || "").toLowerCase();
  if (id.includes("ondo") || n.includes("ondo tokenized")) return "ondo";
  if (id.includes("xstock") || n.endsWith("xstock")) return "xstock";
  if (id.includes("securitize") || n.includes("securitize")) return "securitize";
  if (id.includes("dinari")) return "dinari";
  if (id.includes("backed")) return "backed";
  return "other";
};
const meta = new Map();
for (const fam of Object.keys(rwa)) for (const c of rwa[fam]) meta.set(c.mint, { ...c, issuer: issuerOf(c) });
const poolOf = new Map(pools.map((p) => [p.mint, p]));

const norm = (n) => n.replace(/\s*\(Ondo Tokenized[^)]*\)|\s*\(Ondo Tokenized\)/i, "").replace(/\s*xStock$/i, "").trim();
const panelOf = new Map();
for (const r of panel.rows) {
  const k = `${r.mint}:${r.size_usdc}`;
  panelOf.set(k, r);
}

const assets = census.map((c) => {
  const m = meta.get(c.mint) || {};
  const p = poolOf.get(c.mint) || {};
  const company = norm(m.name || c.sym || "");
  const at = (size) => {
    const r = panelOf.get(`${c.mint}:${size}`);
    if (r) return { state: r.state, back_usdc: r.back_usdc, return_pct: r.return_pct, route: r.buy?.route ?? null };
    const q = size === 100 ? c.a : c.b;
    // Buy-only census rows: no reverse leg was run, so there is no return to report.
    return { state: "NOT_IN_PANEL", reachable: !!q?.ok, back_usdc: null, return_pct: null, route: q?.route ?? null };
  };
  return {
    mint: c.mint,
    symbol: m.sym || c.sym,
    name: m.name || c.sym,
    company,
    issuer: m.issuer || "other",
    pools: p.pools ?? null,
    reserve_usd: p.reserve ?? null,
    supply: c.supply ?? null,
    at100: at(100),
    at1000: at(1000),
  };
});

const companies = [...new Set(assets.map((a) => a.company))].sort();
writeFileSync("web/app-data.json", JSON.stringify({
  run: "saturday",
  quoted_at: panel.quoted_at,
  methodology: panel.methodology,
  disclaimer: "Quotes only. Nothing executed. Two sequential quotes cannot measure how a real first leg would move the market.",
  assets,
  companies,
}, null, 0));
console.log("assets", assets.length, "companies", companies.length, "size", (JSON.stringify(assets).length / 1024).toFixed(0) + "KB");
