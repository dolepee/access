// Re-quote the two rows that quoted a buy but almost nothing back.
// Same round-trip construction as pipeline/panel.mjs, repeated, so a single
// moment's quote cannot become a published claim.
// Usage: node scripts/requote-dead.mjs [rounds]
import { writeFileSync } from "node:fs";
import { jupOrder, USDC } from "../pipeline/lib.mjs";

const ROUNDS = Number(process.argv[2] || 3);
const GAP_MS = Number(process.env.GAP_MS || 20000);

const CASES = [
  { company: "Airbnb", issuer: "xstock", mint: "XscSc1zjbVizEnhCzzehJ9fzztm3WRKdn9pjmriKDuN", sizes: [100, 1000] },
  { company: "Amgen", issuer: "xstock", mint: "XsgKwBMbv8LDzEYRgbKtyqsub6QB56PQVzgTGbiGaNe", sizes: [100, 1000] },
  // controls: same two companies on the other issuer
  { company: "Airbnb", issuer: "ondo", mint: "128qNYovdGv2YqayErcJgU7gDwbNVX1VuoxbtWz8ondo", sizes: [100, 1000] },
  { company: "Amgen", issuer: "ondo", mint: "SS6AEWhzRrxhL2cXzKKjhFt3rCzmHHGKmFyugDTondo", sizes: [100, 1000] },
];

const sleep = (ms) => new Promise((s) => setTimeout(s, ms));

async function roundTrip(mint, size) {
  const buy = await jupOrder(mint, size);
  if (!buy.ok) return { size, state: "NO_QUOTE", buy };
  const url = `https://lite-api.jup.ag/swap/v2/order?swapMode=ExactIn&inputMint=${mint}&outputMint=${USDC}&amount=${buy.outAmount}`;
  const res = await fetch(url);
  const text = await res.text();
  let rev;
  try {
    const j = JSON.parse(text);
    rev = res.ok && !j.error
      ? { ok: true, outAmount: j.outAmount, route: (j.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean).join("+") }
      : { ok: false, status: res.status, body: String(j.error || text).slice(0, 140) };
  } catch {
    rev = { ok: false, status: res.status, body: "unparseable" };
  }
  const back = rev.ok ? +(+rev.outAmount / 1e6).toFixed(2) : null;
  return {
    size,
    state: rev.ok ? "TWO_WAY" : "ONE_WAY",
    buy: { ok: true, outAmount: buy.outAmount, route: buy.route, impact: buy.impact },
    reverse: rev,
    backUsdc: back,
    returnPct: back == null ? null : +((100 * back) / size).toFixed(3),
  };
}

const out = { at: new Date().toISOString(), rounds: ROUNDS, cases: [] };
for (let r = 1; r <= ROUNDS; r++) {
  for (const c of CASES) {
    for (const size of c.sizes) {
      const res = await roundTrip(c.mint, size);
      out.cases.push({ round: r, company: c.company, issuer: c.issuer, mint: c.mint, ...res });
      console.log(
        `r${r} ${c.company.padEnd(8)} ${c.issuer.padEnd(6)} $${String(size).padStart(4)}  ${res.state.padEnd(8)}` +
          ` back ${res.backUsdc ?? "-"} (${res.returnPct ?? "-"}%)  buy ${res.buy?.route ?? res.buy?.body ?? ""}` +
          ` rev ${res.reverse?.route ?? res.reverse?.body ?? ""}`
      );
      await sleep(1500);
    }
  }
  if (r < ROUNDS) { console.log(`-- gap ${GAP_MS} ms`); await sleep(GAP_MS); }
}
writeFileSync("evidence/panel-requote-dead.json", JSON.stringify(out, null, 1));
console.log("wrote evidence/panel-requote-dead.json");
