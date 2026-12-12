// One-command check: node pipeline/check.mjs <company> [size]
// Runs the round trip for one company at one size and prints what the provider said.
import { readFileSync } from "node:fs";
import { jupOrder, USDC } from "./lib.mjs";

const [companyArg, sizeArg] = process.argv.slice(2);
if (!companyArg) {
  console.error("usage: node pipeline/check.mjs <company> [size=1000]");
  process.exit(1);
}
const size = Number(sizeArg || 1000);
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const rows = panel.rows.filter(
  (r) => r.company.toLowerCase() === companyArg.toLowerCase() && r.size_usdc === Number(process.env.BASELINE_SIZE || 1000)
);

if (!rows.length) {
  const names = [...new Set(panel.rows.map((r) => r.company))].sort().join(", ");
  console.error(`no panel rows for "${companyArg}". Panel: ${names}`);
  process.exit(1);
}

for (const row of rows) {
  const buy = await jupOrder(row.mint, size);
  console.log(`\n${row.company} · ${row.issuer} · ${row.symbol} · ${size.toLocaleString()} USDC in`);
  console.log(`  mint     ${row.mint}`);
  console.log(`  recorded ${row.return_pct == null ? row.state : row.return_pct + "%"} at ${row.quoted_at}`);
  if (!buy.ok) {
    console.log(`  now      no buy quote: ${buy.body || buy.status}`);
    continue;
  }
  console.log(`  buy      ${buy.outAmount} raw units via ${buy.route}`);
  const url = `https://lite-api.jup.ag/swap/v2/order?swapMode=ExactIn&inputMint=${row.mint}&outputMint=${USDC}&amount=${buy.outAmount}`;
  const res = await fetch(url);
  const body = await res.text();
  let exit = null;
  try { exit = JSON.parse(body); } catch {}
  if (!res.ok || exit?.error) {
    console.log(`  exit     no quote: ${String(exit?.error || body).slice(0, 120)}`);
    continue;
  }
  const back = Number(exit.outAmount) / 1e6;
  console.log(`  exit     ${exit.outAmount} raw units via ${(exit.routePlan || []).map((x) => x.swapInfo?.label).join("+")}`);
  console.log(`  back     ${back.toFixed(2)} USDC — ${((100 * back) / size).toFixed(2)}% of the ticket`);
  await new Promise((r) => setTimeout(r, 700));
}
console.log("\nQuotes only. Nothing executed.");
