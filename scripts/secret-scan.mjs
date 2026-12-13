// Repository hygiene: no secrets, and no private working documents, in the tree or the history.
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Patterns assembled from fragments so this file does not contain them.
const KEY = new RegExp(["CG", "ZYb"].join("-"));
const PRIVATE_NAME = /(^|\/)(submission[^/]*|demo[^/]*|brief[^/]*|planning[^/]*|notes[^/]*|private[^/]*|todo[^/]*|\.env(\.local)?)$/i;
const PRIVATE_TEXT = [["Submission", "draft"], ["Demo", "script —"], ["Demo", "script v"]].map((p) => p.join(" "));

let found = 0;
const skip = new Set([".git", "node_modules", "web"]);

const walk = (d) => {
  for (const e of readdirSync(d)) {
    if (skip.has(e)) continue;
    const p = join(d, e);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const rel = p.replace(/^\.\//, "");
    if (PRIVATE_NAME.test(rel)) { console.log(`tree: private document name ${rel}`); found++; }
    if (/\.(png|jpg|jpeg|gif|woff2?|ico|mp4)$/i.test(p)) continue;
    const body = readFileSync(p, "utf8");
    if (KEY.test(body)) { console.log(`tree: key pattern in ${rel}`); found++; }
    for (const t of PRIVATE_TEXT) if (body.includes(t)) { console.log(`tree: private working text in ${rel}`); found++; }
  }
};
walk(".");

const git = (cmd) => { try { return execSync(cmd, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } };

const names = git("git log --all --name-only --pretty=format: | sort -u")
  .split("\n").filter(Boolean).filter((p) => PRIVATE_NAME.test(p));
if (names.length) { console.log("history: private document names\n" + names.slice(0, 10).join("\n")); found++; }

const keyHits = git(`git log --all -S "${KEY.source.replace(/\\\\/g, "\\")}" --oneline | head -3`);
if (keyHits) { console.log("history: key pattern\n" + keyHits); found++; }

for (const t of PRIVATE_TEXT) {
  const hits = git(`git log --all -S "${t}" --oneline | head -3`);
  if (hits) { console.log(`history: private text "${t}"\n${hits}`); found++; }
}

console.log(found ? `${found} finding(s)` : "no secrets or private working documents in tree or history");
process.exit(found ? 1 : 0);
