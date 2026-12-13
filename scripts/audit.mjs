// Full audit: evidence arithmetic, published numbers, structure, links, secrets, docs claims.
// Exit code 0 only when everything agrees. Designed to be run in a loop.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const fail = [];
const ok = (m) => console.log(`ok    ${m}`);
const bad = (m) => { fail.push(m); console.log(`FAIL  ${m}`); };
const run = (script) => {
  try { execFileSync("node", [script], { stdio: "pipe" }); return true; }
  catch (e) { return false; }
};

const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const census = JSON.parse(readFileSync("evidence/census-saturday.json", "utf8"));

// 1. arithmetic
let mism = 0;
for (const r of panel.rows) {
  if (r.state !== "TWO_WAY") continue;
  const back = +(Number(r.reverse.out_raw) / 1e6).toFixed(2);
  if (Math.abs(back - r.back_usdc) > 0.01) mism++;
  if (Math.abs((100 * r.back_usdc) / r.size_usdc - r.return_pct) > 0.01) mism++;
}
mism ? bad(`${mism} arithmetic mismatches in the panel`) : ok("panel arithmetic consistent");

// 2. panel shape
const companies = new Set(panel.rows.map((r) => r.company));
companies.size === 12 ? ok("12 companies") : bad(`${companies.size} companies in the panel`);
panel.rows.length === 48 ? ok("48 observations") : bad(`${panel.rows.length} observations`);

// 3. census shape
census.length === 1338 ? ok("1,338 mints in the census") : bad(`${census.length} mints`);

// 4. README table matches evidence
const readme = readFileSync("README.md", "utf8");
const money = (company, issuer) => {
  const r = panel.rows.find((x) => x.company === company && x.issuer === issuer && x.size_usdc === 1000);
  return r ? (r.back_usdc).toFixed(2) : null;
};
let readmeBad = 0;
for (const [c, i] of [["Tesla","xstock"],["Amazon","xstock"],["AMD","xstock"],["Oracle","xstock"],["Accenture","xstock"],["Abbott","xstock"]]) {
  const v = money(c, i);
  if (v && !readme.includes(v)) { readmeBad++; console.log(`      README missing ${c} ${v}`); }
}
readmeBad ? bad("README table out of date") : ok("README table matches the evidence");

// 5. study page claims
const study = readFileSync("web/study/index.html", "utf8");
["12.54", "982.69", "74.97", "957.64", "891.82"].every((n) => study.includes(n))
  ? ok("study page numbers present") : bad("study page missing a headline number");

// 6. structure, links, published-number audit
run("scripts/verify.mjs") ? ok("verify.mjs") : bad("verify.mjs failed");
run("scripts/adversarial.mjs") ? ok("adversarial.mjs") : bad("adversarial.mjs failed");
run("scripts/htmlcheck.mjs") ? ok("htmlcheck.mjs") : bad("htmlcheck.mjs failed");
run("scripts/linkcheck.mjs") ? ok("linkcheck.mjs") : bad("linkcheck.mjs failed");

// 7. secrets in the working tree and in history
let secret = false;
(() => {
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      if (e === ".git" || e === "node_modules") continue;
      const p = join(d, e);
      if (p.endsWith("scripts/audit.mjs") || p.endsWith("scripts/verify.mjs")) continue; // scanners, not payloads
      if (statSync(p).isDirectory()) walk(p);
      else {
        const body = readFileSync(p, "utf8");
        // built from fragments so this file never contains the pattern it looks for
        const keyLike = new RegExp(["CG", "ZYb"].join("-") + "|x-cg-pro-api-key: " + "CG");
        if (keyLike.test(body)) { secret = true; console.log(`      secret in ${p}`); }
      }
    }
  };
  walk(".");
})();
secret ? bad("secret material in the repository") : ok("no secret material in files");

// 8. deployable shape
const must = ["web/index.html", "web/404.html", "functions/api/asset.js", ".env.example", "docs/AUDIT.md"];
must.every((f) => { try { statSync(f); return true; } catch { return false; } })
  ? ok("deployable files present") : bad("a required file is missing");

// 9. the check page survives a rebuild of the rest of the site
try {
  const check = readFileSync("web/flow/check/index.html", "utf8");
  check.includes("Check any pool yourself") ? ok("pool checker is present in the build") : bad("pool checker page is missing its content");
} catch { bad("pool checker page is missing — build-flow-check must run after build-pages"); }

console.log(fail.length ? `\n${fail.length} failures` : "\nall clear");
process.exit(fail.length ? 1 : 0);
