// Offline replay only. No provider calls, wallet, API keys, or file writes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

function archive(name, expected) {
  const bytes = readFileSync(new URL("../evidence/" + name, import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, name + " changed");
  return JSON.parse(bytes);
}
const repeat = archive("panel-requote-dead.json", "60c3dd304702fba5bc4c55808f48445a15af5c0003c1e3174a67fd5b3bb842b6");
const panel = archive("panel-monday.json", "f027612a9cd8662850ed162b2eadd05128bf75af43098c25e9ecd6246a2cc944");
const unit = 1_000_000n;
function raw(value) {
  assert.equal(typeof value, "string");
  assert.match(value, /^[1-9][0-9]*$/);
  return BigInt(value);
}
function usdc(n) {
  return String(n / unit) + "." + String(n % unit).padStart(6, "0");
}
function percentage({ back, input }) {
  // Round only once, to hundredths of a percent, not to cents of USDC first.
  const bp = (back * 10_000n + input / 2n) / input;
  return String(bp / 100n) + "." + String(bp % 100n).padStart(2, "0") + "%";
}
const mints = new Map([
  ["Airbnb xstock", "XscSc1zjbVizEnhCzzehJ9fzztm3WRKdn9pjmriKDuN"],
  ["Airbnb ondo", "128qNYovdGv2YqayErcJgU7gDwbNVX1VuoxbtWz8ondo"],
  ["Amgen xstock", "XsgKwBMbv8LDzEYRgbKtyqsub6QB56PQVzgTGbiGaNe"],
  ["Amgen ondo", "SS6AEWhzRrxhL2cXzKKjhFt3rCzmHHGKmFyugDTondo"],
]);
assert.equal(repeat.rounds, 3);
assert.equal(repeat.at, "2026-12-14T16:10:16.274Z");
const seen = new Set();
const rows = repeat.cases.map(row => {
  const { company, issuer, size, round, mint, buy, reverse } = row;
  assert.equal(mints.get(company + " " + issuer), mint);
  assert.ok(mint && [100, 1000].includes(size) && [1, 2, 3].includes(round));
  const key = [mint, size, round].join(":");
  assert.ok(!seen.has(key), "Duplicate quote: " + key);
  seen.add(key);
  assert.equal(row.state, "TWO_WAY");
  assert.equal(buy.ok, true);
  assert.equal(reverse.ok, true);
  const routes = [buy.route, reverse.route];
  assert.ok(routes.every(label => typeof label === "string" && label.length));
  const input = BigInt(size) * unit;
  const back = raw(reverse.outAmount);
  return { company, issuer, size, round, input, back, stock: raw(buy.outAmount), routes,
    below95: back * 100n < input * 95n,
    manifest: routes.some(label => label.split("+").includes("Manifest")) };
});
assert.equal(rows.length, 24);
const stocks = rows.filter(row => row.issuer === "xstock");
const controls = rows.filter(row => row.issuer === "ondo");
const low = stocks.filter(row => row.below95);
assert.deepEqual([stocks.length, low.length, controls.length], [12, 6, 12]);
assert.ok(low.every(row => row.manifest));
assert.ok(controls.every(row => row.back * 100n > row.input * 99n));
const sample = stocks.filter(row => row.company === "Airbnb" && row.size === 1000)
  .sort((a, b) => a.round - b.round);
assert.deepEqual(sample.map(row => row.stock), [60374n, 60374n, 530229221n]);
assert.deepEqual(sample.map(row => row.back), [13n, 13n, 993755422n]);
assert.deepEqual(sample.map(percentage), ["0.00%", "0.00%", "99.38%"]);

// The released 12 company panel is a separate study, not the 24 repeats.
assert.equal(panel.run, "monday");
assert.equal(panel.rows.length, 48);
assert.equal(new Set(panel.rows.map(row => row.company)).size, 12);
assert.equal(new Set(panel.rows.map(row => row.mint)).size, 24);
assert.equal(new Set(panel.rows.map(row => row.mint + ":" + row.size_usdc)).size, 48);
for (const row of panel.rows) {
  assert.ok(!mints.has(row.company + " " + row.issuer));
  assert.ok([100, 1000].includes(row.size_usdc));
  assert.equal(row.state, "TWO_WAY");
  raw(row.buy.out_raw);
  raw(row.reverse.out_raw);
}

console.log("Jupiter V2 quotes only. No trades. One run timestamp, no timestamps per round.");
console.log("Run marker (UTC):", repeat.at);
for (const row of rows) {
  console.log("Round", row.round, row.company, row.issuer, row.size, "USDC →",
    String(row.stock), "raw token units →", usdc(row.back), "USDC", percentage(row),
    "(" + row.routes.join(" → ") + ")");
}
console.log(low.length + "/" + stocks.length, "xStock repeats below 95%; each included Manifest on at least one leg.");
console.log(controls.length + "/" + controls.length, "Ondo repeats above 99%. Selected cases do not establish cause or issuer quality.");
console.log("Separate released Monday panel:", panel.rows.length + "/48 two way quotes.");
