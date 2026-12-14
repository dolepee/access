// Stability check: re-quote every panel row at 1,000 USDC and record the difference.
import { readFileSync, writeFileSync } from "node:fs";
import { jupOrder, USDC } from "../pipeline/lib.mjs";
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const rows = panel.rows.filter((r) => r.size_usdc === 1000);
const out = [];
for (const r of rows) {
  const buy = await jupOrder(r.mint, 1000);
  if (!buy.ok) { out.push({ company: r.company, issuer: r.issuer, recorded: r.return_pct, now: null, state: "NO_BUY_QUOTE" }); continue; }
  const res = await fetch(`https://lite-api.jup.ag/swap/v2/order?swapMode=ExactIn&inputMint=${r.mint}&outputMint=${USDC}&amount=${buy.outAmount}`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) { out.push({ company: r.company, issuer: r.issuer, recorded: r.return_pct, now: null, state: "NO_EXIT_QUOTE" }); continue; }
  const pct = +((100 * (Number(j.outAmount) / 1e6)) / 1000).toFixed(2);
  out.push({ company: r.company, issuer: r.issuer, recorded: r.return_pct, now: pct, delta: +(pct - r.return_pct).toFixed(2), state: "TWO_WAY" });
  await new Promise((s) => setTimeout(s, 900));
}
const at = new Date().toISOString();
// A second run must not overwrite the study's baseline re-quote, which is the
// evidence behind the "3h later" column. Label it instead.
const label = (process.env.RUN_LABEL || "").trim().toLowerCase();
const outPath = label && label !== "saturday" ? `evidence/requote-${label}.json` : "evidence/requote.json";
writeFileSync(outPath, JSON.stringify({ at, size_usdc: 1000, label: label || "saturday", rows: out }, null, 1));
console.log("wrote " + outPath);
const two = out.filter((r) => r.state === "TWO_WAY");
console.log(`re-quoted ${out.length}; two-way ${two.length}; within 1pp ${two.filter((r) => Math.abs(r.delta) <= 1).length}; largest move ${Math.max(...two.map((r) => Math.abs(r.delta))).toFixed(2)}pp`);
