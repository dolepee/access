// Holder concentration for panel mints, via CoinGecko top_holders.
import { readFileSync, writeFileSync } from "node:fs";
const K = process.env.COINGECKO_API_KEY;
if (!K) throw new Error("COINGECKO_API_KEY not set");
const H = { "x-cg-pro-api-key": K };
const B = "https://pro-api.coingecko.com/api/v3";
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const mints = [...new Set(panel.rows.map((r) => r.mint))];
const out = {};
for (const mint of mints) {
  const res = await fetch(`${B}/onchain/networks/solana/tokens/${mint}/top_holders`, { headers: H });
  if (!res.ok) { out[mint] = { ok: false, status: res.status }; await new Promise(r=>setTimeout(r,700)); continue; }
  const j = await res.json();
  const holders = j?.data?.attributes?.holders ?? [];
  const shares = holders.map((h) => Number(h.percentage ?? h.share ?? 0)).filter((n) => !Number.isNaN(n));
  const top10 = shares.slice(0, 10).reduce((a, b) => a + b, 0);
  out[mint] = { ok: true, count: holders.length, top10_pct: +top10.toFixed(2), top_holder_pct: shares[0] != null ? +shares[0].toFixed(2) : null, fetched_at: new Date().toISOString() };
  await new Promise((r) => setTimeout(r, 900));
}
writeFileSync("evidence/holders.json", JSON.stringify(out, null, 1));
const ok = Object.values(out).filter((x) => x.ok).map(x=>x.top10_pct).sort((a,b)=>a-b);
const med=ok.length?((ok[Math.floor((ok.length-1)/2)]+ok[Math.floor(ok.length/2)])/2).toFixed(3):"-";
console.log(`holders read for ${ok.length}/${mints.length}; median top-10 ${med}%`);
