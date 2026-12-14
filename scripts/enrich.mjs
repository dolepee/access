// Onchain and market facts for every panel mint.
// Usage: ENRICH_OUT=evidence/mint-facts-new.json COINGECKO_API_KEY=... node scripts/enrich.mjs
// Requires a new output path; never overwrite the pinned archive.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {effectiveTimestamp} from "./scaled-display.mjs";

const output=process.env.ENRICH_OUT;
if(!output||existsSync(output))throw new Error("ENRICH_OUT must name a new capture file");
const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) throw new Error("COINGECKO_API_KEY is not set");
const H = { "x-cg-pro-api-key": KEY };
const CG = "https://pro-api.coingecko.com/api/v3";
const RPC = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";

const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
const mints = [...new Set(panel.rows.map((r) => r.mint))];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(method, params, tries = 5) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const j = await res.json().catch(() => ({}));
    if (j?.result) return j.result;
    await sleep(1200 * (i + 1));
  }
  return null;
}

async function cg(path, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(CG + path, { headers: H });
    if (res.ok) return res.json();
    if (res.status === 429) { await sleep(2500); continue; }
    return null;
  }
  return null;
}

const facts = {};
for (const mint of mints) {
  const acct = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "finalized" }]);
  const observedAt = new Date().toISOString();
  const sup = await rpc("getTokenSupply", [mint, {commitment:"finalized"}]);
  const info = acct?.value?.data?.parsed?.info ?? {};
  const ext = info.extensions ?? [];
  const find = (n) => ext.find((e) => String(e.extension ?? "").toLowerCase().includes(n))?.state ?? null;
  const scale = find("scaleduiamount");
  const pause = find("pausable");
  const hook = find("transferhook");
  const delegated = find("permanentdelegate");
  const mult = scale?.multiplier != null ? String(scale.multiplier) : null;

  // exact pool count, capped at ten pages and labelled when capped
  let page = 1, pools = 0, deepest = 0, capped = false;
  while (page <= 10) {
    const j = await cg(`/onchain/networks/solana/tokens/${mint}/pools?page=${page}`);
    const rows = j?.data ?? [];
    pools += rows.length;
    for (const p of rows) deepest = Math.max(deepest, +(p.attributes?.reserve_in_usd ?? 0));
    if (rows.length < 20) break;
    page++;
    if (page > 10) capped = true;
    await sleep(650);
  }

  facts[mint] = {
    decimals: sup?.value?.decimals ?? info.decimals ?? null,
    supply_ui: sup?.value?.uiAmount ?? null,
    supply_raw: info.supply ?? null,
    mint_observed_slot: acct?.context?.slot ?? null,
    mint_observed_at: observedAt,
    quote_display_schedule_scope: "configuration captured at observation time, not full chain history",
    program: acct?.value?.owner ?? null,
    token_2022: acct?.value?.owner === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    mint_authority: info.mintAuthority ?? null,
    freeze_authority: info.freezeAuthority ?? null,
    permanent_delegate: delegated?.delegate ?? null,
    transfer_hook_program: hook?.programId ?? null,
    multiplier: mult,
    new_multiplier: scale?.newMultiplier != null ? String(scale.newMultiplier) : null,
    new_multiplier_effective_timestamp: effectiveTimestamp(scale?.newMultiplierEffectiveTimestamp),
    scaled_ui_configured: scale!=null,
    paused: pause ? Boolean(pause.paused) : null,
    extensions: ext.map((e) => e.extension),
    pools_exact: pools,
    pools_capped: capped,
    deepest_reserve_usd: Math.round(deepest),
    reference_price_usd: null,
    checked_at: new Date().toISOString(),
  };
  await sleep(700);
}

const prices = await cg(`/simple/token_price/solana?contract_addresses=${mints.join(",")}&vs_currencies=usd`);
for (const mint of mints) {
  facts[mint].reference_price_usd = prices?.[mint]?.usd ?? null;
  facts[mint].priced_at = new Date().toISOString();
}

writeFileSync(output, JSON.stringify(facts, null, 1), {flag:"wx"});
const vals = Object.values(facts);
console.log(
  `mints ${vals.length} · decimals missing ${vals.filter((f) => f.decimals == null).length} · ` +
  `scaled configured ${vals.filter((f) => f.scaled_ui_configured).length} · paused ${vals.filter((f) => f.paused).length} · ` +
  `priced ${vals.filter((f) => f.reference_price_usd != null).length}`
);
