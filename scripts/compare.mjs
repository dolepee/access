// Compare two panel runs leg by leg.
// Usage: node scripts/compare.mjs evidence/panel-saturday.json evidence/panel-monday.json
// Writes evidence/comparison-<from>-to-<to>.json and prints a summary.

import { readFileSync, writeFileSync } from "node:fs";

const [aPath, bPath] = process.argv.slice(2);
if (!aPath || !bPath) {
  console.error("usage: node scripts/compare.mjs <before.json> <after.json>");
  process.exit(1);
}

const before = JSON.parse(readFileSync(aPath, "utf8"));
const after = JSON.parse(readFileSync(bPath, "utf8"));

const key = (r) => `${r.mint}:${r.size_usdc}`;
const mapOf = (p) => new Map(p.rows.map((r) => [key(r), r]));

const B = mapOf(before);
const A = mapOf(after);

// A change is only claimed when both runs produced a number.
// Anything else is unresolved and says why.
const classify = (b, a) => {
  const bq = b && b.state === "TWO_WAY" && b.return_pct != null;
  const aq = a && a.state === "TWO_WAY" && a.return_pct != null;
  if (!b && !a) return "absent";
  if (!b || !a) return "not-in-both-runs";
  if (!bq && !aq) return "unresolved-both";
  if (!bq) return `gained (${a.state})`;
  if (!aq) return `lost (${a.state})`;
  const d = +(a.return_pct - b.return_pct).toFixed(2);
  return Math.abs(d) < 0.05 ? "unchanged" : `changed ${d > 0 ? "+" : ""}${d} pp`;
};

const rows = [];
for (const [k, b] of B) {
  const a = A.get(k);
  const status = classify(b, a);
  rows.push({
    company: b.company, symbol: b.symbol, issuer: b.issuer, mint: b.mint, size_usdc: b.size_usdc,
    before: b.return_pct, after: a ? a.return_pct : null,
    before_state: b.state, after_state: a ? a.state : "absent",
    status,
  });
}
for (const [k, a] of A) {
  if (B.has(k)) continue;
  rows.push({
    company: a.company, symbol: a.symbol, issuer: a.issuer, mint: a.mint, size_usdc: a.size_usdc,
    before: null, after: a.return_pct, before_state: "absent", after_state: a.state,
    status: "not-in-both-runs",
  });
}

const summary = rows.reduce((acc, r) => {
  const bucket = r.status.startsWith("changed") ? "changed" : r.status;
  acc[bucket] = (acc[bucket] || 0) + 1;
  return acc;
}, {});

const out = {
  from: { label: before.run, at: before.quoted_at, methodology: before.methodology },
  to: { label: after.run, at: after.quoted_at, methodology: after.methodology },
  counts: summary,
  rows: rows.sort((x, y) => (x.company + x.issuer + x.size_usdc).localeCompare(y.company + y.issuer + y.size_usdc)),
};
const file = `evidence/comparison-${before.run}-to-${after.run}.json`;
writeFileSync(file, JSON.stringify(out, null, 1));
// the site reads evidence/comparison.json; keep the dated copy as history
writeFileSync("evidence/comparison.json", JSON.stringify(out, null, 1));

console.log(`compared ${rows.length} legs`);
for (const [k, v] of Object.entries(summary)) console.log(`  ${k.padEnd(22)} ${v}`);
console.log(`written ${file}`);
