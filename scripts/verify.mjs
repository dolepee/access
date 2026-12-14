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

const home = read("web/explore/index.html");
const editorial = read("web/index.html");
check(editorial.includes("/claim/?snapshot=") && editorial.includes("/explore/"), "homepage leads to pinned claim and preserved quote dashboard");
check(home.includes("99.95%") && home.includes("15.94%") && home.includes("5.39%") && home.includes("href=\"/flow/\""), "home states both windows and the HP-only share, and links to the story");
check(home.includes("chart"), "home renders the distribution chart");
// The routed-share headline must be reproducible from the classification file
const sat = JSON.parse(read("evidence/flow/classification.json")).rows.filter((r) => r.side === "buy" && r.window === "FULL");
const HP = "CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g";
const usdOf = (r) => Number(r.fromAmount || 0);
const totalSat = sat.reduce((a, r) => a + usdOf(r), 0);
const passSat = sat.filter((r) => r.state === "PASS_THROUGH");
const share = (100 * passSat.reduce((a, r) => a + usdOf(r), 0) / totalSat).toFixed(2);
const hpShare = (100 * passSat.filter((r) => r.traced?.mint === HP).reduce((a, r) => a + usdOf(r), 0) / totalSat).toFixed(2);
const hour = sat.filter((r) => Date.parse(r.ts) >= Date.parse("2026-12-13T10:30:00Z") && Date.parse(r.ts) < Date.parse("2026-12-13T11:30:00Z"));
const hourPass = hour.filter((r) => r.state === "PASS_THROUGH");
const hourShare = (100 * hourPass.reduce((a, r) => a + usdOf(r), 0) / hour.reduce((a, r) => a + usdOf(r), 0)).toFixed(2);
check(sat.length === 125 && passSat.length === 27, `classification: 125 buys, 27 pass-through (${sat.length}, ${passSat.length})`);
check(share === "15.94" && hpShare === "5.39", `classification gives 15.94% (got ${share}) and 5.39% HP (got ${hpShare})`);
check(hour.length === 9 && hourPass.length === 8 && hourShare === "99.95", `hour gives 8 of 9 and 99.95% (got ${hourPass.length}/${hour.length}, ${hourShare}%)`);
check(home.includes(share + "%") && home.includes(hpShare + "%") && home.includes(hourShare + "%"), "home numbers match the classification");

// The Monday follow-up is published on the volume story and must be reproducible from the same file.
const flowStory = read("web/flow/index.html");
const monday = (id, ticker) => JSON.parse(read("evidence/flow/classification.json")).rows.filter((r) => r.side === "buy" && r.window === id && r.ticker === ticker);
const shareOf = (rows) => {
  const total = rows.reduce((a, r) => a + usdOf(r), 0);
  const pass = rows.filter((r) => r.state === "PASS_THROUGH").reduce((a, r) => a + usdOf(r), 0);
  return { buys: rows.length, total, pass, share: (100 * pass / total).toFixed(pass && 100 * pass / total < 0.01 ? 4 : 2) };
};
const monA = shareOf(monday("A", "tslax"));
const monB = shareOf(monday("B", "tslax"));
const nvA = shareOf(monday("A", "nvdax"));
const nvB = shareOf(monday("B", "nvdax"));
check(monA.buys === 85 && monA.share === "3.15" && monB.buys === 1112 && monB.share === "0.0008", `Monday TSLAx gives 85 at 3.15% and 1,112 at 0.0008% (got ${monA.buys} at ${monA.share}%, ${monB.buys} at ${monB.share}%)`);
check(nvA.share === "1.79" && nvB.share === "0.16", `Monday NVDAx gives 1.79% and 0.16% (got ${nvA.share}%, ${nvB.share}%)`);
check(monB.pass.toFixed(2) === "3.02", `post-open routed USDC is 3.02 (got ${monB.pass.toFixed(2)})`);
check(home.includes(monA.share+"%") && home.includes(monB.share+"%") && home.includes("1,112"), "Monday homepage matches classified volume");
check(flowStory.includes(monA.share + "%") && flowStory.includes("0.0008%") && flowStory.includes(nvA.share + "%") && flowStory.includes(nvB.share + "%") && flowStory.includes(monB.buys.toLocaleString("en-US")), "volume story states the Monday numbers that the classification gives");
check(flowStory.includes("2,291") && flowStory.includes("275"), "volume story states the on-chain buy counts behind the two hours");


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
check(identity.includes(`${stats.multiCompanies} company name groups`), `identity page counts ${stats.multiCompanies} company name groups with multiple contracts`);

// Compare page: honest while empty, and reproducible once the second run exists
const compare = read("web/compare/index.html");
let cmp = null;
try { cmp = JSON.parse(read("evidence/comparison.json")); } catch {}
if (cmp) {
  const at = new Date(cmp.to.at).toISOString().slice(0, 16).replace("T", " ");
  check(compare.includes(at + " UTC"), `compare page states the second run time (${at} UTC)`);
  check(Object.entries(cmp.counts).every(([k, v]) => compare.includes(`${k} — ${v}`)), "compare page states every count from the file");
  const worst = cmp.rows.filter((r) => r.before != null && r.after != null).sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before))[0];
  check(compare.includes(worst.before.toFixed(2) + "%") && compare.includes(worst.after.toFixed(2) + "%"),
    `compare page shows the largest mover ${worst.company} ${worst.issuer} (${worst.before}% to ${worst.after}%)`);
  check(cmp.rows.length === 48 && cmp.rows.every((r) => r.before_state || r.after_state), "comparison covers all 48 legs with both states");
} else {
  check(!/TWO_WAY/.test(compare), "compare page carries no data before Monday");
  check(/fills at/.test(compare), "compare page states that it is pending");
}

// Method page states the things we do not do
const method = read("web/method/index.html");
check(/not an execution|Nothing is signed/i.test(method), "method page states nothing is executed");
check(/multiplier/i.test(method), "method page explains how the scaled multiplier is handled");

// Documentation must agree with the generated statistics
const docs = ["README.md", "docs/AUDIT.md"].map((f) => readFileSync(f, "utf8")).join("\n");
check(docs.includes(`${stats.multiCompanies} company name groups`), `docs state ${stats.multiCompanies} company name groups with multiple mints`);
check(docs.includes(`${stats.companies.toLocaleString()} companies`), `docs state ${stats.companies.toLocaleString()} companies`);

// Capacity claims must match the depth run
{
  const cap = JSON.parse(read("evidence/capacity.json"));
  const rows = cap.rows;
  const ondo = rows.filter((r) => r.issuer === "ondo" && r.capacity["95"] >= 10000).length;
  const xs = rows.filter((r) => r.issuer === "xstock" && r.capacity["95"] >= 10000).length;
  check(ondo === 11, `11 Ondo mints quoted at least 95% at 10,000 USDC (${ondo})`);
  check(xs === 7, `7 xStocks mints quoted at least 95% at 10,000 USDC (${xs})`);
  check(/eleven of twelve Ondo mints and seven xStocks mints/.test(study), "study states both capacity findings as recorded quotes");
  check(/twenty-two of 23|22 of 23/i.test(study) || study.includes("22 of 23"), "study states the re-quote result");
  const rq = JSON.parse(read("evidence/requote.json"));
  const two = rq.rows.filter((r) => r.state === "TWO_WAY");
  const within = two.filter((r) => Math.abs(r.delta) <= 1).length;
  check(`${within} of ${two.length}` === "22 of 23", `re-quote arithmetic (${within} of ${two.length})`);
}

// Marketability counts must match the census
{
  const c = JSON.parse(read("evidence/census-saturday.json"));
  const pooled = c.filter((r) => (r.pools || 0) > 0).length;
  const deep = c.filter((r) => (r.reserve_usd || 0) >= 5000).length;
  check(c.length === 1338, "census holds 1,338 mints");
  check(pooled === 385, `pooled mints match (${pooled})`);
  check(deep === 51, `deep-book mints match (${deep})`);
  const noPool=c.filter(r=>!(r.pools>0));
  const received=noPool.filter(r=>r.v2_1000?.ok).length;
  const study=read("web/study/index.html");
  check(study.includes(`${pooled} had an indexed pool`)&&study.includes(`${received} of ${noPool.length} mints without an indexed pool still returned a 1,000 USDC buy quote`), "study states both indexed pool and no-indexed-pool observations");
}

// Holder concentration claim must match the file
{
  const h = JSON.parse(read("evidence/holders.json"));
  const ok = Object.values(h).filter((x) => x.ok).map((x) => x.top10_pct).sort((a, b) => a - b);
  const median = (ok[Math.floor((ok.length-1)/2)]+ok[Math.floor(ok.length/2)])/2;
  check(Math.abs(median - 94.985) < 0.00001, `median top-10 holder share matches (${median})`);
  check(read("web/study/index.html").includes(median.toFixed(1)+"%"), "study states the holder concentration");
}

// No secrets anywhere in the built site
const { execSync } = await import("node:child_process");
const hits = execSync("grep -rl 'CG-' web || true").toString().trim();
check(hits === "", "no API key material in the built site");

console.log(fail ? `\n${fail} checks failed` : "\nall checks passed");
process.exit(fail ? 1 : 0);
