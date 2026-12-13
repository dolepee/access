// Internal link check over the generated site.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";

const root = resolve("web");
const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".html")) files.push(p);
  }
})(root);

let broken = 0, checked = 0;
for (const file of files) {
  const html = readFileSync(file, "utf8");
  for (const m of html.matchAll(/href="([^"#][^"]*)"/g)) {
    const href = m[1].split("?")[0].split("#")[0];
    if (/^(https?:|mailto:|data:)/.test(href)) continue;
    const target = href.startsWith("/") ? join(root, href) : resolve(dirname(file), href);
    checked++;
    const candidates = [target, join(target, "index.html"), target + ".html"];
    if (!candidates.some((c) => existsSync(c))) {
      broken++;
      if (broken <= 20) console.log(`broken  ${file.replace(root, "")} -> ${href}`);
    }
  }
}
console.log(`checked ${checked} internal links across ${files.length} pages; broken ${broken}`);
process.exit(broken ? 1 : 0);
