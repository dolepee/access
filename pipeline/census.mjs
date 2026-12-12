// Census: enumerate Solana tokenised assets and record raw quote evidence.
// Usage: COINGECKO_API_KEY=... node pipeline/census.mjs
// Writes evidence/census.jsonl (append-only, one line per mint).

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { cg, jupOrder, jupQuoteV1, tokenSupply, tokenProgram } from "./lib.mjs";

const OUT = "evidence/census.jsonl";
const FAMILIES = /(ondo-tokenized|xstock|backed|dinari|tokenized-stock|securitize)/;

const seen = new Set();
if (existsSync(OUT)) {
  for (const line of readFileSync(OUT, "utf8").trim().split("\n")) {
    try { seen.add(JSON.parse(line).mint); } catch {}
  }
}

const list = await cg("/coins/list?include_platform=true");
if (!Array.isArray(list)) throw new Error("coin list unavailable");

const universe = list.filter((c) => FAMILIES.test(c.id) && c.platforms?.solana);
console.log(`universe ${universe.length}, already recorded ${seen.size}`);

for (const coin of universe) {
  const mint = coin.platforms.solana;
  if (seen.has(mint)) continue;

  const pools = await cg(`/onchain/networks/solana/tokens/${mint}/pools?page=1`);
  const poolRows = Array.isArray(pools?.data) ? pools.data : [];
  const poolCount = poolRows.length;
  const reserve = poolCount
    ? Math.max(...poolRows.map((p) => +(p.attributes?.reserve_in_usd ?? 0)))
    : 0;

  const v2_100 = await jupOrder(mint, 100);
  const v2_1000 = await jupOrder(mint, 1000);
  const v1_1000 = await jupQuoteV1(mint, 1000);
  const supply = await tokenSupply(mint);
  const program = await tokenProgram(mint);

  appendFileSync(OUT, JSON.stringify({
    coingecko_id: coin.id,
    symbol: coin.symbol,
    name: coin.name,
    mint,
    pools: poolCount,
    reserve_usd: Math.round(reserve),
    v1_1000,
    v2_100,
    v2_1000,
    supply,
    program,
    checked_at: new Date().toISOString(),
  }) + "\n");

  await new Promise((r) => setTimeout(r, 200));
}

console.log("done");
