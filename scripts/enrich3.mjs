import { readFileSync, writeFileSync } from "node:fs";
const K = process.env.COINGECKO_API_KEY, H = { "x-cg-pro-api-key": K };
const B = "https://pro-api.coingecko.com/api/v3";
const facts = JSON.parse(readFileSync("evidence/mint-facts.json", "utf8"));
for (const [mint, f] of Object.entries(facts)) {
  if (f.pools_exact == null) continue;
  const res = await fetch(`${B}/onchain/networks/solana/tokens/${mint}/pools?page=11`, { headers: H });
  const j = res.ok ? await res.json() : { data: [] };
  const more = (j.data || []).length > 0;
  facts[mint] = { ...f, pools_complete: !more };
  await new Promise((r) => setTimeout(r, 700));
}
writeFileSync("evidence/mint-facts.json", JSON.stringify(facts, null, 1));
const incomplete = Object.values(facts).filter((f) => f.pools_complete === false).length;
console.log(`complete counts: ${Object.values(facts).filter((f) => f.pools_complete).length}/${Object.keys(facts).length}; capped at 200: ${incomplete}`);
