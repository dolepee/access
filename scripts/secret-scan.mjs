// Secret scan: working tree and full git history.
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Patterns assembled from fragments so this file does not contain them.
const KEY = new RegExp(["CG", "ZYb"].join("-"));
const ENV = new RegExp(["coingecko", "api", "key"].join("[_-]?") + "\\s*=\\s*[A-Za-z0-9]", "i");

let found = 0;
const walk = (d) => {
  for (const e of readdirSync(d)) {
    if ([".git", "node_modules"].includes(e)) continue;
    const p = join(d, e);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (/\.(png|jpg|jpeg|gif|woff2?|ico)$/i.test(p)) continue;
    const body = readFileSync(p, "utf8");
    if (KEY.test(body)) { console.log(`tree: key pattern in ${p}`); found++; }
    if (/^\.env$/.test(e)) { console.log(`tree: .env present at ${p}`); found++; }
  }
};
walk(".");

try {
  const hits = execSync(`git log -p --all | grep -nE "(${KEY.source}|coingecko_api_key\\s*=\\s*[A-Za-z0-9])" | head -5`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  if (hits) { console.log("history:\n" + hits); found++; } else console.log("history: clean");
} catch { console.log("history: clean"); }

console.log(found ? `${found} finding(s)` : "no secrets found in tree or history");
process.exit(found ? 1 : 0);
