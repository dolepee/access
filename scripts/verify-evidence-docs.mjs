// Recheck the public documentation against unchanged saved records.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const guide = [
  "git clone --branch release/route-evidence https://github.com/dolepee/access",
  "cd access",
  "node scripts/verify-offline.mjs",
  "python3 -m http.server 8080 --bind 127.0.0.1 --directory web",
].join("\n");

const readme = read("README.md");
assert(readme.includes("```bash\n" + guide + "\n```"), "README guide drift");
for (const path of ["web/evidence/index.html", "web/method/index.html"]) {
  const html = read(path);
  assert(html.includes('<pre class="code">' + guide + '</pre>'), "Verify-first commands changed: " + path);
  assert(html.includes("2,557"), "Missing Monday replay scope: " + path);
  assert(html.includes("125"), "Missing Sunday replay scope: " + path);
  assert(!html.includes("http://127.0.0.1:8080/\""), "Loopback URL should be instructions, not a public link: " + path);
}

const apple = json("claim-evidence/apple-proof.json").apple.transactions;
assert.equal(apple.length, 12);
assert.equal(new Set(apple.map(row => row.sig)).size, 12);
const counts = new Map();
for (const row of apple) {
  const owner = row.proof.deposit.sourceOwner;
  assert(owner);
  assert.equal(owner, row.proof.destinationPayout.destinationOwner);
  counts.set(row.destinationMint, [...(counts.get(row.destinationMint) ?? []), row]);
}
assert.equal(counts.size, 5);
assert.equal(new Set(apple.map(row => row.proof.deposit.sourceOwner)).size, 12);
const cluster = [...counts.values()].sort((a, b) => b.length - a.length)[0];
const timestamps = cluster.map(row => row.timeUtc).sort();
assert.equal(cluster.length, 7);
assert.equal(new Set(cluster.map(row => row.proof.deposit.sourceOwner)).size, 7);
assert.equal(Date.parse(timestamps.at(-1)) - Date.parse(timestamps[0]), 8000);
assert(readme.includes(timestamps[0].slice(11, 19) + " to " + timestamps.at(-1).slice(11, 19) + " UTC"));
assert(readme.includes("12 distinct payer owner addresses"));
assert(readme.includes("not counts of signers or people"));

const sunday = json("evidence/flow/classification.json").rows.filter(r =>
  r.side === "buy" && r.ticker === "tslax" && r.window === "FULL" && r.ts >= "2026-12-13T10:30:00Z" && r.ts < "2026-12-13T11:30:00Z"
);
const hpMint = "CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g";
const hp = sunday.filter(row => row.state==="PASS_THROUGH" && row.traced?.mint === hpMint);
assert.equal(sunday.length, 9);
assert.equal(hp.length, 8);
const times = hp.map(r=>r.ts).sort();
assert.equal(Date.parse(times.at(-1)) - Date.parse(times[0]), 454000);
const toMicro = value => {
  const [whole, fraction = ""] = String(value).split(".");
  assert(fraction.length <= 6);
  return BigInt(whole + fraction.padEnd(6, "0"));
};
const sum = rows => rows.reduce((total, r) => total + toMicro(r.fromAmount), 0n);
const gross = sum(sunday), onward = sum(hp);
assert.equal((onward * 10000n + gross / 2n) / gross, 9995n);
assert(readme.includes(times[0].slice(11, 19) + " to " + times.at(-1).slice(11, 19) + " UTC"));

const evidence = read("web/evidence/index.html");
assert(evidence.includes("24 of 24 restricted Ondo quote requests returned an unknown state"));
assert(evidence.includes("21 returned a quote"));
assert(evidence.includes("<summary>Inspect all 24 saved router checks</summary>"));
assert(read("web/research/index.html").includes("not include every original provider response"));
console.log("Access documentation verified: identical quickstarts, saved Apple and Sunday cluster/owner counts, bounded archive scope, collapsed router checks.");
