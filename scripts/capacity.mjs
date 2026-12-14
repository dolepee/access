// Capacity: the largest tested ticket at which the round trip still returns a threshold.
import { readFileSync, writeFileSync } from "node:fs";
const depth = JSON.parse(readFileSync("evidence/depth-depth.json", "utf8"));
// merge the large-ticket runs, which tested selected companies at 30,000 and 100,000
const large = ["evidence/capacity-large.json", "evidence/capacity-large-2.json"]
  .filter((f) => { try { readFileSync(f); return true; } catch { return false; } })
  .map((f) => JSON.parse(readFileSync(f, "utf8")));
for (const l of large) {
  for (const r of l.rows) {
    if (!r.c) continue; // only well-formed rows
    depth.rows.push({ company: r.c, symbol: "", issuer: r.i, mint: "", size_usdc: r.size, return_pct: r.pct ?? null, back_usdc: r.back ?? null, state: r.state ?? (r.pct == null ? "UNKNOWN" : "TWO_WAY") });
  }
}
const facts = JSON.parse(readFileSync("evidence/mint-facts.json", "utf8"));
const THRESHOLDS = [99, 95, 90];
const sizes = depth.sizes;

const byKey = new Map();
for (const r of depth.rows) {
  const k = `${r.company}|${r.issuer}`;
  if (!byKey.has(k)) byKey.set(k, []);
  byKey.get(k).push(r);
}

const rows = [];
for (const [k, list] of byKey) {
  const [company, issuer] = k.split("|");
  const sorted = list.sort((a, b) => a.size_usdc - b.size_usdc);
  const capacity = (th) => {
    let best = null;
    for (const r of sorted) if (r.return_pct != null && r.return_pct >= th) best = r.size_usdc;
    return best;
  };
  // Distinguish "never qualified", "qualified then collapsed" and "could not be tested".
  const outcome = (th) => {
    const states = sorted.map((r) => ({ size: r.size_usdc, pct: r.return_pct, state: r.state }));
    const qualified = states.filter((s) => s.pct != null && s.pct >= th);
    const unknown = states.filter((s) => s.pct == null);
    if (!qualified.length) {
      if (unknown.length) return { kind: "unknown", reason: unknown[0].state || "UNKNOWN", at: unknown[0].size };
      return { kind: "none" };
    }
    const best = qualified[qualified.length - 1].size;
    const failedAfter = states.filter((s) => s.size > best && s.pct != null && s.pct < th);
    if (failedAfter.length) return { kind: "collapsed", at: best, fails_at: failedAfter[0].size, returns_at_fail: failedAfter[0].pct };
    if (unknown.length) return { kind: "capacity_untested_above", at: best };
    return { kind: "capacity", at: best };
  };
  const mint = sorted[0].mint;
  rows.push({
    company, issuer, symbol: sorted[0].symbol, mint,
    reserve_usd: facts[mint]?.deepest_reserve_usd ?? null,
    returns: Object.fromEntries(sorted.map((r) => [r.size_usdc, r.return_pct])),
    capacity: Object.fromEntries(THRESHOLDS.map((t) => [t, capacity(t)])),
    outcome: Object.fromEntries(THRESHOLDS.map((t) => [t, outcome(t)])),
    states: Object.fromEntries(sorted.map((r) => [r.size_usdc, r.state || (r.return_pct == null ? "UNKNOWN" : "TWO_WAY")])),
  });
}

rows.sort((a, b) => (a.company + a.issuer).localeCompare(b.company + b.issuer));
const output=process.argv[2] || "web/assets/capacity-rebuilt.json";
if(!output.startsWith("web/"))throw Error("Write the reproduction under web/, not into historical evidence.");
writeFileSync(output, JSON.stringify({ thresholds: THRESHOLDS, sizes, rows }, null, 1));

// headline arithmetic
const comps = [...new Set(rows.map((r) => r.company))];
const small = 10, big = 1000;
let gapSmall = 0, gapBig = 0, both = 0;
for (const c of comps) {
  const x = rows.find((r) => r.company === c && r.issuer === "xstock");
  const o = rows.find((r) => r.company === c && r.issuer === "ondo");
  if (!x || !o) continue;
  const gs = x.returns[small] != null && o.returns[small] != null ? Math.abs(x.returns[small] - o.returns[small]) : null;
  const gb = x.returns[big] != null && o.returns[big] != null ? Math.abs(x.returns[big] - o.returns[big]) : null;
  if (gs == null || gb == null) continue;
  both++;
  if (gs > 5) gapSmall++;
  if (gb > 5) gapBig++;
}
const collapses = rows.filter((r) => r.capacity[99] === small && r.returns[big] != null && r.returns[big] < 90).length;
console.log(`companies with both quotes at both sizes: ${both}`);
console.log(`issuer gaps >5pp at ${small} USDC: ${gapSmall}; at ${big} USDC: ${gapBig}`);
console.log(`books that hold 99% at ${small} but collapse below 90% at ${big}: ${collapses}`);
