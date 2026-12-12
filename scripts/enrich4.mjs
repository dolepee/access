// Full token-2022 extension read: scale multiplier, live pause flag, delegates, authorities.
import { readFileSync, writeFileSync } from "node:fs";
const facts = JSON.parse(readFileSync("evidence/mint-facts.json", "utf8"));
const RPC = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";
const call = async (method, params) => {
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await res.json().catch(() => null);
  return j?.result ?? null;
};
for (const mint of Object.keys(facts)) {
  const acct = await call("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  const info = acct?.value?.data?.parsed?.info ?? {};
  const ext = info.extensions ?? [];
  const find = (n) => ext.find((e) => String(e.extension).toLowerCase().includes(n))?.state ?? null;
  const scale = find("scaleduiamount") || find("scaled");
  const pause = find("pausable");
  const delegate = find("permanentdelegate");
  const hook = find("transferhook");
  const mult = scale?.multiplier != null ? Number(scale.multiplier) : null;
  facts[mint] = {
    ...facts[mint],
    mint_authority: info.mintAuthority ?? null,
    freeze_authority: info.freezeAuthority ?? null,
    permanent_delegate: delegate?.delegate ?? null,
    transfer_hook_program: hook?.programId ?? null,
    multiplier: mult,
    new_multiplier: scale?.newMultiplier != null ? Number(scale.newMultiplier) : null,
    scaled_effective: mult != null && mult !== 1,
    paused: pause ? Boolean(pause.paused) : null,
    extensions: ext.map((e) => e.extension),
    extensions_checked_at: new Date().toISOString(),
  };
  await new Promise((r) => setTimeout(r, 100));
}
writeFileSync("evidence/mint-facts.json", JSON.stringify(facts, null, 1));

const byAuthority = {};
for (const [mint, f] of Object.entries(facts)) {
  const k = f.mint_authority || "none";
  (byAuthority[k] ||= []).push(mint);
}
console.log("mint-authority clusters:");
for (const [k, v] of Object.entries(byAuthority)) console.log(`  ${k.slice(0, 12)}… ${v.length} mints`);
console.log("paused:", Object.values(facts).filter((f) => f.paused === true).length,
  "| multiplier != 1:", Object.values(facts).filter((f) => f.scaled_effective).length);
