// Adversarial checks: the ways this dataset could be wrong and quietly look right.
import { readFileSync, readdirSync } from "node:fs";

const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const census = JSON.parse(readFileSync("evidence/census-saturday.json", "utf8"));
const facts = JSON.parse(readFileSync("evidence/mint-facts.json", "utf8"));
const depth = JSON.parse(readFileSync("evidence/depth-depth.json", "utf8"));
const rows = depth.rows || depth;

let fails = 0;
const check = (cond, label, detail = "") => {
  if (cond) console.log(`ok    ${label}${detail ? ` (${detail})` : ""}`);
  else { fails++; console.log(`FAIL  ${label}${detail ? ` (${detail})` : ""}`); }
};

// 1. No mint represents two companies, and the panel is what it claims.
const bound = new Map();
for (const r of panel.rows) {
  const set = bound.get(r.mint) || new Set();
  set.add(r.company);
  bound.set(r.mint, set);
}
const multi = [...bound.entries()].filter(([, s]) => s.size > 1);
check(bound.size === 24, "panel has 24 distinct mints", String(bound.size));
check(new Set(panel.rows.map((r) => r.company)).size === 12, "panel has 12 companies");
check(panel.rows.length === 48, "panel has 48 observations", String(panel.rows.length));
check(multi.length === 0, "no mint is bound to two companies", multi.map(([m]) => m).join(","));

// 2. A zero-supply mint must never be quoted as if it had liquidity.
const byMint = new Map(census.map((c) => [c.mint, c]));
const zero = [...bound.keys()].filter((m) => (byMint.get(m)?.supply || 0) <= 0);
check(zero.length === 0, "no zero-supply mint in the panel", zero.join(","));

// 3. Quoted size above observed supply must be flagged, not silently counted.
const above = panel.rows.filter((r) => r.state === "ABOVE_SUPPLY");
check(above.every((r) => r.return_pct == null), "above-supply rows carry no return", String(above.length));

// 4. Depth: a book can be fine at 100 and gone at 1,000; both must appear in the data.
const sizes = new Map();
for (const r of rows) {
  const k = `${r.company}|${r.issuer}`;
  const m = sizes.get(k) || {};
  m[r.size_usdc] = r.return_pct;
  sizes.set(k, m);
}
const flip = [...sizes.entries()].filter(([, v]) => (v[100] ?? 0) >= 95 && v[1000] != null && v[1000] < 95);
check(flip.length === 2, "two books routable at 100 but not 1,000", flip.map(([k]) => k).join(" · "));

// 5. Scaled Token-2022 mints must be visible as such, not treated as plain SPL.
const scaled = [...bound.keys()].filter((m) => facts[m]?.multiplier != null && facts[m].multiplier !== 1);
check(scaled.length > 0, "scaled mints are recorded in mint facts", String(scaled.length));
const hasControls = [...bound.keys()].every((m) => facts[m] != null);
check(hasControls, "every panel mint has token facts");

// 5b. Client-rendered links must resolve: a board row may only link to a page that exists.
{
  const board = JSON.parse(readFileSync("web/assets/board.json", "utf8"));
  const pages = new Set(readdirSync("web/a"));
  const claimed = board.filter((r) => r.pg);
  check(claimed.length === pages.size, "board flags exactly the mints that have pages", `${claimed.length} vs ${pages.size}`);
  check(claimed.every((r) => pages.has(r.m)), "every flagged mint has a page");
  const phantom = board.filter((r) => !r.pg && r.b1 != null);
  check(phantom.length === 0, "rows without a page carry no internal link data", String(phantom.length));
}

// 6. Eligibility must never be asserted from a catalogue we did not consult.
for (const file of ["web/index.html", "web/method/index.html", "web/study/index.html"]) {
  const page = readFileSync(file, "utf8");
  const claims = [...page.matchAll(/requires KYC/gi)]
    .filter((m) => !/never|not |unless/i.test(page.slice(Math.max(0, m.index - 40), m.index)));
  check(claims.length === 0, `no positive KYC claim in ${file}`, String(claims.length));
}

console.log(fails ? `${fails} adversarial check(s) failed` : "all adversarial checks pass");
process.exit(fails ? 1 : 0);
