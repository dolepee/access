// Cloudflare Pages Function: GET /api/asset?mint=<mint>&size=100|1000
// Read-only Jupiter previews and public Solana supply. No client credentials.
// Returns quotes and states; never a claim of execution.

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const RPC = "https://api.mainnet-beta.solana.com";
const CJ = { "content-type": "application/json" };

const json = (body, status = 200, cache = "public, max-age=300, stale-while-revalidate=600") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });

async function jup(params) {
  const qs = new URLSearchParams({ swapMode: "ExactIn", ...params });
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`https://lite-api.jup.ag/swap/v2/order?${qs}`, { signal: AbortSignal.timeout(8000) });
    const text = await res.text();
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 2500)); continue; }
    if (!res.ok) return { ok: false, status: res.status, body: text.slice(0, 160) };
    try {
      const j = JSON.parse(text);
      if (j.inputMint !== params.inputMint || j.outputMint !== params.outputMint ||
          j.inAmount !== params.amount || j.swapMode !== "ExactIn" || !j.routePlan?.length ||
          !/^[1-9][0-9]*$/.test(j.outAmount) || j.transaction || j.errorCode)
        return { ok: false, status: 200, body: "Invalid preview" };
      if (j.error) return { ok: false, status: 200, body: String(j.error).slice(0, 160) };
      return {
        ok: true,
        outAmount: j.outAmount,
        impact: j.priceImpact ?? null,
        route: (j.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean).join("+"),
      };
    } catch {
      return { ok: false, status: res.status, body: "unparseable" };
    }
  }
  return { ok: false, status: 429, body: "rate limited" };
}

function reason(res) {
  const t = String(res?.body || "").toLowerCase();
  if (res?.status === 429 || t.includes("rate")) return "UNKNOWN_RATE_LIMIT";
  if (t.includes("market hours")) return "UNKNOWN_MARKET_HOURS";
  if (t.includes("no market maker")) return "UNKNOWN_NO_MAKER";
  if (t.includes("no route") || t.includes("could not find any route")) return "UNKNOWN_NO_QUOTE_RETURNED";
  if (t.includes("failed to get quotes")) return "UNKNOWN_NO_QUOTE_RETURNED";
  if (t.includes("unparseable")) return "UNKNOWN_OTHER";
  return "UNKNOWN_OTHER";
}

async function supply(mint) {
  const res = await fetch(RPC, {
    method: "POST", headers: CJ, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [mint] }),
  });
  const j = await res.json().catch(() => null);
  return j?.result?.value?.uiAmount ?? null;
}

export async function onRequestGet({ request }) {
  try { return await lookup(request); }
  catch { return json({ state: "UNKNOWN_OTHER", quote: null }, 200, "no-store"); }
}

async function lookup(request) {
  const url = new URL(request.url);
  const mint = url.searchParams.get("mint");
  const size = Number(url.searchParams.get("size") || 1000);
  if (!mint || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return json({ error: "invalid mint" }, 400);
  if (![100, 1000].includes(size)) return json({ error: "size must be 100 or 1000" }, 400);

  // cache per mint+size for five minutes (Cache API is absent outside Cloudflare)
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(`${url.origin}/__quote/${mint}-${size}`, { method: "GET" });
  const hit = cache ? await cache.match(key) : null;
  if (hit) return hit;

  const q = await supply(mint).catch(() => null);
  if (q === 0) {
    const body = json({ mint, size, state: "ZERO_SUPPLY", quote: null });
    if (cache) await cache.put(key, body.clone()); return body;
  }

  const buy = await jup({ inputMint: USDC, outputMint: mint, amount: String(size * 1e6) });
  if (!buy.ok) {
    const body = json({ mint, size, state: reason(buy), provider: buy.body || null, quote: null });
    if (cache) await cache.put(key, body.clone()); return body;
  }

  const reverse = await jup({ inputMint: mint, outputMint: USDC, amount: buy.outAmount });
  if (!reverse.ok) {
    const body = json({ mint, size, state: reason(reverse), provider: reverse.body || null, buy });
    if (cache) await cache.put(key, body.clone()); return body;
  }

  const back = +(Number(reverse.outAmount) / 1e6).toFixed(2);
  const body = json({
    mint, size, state: "TWO_WAY", quoted_at: new Date().toISOString(), supply_checked: q != null,
    buy: { route: buy.route, impact_pp: buy.impact },
    reverse: { route: reverse.route },
    back_usdc: back,
    return_pct: +(Number(reverse.outAmount) / (size * 10000)).toFixed(3),
    note: "Quotes only. Nothing executed.",
  }, 200);
  if (cache) await cache.put(key, body.clone());
  return body;
}

export async function onRequestPost({ request }) {
  return json({ error: "method not allowed" }, 405);
}
