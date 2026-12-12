// Claim audit: every number the site shows must trace to the evidence file.
import { readFileSync, existsSync } from "node:fs";

const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const census = JSON.parse(readFileSync("evidence/census-saturday.json", "utf8"));
const read = (p) => readFileSync(p, "utf8");
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log(`FAIL  ${msg}`); } else console.log(`ok    ${msg}`); };

const companies = new Set(panel.rows.map((r) => r.company));
const mints = new Set(panel.rows.map((r) => r.mint));
check(panel.rows.length === 48, `panel has 48 observations (${panel.rows.length})`);
check(companies.size === 12, `panel has 12 companies (${companies.size})`);
check(mints.size === 24, `panel has 24 mints (${mints.size})`);
check(census.length === 1338, `census has 1,338 mints (${census.length})`);

const get = (company, issuer, size = 1000) => {
  const r = panel.rows.find((x) => x.company === company && x.issuer === issuer && x.size_usdc === size);
  return r ? r.return_pct : null;
};
const cases = [
  ["Abbott", "xstock", 1.25], ["Abbott", "ondo", 98.27],
  ["Accenture", "xstock", 7.5], ["Accenture", "ondo", 95.76],
  ["Oracle", "xstock", 89.18], ["Tesla", "xstock", 99.83],
];
for (const [c, i, want] of cases) {
  const got = get(c, i);
  check(got != null && Math.abs(got - want) < 0.01, `${c} ${i} = ${want}% (got ${got})`);
}

const study = read("web/study/index.html");
check(study.includes("12.54"), "study shows Abbott 12.54 USDC back");
check(study.includes("982.69"), "study shows Abbott Ondo 982.69");
check(!/loses 108/.test(study), "study does not claim a realised loss for Oracle");

const home = read("web/index.html");
check(home.includes("What comes back?"), "home has the question as its title");
check(home.includes("chart"), "home renders the distribution chart");

const evidencePage = read("web/evidence/index.html");
check(evidencePage.includes("1,338"), "evidence page states 1,338 mints");

// No secrets anywhere in the built site
const { execSync } = await import("node:child_process");
const hits = execSync("grep -rl 'CG-' web || true").toString().trim();
check(hits === "", "no API key material in the built site");

console.log(fail ? `\n${fail} checks failed` : "\nall checks passed");
process.exit(fail ? 1 : 0);
