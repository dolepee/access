// Cross-check a random sample of company pages against the panel evidence.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const dirs = readdirSync("web/c");
let checked = 0, bad = 0;
for (const d of dirs) {
  const file = join("web/c", d, "index.html");
  if (!existsSync(file)) continue;
  const html = readFileSync(file, "utf8");
  const rows = panel.rows.filter((r) => r.company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === d);
  for (const r of rows) {
    if (r.return_pct == null) continue;
    const shown = r.back_usdc.toFixed(2);
    if (!html.includes(shown)) { bad++; console.log(`missing ${shown} on ${d} (${r.issuer} ${r.size_usdc})`); }
    checked++;
  }
}
console.log(`company pages: ${checked} values checked, ${bad} missing`);
process.exit(bad ? 1 : 0);
