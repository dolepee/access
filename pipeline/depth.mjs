// Depth study: the same round trip at four sizes, to separate issuer from pool depth.
// Usage: RUN_LABEL=depth node pipeline/depth.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { jupOrder, USDC } from "./lib.mjs";

const LABEL = process.env.RUN_LABEL || "depth";
const SIZES = (process.env.SIZES || "10,100,1000,10000").split(",").map(Number);
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const companies = [...new Set(panel.rows.map((r) => r.company))];

const reverse = async (mint, outAmount) => {
  const url = `https://lite-api.jup.ag/swap/v2/order?swapMode=ExactIn&inputMint=${mint}&outputMint=${USDC}&amount=${outAmount}`;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(url);
    const txt = await res.text();
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 2500 * (i + 1))); continue; }
    try {
      const j = JSON.parse(txt);
      if (!res.ok || j.error) {
        const body = String(j.error || txt).slice(0, 120);
        const state = /market hours/i.test(body) ? "UNKNOWN_MARKET_HOURS"
          : /no market maker/i.test(body) ? "UNKNOWN_NO_MAKER" : "NO_EXIT_QUOTE";
        return { ok: false, state, body };
      }
      return { ok: true, out: Number(j.outAmount), route: (j.routePlan || []).map((x) => x.swapInfo?.label).join("+") };
    } catch { return { ok: false, body: "unparseable" }; }
  }
  return { ok: false, state: "UNKNOWN_RATE_LIMIT", body: "rate limited" };
};

const rows = [];
for (const company of companies) {
  for (const issuer of ["xstock", "ondo"]) {
    const r = panel.rows.find((x) => x.company === company && x.issuer === issuer);
    if (!r) continue;
    for (const size of SIZES) {
      const buy = await jupOrder(r.mint, size);
      let back = null, state = "NO_BUY_QUOTE";
      if (buy.ok) {
        const exit = await reverse(r.mint, buy.outAmount);
        if (exit.ok) { back = +(exit.out / 1e6).toFixed(2); state = "TWO_WAY"; }
        else state = exit.state || "NO_EXIT_QUOTE";
      }
      rows.push({ company, symbol: r.symbol, issuer, mint: r.mint, size_usdc: size, state,
        back_usdc: back, return_pct: back == null ? null : +((100 * back) / size).toFixed(3),
        buy_route: buy.ok ? buy.route : null, quoted_at: new Date().toISOString() });
      console.log(`${company.slice(0,14).padEnd(14)} ${issuer.padEnd(6)} ${String(size).padStart(6)} ${state.padEnd(14)} ${back ?? "-"}`);
      await new Promise((s) => setTimeout(s, 900));
    }
  }
}
writeFileSync(`evidence/depth-${LABEL}.json`, JSON.stringify({ run: LABEL, sizes: SIZES, quoted_at: new Date().toISOString(), rows }, null, 1));
console.log(`wrote ${rows.length} rows`);
