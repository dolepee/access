// Onchain facts for every panel mint: decimals, supply, token program, scaled-amount config.
// Read-only RPC. Writes evidence/mint-facts.json.
import { readFileSync, writeFileSync } from "node:fs";

const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const mints = [...new Set(panel.rows.map((r) => r.mint))];
const RPC = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";

const call = async (method, params) => {
  const res = await fetch(RPC, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await res.json().catch(() => null);
  return j?.result ?? null;
};

const facts = {};
for (const mint of mints) {
  const sup = await call("getTokenSupply", [mint]);
  const acct = await call("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  const info = acct?.value?.data?.parsed?.info ?? {};
  const extensions = info.extensions ?? [];
  const scaled = extensions.find((e) => String(e.extension).toLowerCase().includes("scaled"));
  facts[mint] = {
    decimals: sup?.value?.decimals ?? info.decimals ?? null,
    supply_ui: sup?.value?.uiAmount ?? null,
    program: acct?.value?.owner ?? null,
    token_2022: acct?.value?.owner === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    mint_authority: info.mintAuthority ?? null,
    paused: Boolean(info.extensions?.some?.((e) => String(e.extension).toLowerCase().includes("pausable"))),
    scaled_multiplier: scaled ? JSON.stringify(scaled.state ?? scaled).slice(0, 120) : null,
    checked_at: new Date().toISOString(),
  };
  await new Promise((r) => setTimeout(r, 120));
}
writeFileSync("evidence/mint-facts.json", JSON.stringify(facts, null, 1));
console.log(`facts for ${Object.keys(facts).length} mints; token-2022: ${Object.values(facts).filter((f) => f.token_2022).length}; scaled: ${Object.values(facts).filter((f) => f.scaled_multiplier).length}`);
