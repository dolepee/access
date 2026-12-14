// Stability check: re-quote every panel row at 1,000 USDC and record the difference.
import { readFileSync, writeFileSync } from "node:fs";
import { jupOrder, USDC } from "../pipeline/lib.mjs";
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const rows = panel.rows.filter((r) => r.size_usdc === 1000);
const out = [];
for (const r of rows) {
  // A row the baseline could not quote has no number to compare against. Treating
  // that as zero would invent a 100pp move, so carry the reason and leave it out.
  const hasBase = Number.isFinite(r.return_pct);
  const base = hasBase ? r.return_pct : null;
  const baseline = hasBase ? undefined : r.state || "UNKNOWN";
  const buy = await jupOrder(r.mint, 1000);
  if (!buy.ok) { out.push({ company: r.company, issuer: r.issuer, recorded: base, baseline, now: null, delta: null, state: "NO_BUY_QUOTE", reason: buy.body || "UNKNOWN" }); continue; }
  const res = await fetch(`https://lite-api.jup.ag/swap/v2/order?swapMode=ExactIn&inputMint=${r.mint}&outputMint=${USDC}&amount=${buy.outAmount}`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) { out.push({ company: r.company, issuer: r.issuer, recorded: base, baseline, now: null, delta: null, state: "NO_EXIT_QUOTE", reason: j.error || (res.ok ? "UNKNOWN" : `HTTP ${res.status}`) }); continue; }
  const pct = +((100 * (Number(j.outAmount) / 1e6)) / 1000).toFixed(2);
  out.push({ company: r.company, issuer: r.issuer, recorded: base, baseline, now: pct, delta: hasBase ? +(pct - base).toFixed(2) : null, state: "TWO_WAY" });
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
const cmp = two.filter((r) => Number.isFinite(r.delta));
console.log(`re-quoted ${out.length}; two-way ${two.length}; with baseline ${cmp.length}; within 1pp ${cmp.filter((r) => Math.abs(r.delta) <= 1).length}; largest move ${cmp.length ? Math.max(...cmp.map((r) => Math.abs(r.delta))).toFixed(2) : "n/a"}pp`);
const failed = out.filter((r) => r.state !== "TWO_WAY");
if (failed.length) console.log(`unresolved ${failed.length}: ` + failed.map((r) => `${r.company} ${r.issuer} ${r.state} ${r.reason}`).join("; "));
