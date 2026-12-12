// Classify the census into data/assets.json.
// Usage: COINGECKO_API_KEY=... node pipeline/classify.mjs
//
// Effective acquisition premium is computed from CoinGecko's reference price
// against the quoted output, never from Jupiter's own impact field.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { cg, tokenSupply, issuerFamily, classify, TOKEN_2022 } from "./lib.mjs";

const rows = readFileSync("evidence/census.jsonl", "utf8").trim().split("\n").map(JSON.parse);
const methodology = JSON.parse(readFileSync("evidence/methodology.json", "utf8"));

// Reference prices in batches of 90 mints.
const priceOf = new Map();
for (let i = 0; i < rows.length; i += 90) {
  const batch = rows.slice(i, i + 90);
  const addrs = batch.map((r) => r.mint).join(",");
  const res = await cg(`/simple/token_price/solana?contract_addresses=${addrs}&vs_currencies=usd`);
  if (!res.__error) {
    for (const [mint, v] of Object.entries(res)) priceOf.set(mint, v?.usd ?? null);
  }
  await new Promise((r) => setTimeout(r, 1200));
}

// Decimals are needed to turn raw output amounts into unit prices.
const decimals = new Map();
for (const r of rows) {
  if (r.decimals != null) { decimals.set(r.mint, r.decimals); continue; }
  const res = await fetch(process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [r.mint] }),
  }).then((x) => x.json()).catch(() => null);
  decimals.set(r.mint, res?.result?.value?.decimals ?? null);
  await new Promise((s) => setTimeout(s, 40));
}

const assets = [];
for (const r of rows) {
  const dec = decimals.get(r.mint);
  const ref = priceOf.get(r.mint) ?? null;

  const premiumOf = (quote, usd) => {
    if (!quote?.ok || dec == null || !ref || !quote.outAmount) return null;
    const units = +quote.outAmount / 10 ** dec;
    if (!units) return null;
    const effective = usd / units;
    return +(((effective / ref) - 1) * 100).toFixed(3);
  };

  const prem100 = premiumOf(r.v2_100, 100);
  const prem1000 = premiumOf(r.v2_1000, 1000);

  assets.push({
    coingecko_id: r.coingecko_id,
    symbol: r.symbol,
    name: r.name,
    underlying: r.name.replace(/\s*(xStock|Ondo Tokenized.*|Tokenized.*)$/i, "").trim(),
    asset_type: null, // filled from CoinGecko categories where available
    issuer: issuerFamily(r.coingecko_id),
    mint: r.mint,
    decimals: dec,
    token_2022: r.program === TOKEN_2022,
    supply: r.supply,
    reference_price_usd: ref,
    pools: r.pools,
    deepest_reserve_usd: r.reserve_usd,
    quote_100: r.v2_100?.ok ? { route: r.v2_100.route, impact_pp: r.v2_100.impact, premium_pct: prem100 } : null,
    quote_1000: r.v2_1000?.ok ? { route: r.v2_1000.route, impact_pp: r.v2_1000.impact, premium_pct: prem1000 } : null,
    state_100: classify({ v2: r.v2_100, v1: null, supply: r.supply, premium: prem100 }),
    state_1000: classify({ v2: r.v2_1000, v1: r.v1_1000, supply: r.supply, premium: prem1000 }),
    errors: {
      v2_100: r.v2_100?.ok ? null : { status: r.v2_100?.status, body: r.v2_100?.body },
      v2_1000: r.v2_1000?.ok ? null : { status: r.v2_1000?.status, body: r.v2_1000?.body },
      v1_1000: r.v1_1000?.ok ? null : { status: r.v1_1000?.status, body: r.v1_1000?.body },
    },
    checked_at: r.checked_at,
    methodology: methodology.version,
  });
}

const count = (key) => assets.reduce((acc, a) => { acc[a[key]] = (acc[a[key]] || 0) + 1; return acc; }, {});

const summary = {
  methodology: methodology.version,
  generated_at: new Date().toISOString(),
  mints: assets.length,
  underlying_companies: new Set(assets.map((a) => a.underlying)).size,
  states_at_100: count("state_100"),
  states_at_1000: count("state_1000"),
  issuers: count("issuer"),
  zero_supply: assets.filter((a) => a.state_100 === "ZERO_SUPPLY").length,
  token_2022: assets.filter((a) => a.token_2022).length,
  unknown_reasons: assets
    .filter((a) => a.state_1000 === "UNKNOWN")
    .reduce((acc, a) => {
      const k = a.errors.v2_1000?.status ?? "no premium (missing reference or decimals)";
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {}),
};

mkdirSync("data", { recursive: true });
writeFileSync("data/assets.json", JSON.stringify(assets, null, 1));
writeFileSync("data/summary.json", JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
