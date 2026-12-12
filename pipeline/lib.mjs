// Shared helpers for the Access census.
// Reads COINGECKO_API_KEY from the environment. Never hard-code a key.

export const CG = "https://pro-api.coingecko.com/api/v3";
export const JUP_V1 = "https://lite-api.jup.ag/swap/v1/quote";
export const JUP_V2 = "https://lite-api.jup.ag/swap/v2/order";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const RPC = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";

const cgHeaders = () => {
  const k = process.env.COINGECKO_API_KEY;
  if (!k) throw new Error("COINGECKO_API_KEY is not set");
  return { "x-cg-pro-api-key": k };
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function cg(path, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(CG + path, { headers: cgHeaders() });
    if (res.ok) return res.json();
    if (res.status === 429) { await sleep(2500); continue; }
    return { __error: res.status };
  }
  return { __error: 429 };
}

// Jupiter V2 order. priceImpact is percentage points; priceImpactPct is a ratio.
export async function jupOrder(mint, usd, tries = 3, opts = {}) {
  const qs = new URLSearchParams({ inputMint: USDC, outputMint: mint, amount: String(usd * 1e6), swapMode: "ExactIn", ...opts });
  const url = `${JUP_V2}?${qs}`;
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url);
    const text = await res.text();
    if (res.status === 429) { await sleep(3000); continue; }
    if (!res.ok) return { ok: false, status: res.status, body: text.slice(0, 160) };
    try {
      const j = JSON.parse(text);
      if (j.error) return { ok: false, status: 200, body: String(j.error).slice(0, 120) };
      return {
        ok: true,
        impact: j.priceImpact ?? null,          // percentage points
        impactRatio: j.priceImpactPct ?? null,  // deprecated ratio form
        outAmount: j.outAmount ?? null,
        route: (j.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean).join("+"),
      };
    } catch {
      return { ok: false, status: res.status, body: "unparseable" };
    }
  }
  return { ok: false, status: 429, body: "rate limited" };
}

export async function jupQuoteV1(mint, usd, tries = 2) {
  const url = `${JUP_V1}?inputMint=${USDC}&outputMint=${mint}&amount=${usd * 1e6}&slippageBps=100`;
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url);
    if (res.status === 429) { await sleep(2500); continue; }
    if (!res.ok) return { ok: false, status: res.status };
    const j = await res.json();
    if (j.error) return { ok: false, status: 200, body: String(j.error).slice(0, 120) };
    return { ok: true, impact: j.priceImpactPct != null ? +(+(j.priceImpactPct) * 100).toFixed(4) : null, outAmount: j.outAmount };
  }
  return { ok: false, status: 429 };
}

export async function tokenSupply(mint) {
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [mint] }),
    });
    const j = await res.json();
    return j.result?.value?.uiAmountString != null ? +j.result.value.uiAmountString : null;
  } catch {
    return null;
  }
}

// Mint account owner distinguishes SPL Token from Token-2022.
export async function tokenProgram(mint) {
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed" }] }),
    });
    const j = await res.json();
    return j.result?.value?.owner ?? null;
  } catch {
    return null;
  }
}

export const SPL_TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function issuerFamily(coingeckoId) {
  const id = coingeckoId || "";
  if (id.includes("ondo")) return "Ondo";
  if (id.includes("xstock")) return "Backed (xStocks)";
  if (id.includes("dinari")) return "Dinari";
  if (id.includes("securitize")) return "Securitize";
  if (id.includes("backed")) return "Backed (xStocks)";
  if (id.includes("tokenized-stock")) return "other issuer";
  return "unknown";
}

// Classification. Kept in one place so the site and the census cannot drift.
export function classify({ v2, v1, supply, premium }) {
  if (supply === 0) return "ZERO_SUPPLY";
  const route = v2?.ok ? v2 : v1?.ok ? v1 : null;
  if (!route) {
    const errs = [v2, v1].filter((r) => r && !r.ok);
    const allRouteErrors = errs.every((r) => r.status === 404 || r.status === 400 || r.status === 422);
    return allRouteErrors ? "NO_ROUTE" : "UNKNOWN";
  }
  if (premium == null) return "UNKNOWN";
  const p = Math.abs(premium);
  if (p > 20) return "ROUTE_ANOMALOUS";
  if (p > 5) return "ROUTE_COSTLY";
  return "ROUTE_OK";
}
