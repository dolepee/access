// Structural checks across every generated page.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const root = "web";
const files = [];
(function walk(d){ for (const e of readdirSync(d)) { const p=join(d,e); statSync(p).isDirectory()?walk(p):p.endsWith(".html")&&files.push(p);} })(root);

let issues = 0;
const titles = new Map();
const add = (f, m) => { if (issues < 25) console.log(`${f.replace(root,"")}: ${m}`); issues++; };
for (const f of files) {
  const h = readFileSync(f, "utf8");
  const h1 = (h.match(/<h1\b/g) || []).length;
  if (h1 !== 1) add(f, `${h1} h1 elements`);
  if (!/<html lang="en"/.test(h)) add(f, "missing lang");
  const tm = h.match(/<title>([^<]+)<\/title>/);
  if (!tm) add(f, "missing title");
  else {
    if (titles.has(tm[1])) add(f, `duplicate title with ${titles.get(tm[1]).replace(root, "")}`);
    else titles.set(tm[1], f);
  }
  if (!/<meta name="description"/.test(h)) add(f, "missing description");
  const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupes = ids.filter((v, i) => ids.indexOf(v) !== i);
  if (dupes.length) add(f, `duplicate ids: ${[...new Set(dupes)].slice(0,3).join(",")}`);
  const imgs = [...h.matchAll(/<img\b[^>]*>/g)];
  for (const img of imgs) if (!/alt=/.test(img[0])) add(f, "img without alt");
}
console.log(`${files.length} pages checked, ${issues} structural issues`);
process.exit(issues ? 1 : 0);
