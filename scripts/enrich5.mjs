// Robust pass: decimals, supply, program, authorities, extensions, multiplier — per panel mint.
import { readFileSync, writeFileSync } from "node:fs";
const facts = JSON.parse(readFileSync("evidence/mint-facts.json", "utf8"));
const RPC = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";
const call = async (method, params, tries = 3) => {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const j = await res.json().catch(() => null);
    if (j?.result) return j.result;
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
};
let fixed = 0;
for (const mint of Object.keys(facts)) {
  const acct = await call("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  const sup = await call("getTokenSupply", [mint]);
  const info = acct?.value?.data?.parsed?.info ?? {};
  const ext = info.extensions ?? [];
  const find = (n) => ext.find((e) => String(e.extension).toLowerCase().includes(n))?.state ?? null;
  const scale = find("scaleduiamount");
  const pause = find("pausable");
  const mult = scale?.multiplier != null ? Number(scale.multiplier) : null;
  const before = JSON.stringify(facts[mint]);
  facts[mint] = {
    ...facts[mint],
    decimals: sup?.value?.decimals ?? info.decimals ?? facts[mint].decimals ?? null,
    supply_ui: sup?.value?.uiAmount ?? facts[mint].supply_ui ?? null,
    program: acct?.value?.owner ?? facts[mint].program ?? null,
    token_2022: acct?.value?.owner === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    mint_authority: info.mintAuthority ?? facts[mint].mint_authority ?? null,
    freeze_authority: info.freezeAuthority ?? facts[mint].freeze_authority ?? null,
    multiplier: mult,
    new_multiplier: scale?.newMultiplier != null ? Number(scale.newMultiplier) : null,
    scaled_effective: mult != null && mult !== 1,
    paused: pause ? Boolean(pause.paused) : facts[mint].paused ?? null,
    extensions: ext.map((e) => e.extension),
    extensions_checked_at: new Date().toISOString(),
  };
  if (JSON.stringify(facts[mint]) !== before) fixed++;
  await new Promise((r) => setTimeout(r, 120));
}
writeFileSync("evidence/mint-facts.json", JSON.stringify(facts, null, 1));
const vals = Object.values(facts);
console.log(`updated ${fixed}/${vals.length}`);
console.log("missing decimals:", vals.filter((f) => f.decimals == null).length,
  "| missing supply:", vals.filter((f) => f.supply_ui == null).length,
  "| token2022:", vals.filter((f) => f.token_2022).length,
  "| multiplier!=1:", vals.filter((f) => f.scaled_effective).length);
