// Price gap across contracts of the same company.
// Usage: COINGECKO_API_KEY=... node scripts/duplicate-gaps.mjs
// Reads evidence/census-saturday.json, writes evidence/duplicate-gaps.json.
// The key is read from the environment and never written to disk or output.
import { readFileSync, writeFileSync } from "node:fs";

const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) throw new Error("COINGECKO_API_KEY is not set");

const census = JSON.parse(readFileSync("evidence/census-saturday.json", "utf8"));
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
const companyOf = (name = "") => {
  const cleaned = name
    .replace(/\s*\(Ondo Tokenized[^)]*\)|\s*\(Ondo Tokenized\)/i, "")
    .replace(/\s*xStock$/i, "")
    .replace(/\s*\(Securitize Tokenized Stock\)/i, "")
    .replace(/\s*\((?:Tokenized|Ondo)[^)]*\)/i, "")
    .trim();
  return cleaned
    .replace(/[,\s]+(?:Inc\.?|Incorporated|Corp\.?|Corporation|Company|Co\.|Ltd\.?|Limited|PLC|plc|N\.V\.|NV|SE|AG|S\.A\.|SA|Holdings|Group|Technologies|Technology)$/i, "")
    .replace(/\s+Class\s+[A-Z]$/i, "")
    .trim();
};

// duplicate companies exactly as the site groups them
const byCompany = new Map();
for (const c of census) {
  const company = companyOf(c.name);
  const k = company.toLowerCase();
  if (!byCompany.has(k)) byCompany.set(k, { name: company, items: [] });
  byCompany.get(k).items.push({ mint: c.mint, symbol: c.symbol, issuer: issuerOf(c), id: c.coingecko_id });
}
const multi = [...byCompany.values()].filter((v) => new Set(v.items.map((i) => i.mint)).size > 1);
const ids = [...new Set(multi.flatMap((v) => v.items.map((i) => i.id)).filter(Boolean))];
console.log(`companies ${multi.length}, ids ${ids.length}`);

const prices = {};
for (let i = 0; i < ids.length; i += 50) {
  const batch = ids.slice(i, i + 50);
  const url = `https://pro-api.coingecko.com/api/v3/simple/price?ids=${batch.join(",")}&vs_currencies=usd&include_24hr_vol=true&include_last_updated_at=true`;
  const r = await fetch(url, { headers: { "x-cg-pro-api-key": KEY } });
  if (!r.ok) throw new Error(`coingecko ${r.status}`);
  Object.assign(prices, await r.json());
}
const rows = [];
for (const v of multi) {
  const priced = v.items
    .map((i) => ({ ...i, price: prices[i.id]?.usd ?? null, vol24: prices[i.id]?.usd_24h_vol ?? null }))
    .filter((i) => i.price != null);
  if (priced.length < 2) continue;
  const hi = priced.reduce((a, b) => (b.price > a.price ? b : a));
  const lo = priced.reduce((a, b) => (b.price < a.price ? b : a));
  rows.push({
    company: v.name,
    contracts: priced.map((i) => ({ issuer: i.issuer, symbol: i.symbol, mint: i.mint, id: i.id, price: i.price, vol24: i.vol24 })),
    high: { issuer: hi.issuer, symbol: hi.symbol, price: hi.price },
    low: { issuer: lo.issuer, symbol: lo.symbol, price: lo.price },
    gap_pct: ((hi.price - lo.price) / hi.price) * 100,
  });
}
rows.sort((a, b) => b.gap_pct - a.gap_pct);
const out = {
  source: "CoinGecko Pro simple/price",
  fetched_at: new Date().toISOString(),
  companies_listed: multi.length,
  companies_priced: rows.length,
  note: "Spot prices across contracts of one company. A gap is a price difference, not a tradable spread: each contract has its own book and exit.",
  rows,
};
writeFileSync("evidence/duplicate-gaps.json", JSON.stringify(out, null, 0));
console.log("priced", rows.length, "top", rows.slice(0, 5).map((r) => `${r.company} ${r.gap_pct.toFixed(2)}%`).join(", "));
