// Census: enumerate Solana tokenised assets and record raw quote evidence.
// Usage: COINGECKO_API_KEY=... node pipeline/census.mjs
// Writes evidence/census.jsonl (append-only, one line per mint).

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { cg, jupOrder, jupQuoteV1, tokenSupply, tokenProgram } from "./lib.mjs";

const LABEL = process.env.RUN_LABEL || "saturday";
const OUT = `evidence/census-raw-${LABEL}.jsonl`;
const ARRAY_OUT = `evidence/census-${LABEL}.json`;
const LIMIT = Number(process.env.LIMIT || 0);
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

let processed = 0;
for (const coin of universe) {
  const mint = coin.platforms.solana;
  if (seen.has(mint)) continue;
  if (LIMIT && processed >= LIMIT) break;
  processed++;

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

// Emit the site-ready array as well, so the pipeline is one command from universe to data.
const raw = existsSync(OUT) ? readFileSync(OUT, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
writeFileSync(ARRAY_OUT, JSON.stringify(raw.map((r) => ({
  mint: r.mint,
  coingecko_id: r.coingecko_id,
  symbol: r.symbol,
  name: r.name,
  pools: r.pools,
  reserve_usd: r.reserve_usd,
  supply: r.supply,
  v2_100: { ok: Boolean(r.v2_100?.ok), route: r.v2_100?.route ?? null },
  v2_1000: { ok: Boolean(r.v2_1000?.ok), route: r.v2_1000?.route ?? null },
  checked_at: r.checked_at,
})), null, 1));

console.log(`done — ${raw.length} mints written to ${ARRAY_OUT}`);
