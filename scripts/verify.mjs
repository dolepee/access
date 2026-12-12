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

// Census-derived numbers that appear in public copy
const zero = census.filter((c) => c.supply === 0).length;
check(zero === 46, `46 zero-supply mints (${zero})`);
const board = JSON.parse(read("web/assets/board.json"));
const byState = board.reduce((a, r) => { a[r.s2] = (a[r.s2] || 0) + 1; return a; }, {});
check(byState.ZERO_SUPPLY === 46, `board shows 46 zero-supply rows (${byState.ZERO_SUPPLY})`);
check(byState.TWO_WAY === 23, `board shows 23 two-way rows (${byState.TWO_WAY})`);
check(board.length === 1338, `board covers 1,338 mints (${board.length})`);

// Company page and identity page agree with the evidence
const abbott = read("web/c/abbott/index.html");
check(abbott.includes("982.69") && abbott.includes("12.54"), "Abbott page shows both exits");
check(abbott.includes("97.02"), "Abbott page states the 97.02 pp gap");
const identity = read("web/duplicates/index.html");
const stats = JSON.parse(read("web/assets/stats.json"));
check(identity.includes(`${stats.multiCompanies} companies`), `identity page counts ${stats.multiCompanies} companies with multiple contracts`);

// Compare page must be honest while empty
const compare = read("web/compare/index.html");
check(!/TWO_WAY/.test(compare), "compare page carries no data before Monday");
check(/14:45 UTC on Monday/.test(compare), "compare page states when it fills");

// Method page states the things we do not do
const method = read("web/method/index.html");
check(/not an execution|Nothing is signed/i.test(method), "method page states nothing is executed");
check(/multiplier/i.test(method), "method page explains how the scaled multiplier is handled");

// Documentation must agree with the generated statistics
const docs = ["README.md", "docs/AUDIT.md", "docs/SUBMISSION.md"].map((f) => readFileSync(f, "utf8")).join("\n");
check(docs.includes(`${stats.multiCompanies} companies`), `docs state ${stats.multiCompanies} multi-contract companies`);
check(docs.includes(`${stats.companies.toLocaleString()} companies`), `docs state ${stats.companies.toLocaleString()} companies`);

// "Seven companies ... on both issuers" must be true of the evidence
{
  const at = panel.rows.filter((r) => r.size_usdc === 1000 && r.return_pct != null);
  const byComp = new Map();
  for (const r of at) {
    if (!byComp.has(r.company)) byComp.set(r.company, {});
    byComp.get(r.company)[r.issuer] = r.return_pct;
  }
  const seven = [...byComp.values()].filter((v) => v.xstock != null && v.ondo != null && v.xstock >= 99.5 && v.xstock <= 99.9 && v.ondo >= 99.5 && v.ondo <= 99.9).length;
  check(seven === 7 && /Seven companies/.test(study), `study's "seven companies" matches evidence (${seven})`);
}

// Method-page counts must match the onchain facts
{
  const facts = JSON.parse(read("evidence/mint-facts.json"));
  const vals = Object.values(facts);
  const t22 = vals.filter((f) => f.token_2022).length;
  const scaled = vals.filter((f) => f.multiplier != null && f.multiplier !== 1).length;
  const paused = vals.filter((f) => f.paused === true).length;
  const method = read("web/method/index.html");
  check(method.includes(`${t22} panel mints is Token-2022`) || t22 === vals.length, `method states ${t22} Token-2022 mints`);
  check(new RegExp(`${scaled} have a multiplier other than 1`).test(method), `method states ${scaled} mints with a multiplier ≠ 1`);
  check(paused === 0 && /None of the panel mints was paused/.test(method), "method matches the pause facts");
  const sub = read("docs/SUBMISSION.md");
  check(!/20 of 24/.test(sub), "submission does not repeat the old 20-of-24 count");
  check(sub.includes(`${scaled} of the 24`), `submission states ${scaled} mints with a multiplier`);
}

// Methodology version must agree everywhere it is published
{
  const m = JSON.parse(read("evidence/methodology.json"));
  check(m.version === panel.methodology, `methodology.json version matches the panel (${m.version})`);
  check(read("web/index.html").includes(`method ${m.version}`), "site footer states the same method version");
  check(m.states.includes("TWO_WAY") && m.states.includes("ZERO_SUPPLY"), "methodology lists the states the site uses");
}

// Every study row must match the evidence at 1,000 USDC
{
  const studyHtml = read("web/study/index.html");
  let missing = 0;
  for (const r of panel.rows.filter((x) => x.size_usdc === 1000 && x.return_pct != null)) {
    if (!studyHtml.includes(r.back_usdc.toFixed(2))) { missing++; console.log(`      study missing ${r.company} ${r.issuer} ${r.back_usdc}`); }
  }
  check(missing === 0, `study rows match evidence (${missing} missing)`);
}

// Docs must not hardcode a page count that drifts with the data
{
  const docs = ["README.md", "docs/AUDIT.md", "docs/SUBMISSION.md"].map((f) => read(f)).join("\n");
  check(!/\b2,?5\d\d pages\b/.test(docs), "docs do not hardcode a page count");
}

// No secrets anywhere in the built site
const { execSync } = await import("node:child_process");
const hits = execSync("grep -rl 'CG-' web || true").toString().trim();
check(hits === "", "no API key material in the built site");

console.log(fail ? `\n${fail} checks failed` : "\nall checks passed");
process.exit(fail ? 1 : 0);
