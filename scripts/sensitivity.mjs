// Sensitivity analysis: the same recorded buys under the strict rule and the multi-hop rule.
// Reads the stored projections in evidence/flow/routes.json, so it needs no network and
// cannot drift from the transactions that were classified.
import { readFileSync, writeFileSync } from "node:fs";
import "../web-src/assets/trace.js";

const HP = "CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g";
const routes = JSON.parse(readFileSync("evidence/flow/routes.json", "utf8"));

const tally = (rule) => {
  const out = { buys: 0, routed: 0, retained: 0, unresolved: 0, usdc: 0, routedUsdc: 0, hpUsdc: 0 };
  for (const { r, projection } of routes) {
    if (r.window !== "FULL") continue;
    const res = rule(r, projection);
    const usdc = Number(r.fromAmount || 0);
    out.buys++;
    out.usdc += usdc;
    if (res.state === "PASS_THROUGH") {
      out.routed++;
      out.routedUsdc += usdc;
      if (res.traced?.mint === HP) out.hpUsdc += usdc;
    } else if (res.state === "RETAINED") out.retained++;
    else out.unresolved++;
  }
  out.usdc = +out.usdc.toFixed(6);
  out.routedUsdc = +out.routedUsdc.toFixed(6);
  out.hpUsdc = +out.hpUsdc.toFixed(6);
  out.share = +(100 * out.routedUsdc / out.usdc).toFixed(2);
  out.hpShare = +(100 * out.hpUsdc / out.usdc).toFixed(2);
  return out;
};

const strict = tally(accessTrace.classify);
const multiHop = tally(accessTrace.classifyMultiHop);

if (strict.buys !== 125) throw new Error(`expected 125 buys, got ${strict.buys}`);
if (strict.routed + strict.retained + strict.unresolved !== strict.buys) throw new Error("strict counts do not add up");
if (multiHop.routed + multiHop.retained + multiHop.unresolved !== multiHop.buys) throw new Error("multi-hop counts do not add up");

const out = {
  generated_at: new Date().toISOString(),
  sample: "125 buys, TSLAx/USDC 8aDaBQk…, 03:12–11:05 UTC 13 Dec 2026",
  primary: { rule: "strict transfer matching", ...strict },
  sensitivity: { rule: "multi-hop matching, one raw unit of dust tolerance", ...multiHop },
  note: "The published figure uses strict matching. Multi-hop is shown so a reader can see how the answer moves when the assumption is relaxed.",
};
writeFileSync("evidence/flow/sensitivity.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ strict: strict.share, multiHop: multiHop.share, hp: strict.hpShare, counts: [strict.routed, strict.retained, strict.unresolved, multiHop.routed, multiHop.retained, multiHop.unresolved] }));
