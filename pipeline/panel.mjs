// Matched-panel two-way quotes. Quotes only; nothing is executed.
// New provider capture only: RUN_LABEL=unique-label node pipeline/panel.mjs

import { readFileSync } from "node:fs";
import { panelOutput } from "./panel-output.mjs";
import { jupOrder, cg, USDC } from "./lib.mjs";

const LABEL = process.env.RUN_LABEL;
const capture = panelOutput("evidence", LABEL);
try {

// --- universe: CoinGecko RWA families on Solana, grouped by underlying company ---
const list = await cg("/coins/list?include_platform=true");
if (!Array.isArray(list)) throw new Error("coin list unavailable");

const FAMILIES = /(ondo-tokenized|xstock|backed|dinari|tokenized-stock|securitize)/;
const norm = (n) => n
  .replace(/\s*\(Ondo Tokenized[^)]*\)|\s*\(Ondo Tokenized\)/i, "")
  .replace(/\s*xStock$/i, "")
  .trim();

const groups = new Map();
for (const c of list) {
  if (!FAMILIES.test(c.id) || !c.platforms?.solana) continue;
  const issuer = c.id.includes("ondo") ? "ondo" : c.id.includes("xstock") ? "xstock" : "other";
  const key = norm(c.name).toLowerCase();
  if (!groups.has(key)) groups.set(key, {});
  groups.get(key)[issuer] ??= { mint: c.platforms.solana, symbol: c.symbol, name: c.name };
}

const all = [...groups.entries()].filter(([, g]) => g.xstock && g.ondo);
// The panel is pinned: without an explicit PANEL_LIST the run must use the same
// companies as the baseline, or the comparison silently compares different assets.
let pinned = process.env.PANEL_LIST || "";
if (!pinned) {
  try {
    pinned = JSON.parse(readFileSync("evidence/panel-list.json", "utf8")).companies.join(",");
    console.log("panel pinned from evidence/panel-list.json");
  } catch {}
}
const wanted = pinned.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const chosen = wanted.length
  ? wanted.map((w) => all.find(([k]) => k === w || k.startsWith(w))).filter(Boolean)
  : all.sort((a, b) => a[0].localeCompare(b[0])).slice(0, Number(process.env.PANEL_SIZE || 12));
const matched = chosen.map(([, g]) => ({ company: norm(g.xstock.name), xstock: g.xstock, ondo: g.ondo }));

console.log("matched companies:", matched.length);

// --- classification of a provider response ---
function stateOf(res) {
  if (res.ok) return "QUOTED";
  const e = String(res.body || res.error || "").toLowerCase();
  if (e.includes("rate") || res.status === 429) return "UNKNOWN_RATE_LIMIT";
  if (e.includes("market hours")) return "UNKNOWN_MARKET_HOURS";
  if (e.includes("failed to get quotes")) return "UNKNOWN_NO_QUOTE_RETURNED";
  if (e.includes("no market maker")) return "UNKNOWN_NO_MAKER";
  if (e.includes("no route") || e.includes("could not find any route")) return "NO_ROUTE";
  return "UNKNOWN_OTHER";
}

const rows = [];
for (const p of matched) {
  for (const issuer of ["xstock", "ondo"]) {
    const c = p[issuer];
    for (const size of [100, 1000]) {
      const buy = await jupOrder(c.mint, size);
      let reverse = null, backUsdc = null, returnPct = null;

      // reverse uses the exact raw buy output as input
      if (buy.ok) {
        const url = `https://lite-api.jup.ag/swap/v2/order?swapMode=ExactIn&inputMint=${c.mint}&outputMint=${USDC}&amount=${buy.outAmount}`;
        const res = await fetch(url);
        const text = await res.text();
        try {
          const j = JSON.parse(text);
          reverse = res.ok && !j.error
            ? { ok: true, outAmount: j.outAmount, route: (j.routePlan || []).map((r) => r.swapInfo?.label).join("+") }
            : { ok: false, status: res.status, body: String(j.error || text).slice(0, 120) };
        } catch {
          reverse = { ok: false, status: res.status, body: "unparseable" };
        }
        if (reverse.ok) {
          backUsdc = +(+reverse.outAmount / 1e6).toFixed(2);
          returnPct = +((100 * backUsdc) / size).toFixed(3);
        }
      }

      // routing test: Ondo buys with JupiterZ excluded, then default repeated
      let restricted = null, defaultRetry = null;
      if (issuer === "ondo") {
        restricted = await jupOrder(c.mint, size, 3, { excludeRouters: "jupiterz" });
        defaultRetry = await jupOrder(c.mint, size);
      }

      const buyState = stateOf(buy);
      const revState = reverse ? (reverse.ok ? "QUOTED" : stateOf(reverse)) : null;
      let state;
      if (buyState !== "QUOTED") state = buyState;
      else if (revState !== "QUOTED") state = revState || "UNKNOWN_OTHER";
      else state = "TWO_WAY";

      rows.push({
        company: p.company,
        symbol: c.symbol,
        issuer,
        mint: c.mint,
        size_usdc: size,
        buy: buy.ok ? { out_raw: buy.outAmount, route: buy.route, impact_pp: buy.impact }
                    : { state: buyState, status: buy.status, body: buy.body },
        reverse: reverse
          ? (reverse.ok ? { out_raw: reverse.outAmount, route: reverse.route } : { state: revState, status: reverse.status, body: reverse.body })
          : null,
        back_usdc: backUsdc,
        return_pct: returnPct,
        state,
        routing_test: issuer === "ondo"
          ? {
              restricted: restricted.ok ? { quoted: true } : { state: stateOf(restricted), body: restricted.body },
              default_retry: defaultRetry.ok ? { quoted: true } : { state: stateOf(defaultRetry), body: defaultRetry.body },
            }
          : null,
        quoted_at: new Date().toISOString(),
      });

      const fmt = (v) => (v == null ? "-" : v.toFixed(2));
      console.log(
        `${p.company.slice(0, 16).padEnd(16)} ${issuer.padEnd(6)} ${String(size).padStart(4)} ` +
        `state ${state.padEnd(24)} back ${fmt(backUsdc).padStart(8)} USDC  ${returnPct == null ? "" : returnPct.toFixed(2) + "%"}` +
        (issuer === "ondo" ? `  z-excl ${restricted.ok ? "quoted" : stateOf(restricted)}` : "")
      );
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
}

capture.publish({
  run: LABEL,
  methodology: "0.2.0",
  quoted_at: new Date().toISOString(),
  ticket_sizes_usd: [100, 1000],
  note: "Jupiter V2 order, no taker. The exact raw buy output is passed to the reverse quote. Quotes only; nothing executed.",
  rows,
});

const counts = rows.reduce((a, r) => { a[r.state] = (a[r.state] || 0) + 1; return a; }, {});
console.log("states", counts);

} finally { capture.release(); }
