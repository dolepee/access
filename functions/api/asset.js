// Cloudflare Pages Function: GET /api/asset?mint=<mint>&size=100|1000
// Read-only Jupiter previews and public Solana supply. No client credentials.
// Returns quotes and states; never a claim of execution.

import {readSolana,requestQuote} from "../lib/providers.mjs";
import {liveGate} from "../lib/live-quote-gate.mjs";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const json = (body, status = 200, cache = "public, max-age=300, stale-while-revalidate=600") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });

async function jup(params, env, legacyKeyless) {
  const res = await requestQuote({ swapMode: "ExactIn", ...params }, env, fetch, {legacyKeyless});
  // A denied or throttled request is final; never alternate provider/hostname or retry it.
  if (res.status === 429 || res.status === 401 || res.status === 403) return {ok:false,status:res.status};
  const j = await res.json().catch(() => null);
  if (!res.ok || !j || j.errorCode || j.error)
    return {ok:false,status:res.status,body:String(j?.error??j?.errorMessage??"").slice(0,160)};
  if (j.inputMint !== params.inputMint || j.outputMint !== params.outputMint ||
      j.inAmount !== params.amount || j.swapMode !== "ExactIn" || !j.routePlan?.length ||
      !/^[1-9][0-9]*$/.test(j.outAmount) || j.taker || j.transaction)
    return {ok:false,status:res.status};
  return {ok:true,outAmount:j.outAmount,impact:j.priceImpact??null,
    route:j.routePlan.map(r=>r.swapInfo?.label).filter(Boolean).join("+")};
}

function reason(res) {
  const t = String(res?.body || "").toLowerCase();
  if (res?.status === 401 || res?.status === 403) return "UNKNOWN_PROVIDER_ACCESS";
  if (res?.status === 429 || t.includes("rate")) return "UNKNOWN_RATE_LIMIT";
  if (t.includes("market hours")) return "UNKNOWN_MARKET_HOURS";
  if (t.includes("no market maker")) return "UNKNOWN_NO_MAKER";
  if (t.includes("no route") || t.includes("could not find any route")) return "UNKNOWN_NO_QUOTE_RETURNED";
  if (t.includes("failed to get quotes")) return "UNKNOWN_NO_QUOTE_RETURNED";
  if (t.includes("unparseable")) return "UNKNOWN_OTHER";
  return "UNKNOWN_OTHER";
}

async function supply(mint,env) {
  try {
    const {value}=await readSolana("getTokenSupply",[mint,{commitment:"confirmed"}],env);
    return /^\d+$/.test(value?.amount)?{raw:BigInt(value.amount),state:"VERIFIED"}:{raw:null,state:"UNAVAILABLE"};
  } catch(error) {
    return {raw:null,state:error.message==="RPC_RATE_LIMIT"?"RATE_LIMIT":error.message==="RPC_ACCESS_DENIED"?"ACCESS_DENIED":"UNAVAILABLE"};
  }
}

export async function onRequestGet({ request,env={} }) {
  try {
    const gate=await liveGate(request,env,"asset");
    if(!gate.provider)return json({state:gate.reason,supply_checked:false,quote:null},200,"no-store");
    return await quoteAsset(request,gate.provider,{verifiedSupply:true,legacyKeyless:false});
  }
  catch { return json({ state:"UNKNOWN_OTHER", quote:null },200,"no-store"); }
}

export async function quoteAsset(request,env,{verifiedSupply=false,legacyKeyless=true}={}) {
  const url = new URL(request.url);
  const mint = url.searchParams.get("mint");
  const size = Number(url.searchParams.get("size") || 1000);
  if (!mint || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return json({ error: "invalid mint" }, 400);
  if (![100, 1000].includes(size)) return json({ error: "size must be 100 or 1000" }, 400);

  // cache per mint+size for five minutes (Cache API is absent outside Cloudflare)
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(`${url.origin}/__quote/${verifiedSupply?"guarded-":""}${mint}-${size}`, { method: "GET" });
  const hit = cache ? await cache.match(key) : null;
  if (hit) return hit;

  const q = await supply(mint,env);
  if (verifiedSupply && q.raw === null) return json({mint,size,state:"UNKNOWN_SUPPLY",supply_checked:false,supply_status:q.state,quote:null},200,"no-store");
  if (q.raw === 0n) {
    const body = json({ mint, size, state: "ZERO_SUPPLY", supply_checked:true, supply_status:q.state, quote:null });
    if (cache) await cache.put(key, body.clone()); return body;
  }

  const buy = await jup({ inputMint: USDC, outputMint: mint, amount: String(size * 1e6) },env,legacyKeyless);
  if (!buy.ok) {
    const body = json({ mint, size, state: reason(buy), supply_checked:q.raw!==null, supply_status:q.state, quote:null });
    if (cache) await cache.put(key, body.clone()); return body;
  }

  const reverse = await jup({ inputMint: mint, outputMint: USDC, amount: buy.outAmount },env,legacyKeyless);
  if (!reverse.ok) {
    const body = json({ mint, size, state: reason(reverse), supply_checked:q.raw!==null, supply_status:q.state, buy });
    if (cache) await cache.put(key, body.clone()); return body;
  }

  const back = +(Number(reverse.outAmount) / 1e6).toFixed(2);
  const body = json({
    mint, size, state: "TWO_WAY", quoted_at: new Date().toISOString(), supply_checked:q.raw!==null, supply_status:q.state,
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
