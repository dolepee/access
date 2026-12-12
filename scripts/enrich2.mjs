// Extended facts for panel mints: exact pool count (paginated), CoinGecko reference price.
import { readFileSync, writeFileSync } from "node:fs";
const K = process.env.COINGECKO_API_KEY;
if (!K) throw new Error("COINGECKO_API_KEY not set");
const H = { "x-cg-pro-api-key": K };
const B = "https://pro-api.coingecko.com/api/v3";

const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const facts = JSON.parse(readFileSync("evidence/mint-facts.json", "utf8"));
const mints = [...new Set(panel.rows.map((r) => r.mint))];

for (const mint of mints) {
  // exact pool count across pages
  let page = 1, count = 0, deepest = 0;
  while (page <= 10) {
    const res = await fetch(`${B}/onchain/networks/solana/tokens/${mint}/pools?page=${page}`, { headers: H });
    if (!res.ok) break;
    const j = await res.json();
    const rows = j.data || [];
    count += rows.length;
    for (const p of rows) deepest = Math.max(deepest, +(p.attributes?.reserve_in_usd ?? 0));
    if (rows.length < 20) break;
    page++;
    await new Promise((r) => setTimeout(r, 600));
  }
  facts[mint] = { ...facts[mint], pools_exact: count, deepest_reserve_usd: Math.round(deepest), pools_pages: page };
  await new Promise((r) => setTimeout(r, 700));
}

// reference prices in one batched call
const priceRes = await fetch(`${B}/simple/token_price/solana?contract_addresses=${mints.join(",")}&vs_currencies=usd`, { headers: H });
const prices = priceRes.ok ? await priceRes.json() : {};
for (const mint of mints) {
  facts[mint] = { ...facts[mint], reference_price_usd: prices[mint]?.usd ?? null, priced_at: new Date().toISOString() };
}

writeFileSync("evidence/mint-facts.json", JSON.stringify(facts, null, 1));
console.log("prices found:", mints.filter((m) => facts[m].reference_price_usd != null).length, "of", mints.length);
console.log("pool counts:", mints.map((m) => facts[m].pools_exact).join(","));
