import { PILOT_MINT } from "../lib/live-quote-gate.mjs";
import { verifyPreviewAccess } from "../lib/preview-access.mjs";
import { measure } from "../lib/position.mjs";
import tokens from "../lib/position-tokens.json" with {type:"json"};

const ORIGIN = "https://access-dolepee.pages.dev";
const PATH = "/api/position-private";
const PRIVATE_ID = "production-private-once-v1";
const token = tokens.find(t => t.mint === PILOT_MINT);
const RESERVE = "INSERT INTO live_quote_budget(id, consumed) SELECT ?1, 1 " +
 "WHERE EXISTS(SELECT 1 FROM live_quote_control WHERE id=?1 AND enabled=1) " +
 "ON CONFLICT(id) DO NOTHING RETURNING id";
const headers = {
 "Cache-Control":"private, no-store",
 "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
 "X-Content-Type-Options":"nosniff",
 "X-Frame-Options":"DENY",
 "X-Robots-Tag":"noindex, nofollow",
 // Preserve the Origin header for this server-rendered same-origin form POST.
 "Referrer-Policy":"same-origin",
};
const hidden = () => new Response(null,{status:404,headers});
const json = (data,status=200) => Response.json(data,{status,headers});

async function authorized(request,env,method) {
 const u = new URL(request.url);
 // Accept no canonical public host or preview alias, even if a binding is copied.
 if (u.origin!==ORIGIN || u.pathname!==PATH || u.search || request.method!==method ||
     env.ACCESS_PRIVATE_PROD_MODE!=="armed" ||
     (env.ACCESS_LIVE_QUOTE_MODE!==undefined && env.ACCESS_LIVE_QUOTE_MODE!=="off")) return null;
 const issuer=env.ACCESS_PRIVATE_PROD_ISSUER, aud=env.ACCESS_PRIVATE_PROD_AUD;
 const owner=env.ACCESS_PRIVATE_PROD_OWNER_EMAIL;
 const db=env.ACCESS_PRIVATE_PROD_BUDGET;
 const rpc=env.ACCESS_PRIVATE_PROD_SOLANA_RPC, key=env.ACCESS_PRIVATE_PROD_JUPITER_API_KEY;
 if (!token || typeof owner!=="string" || owner!==owner.toLowerCase() ||
     !/^[a-z0-9.!#$%&'*+/=?^_|~-]{1,64}@[a-z0-9.-]{3,190}$/.test(owner) ||
     typeof rpc!=="string" || !/^https:\/\/solana-mainnet\.g\.alchemy\.com\/v2\/[A-Za-z0-9_-]{10,128}$/.test(rpc) ||
     typeof key!=="string" || !/^[A-Za-z0-9_.-]{12,256}$/.test(key) ||
     !db || typeof db.prepare!=="function" ||
     (typeof aud==="string" && aud===env.ACCESS_PREVIEW_AUD)) return null;
 if (!await verifyPreviewAccess(request,{ACCESS_PREVIEW_ISSUER:issuer,ACCESS_PREVIEW_AUD:aud},Date.now(),fetch,owner)) return null;
 return {db,provider:{SOLANA_RPC:rpc,JUPITER_API_KEY:key}};
}

export async function onRequestGet({request,env={}}) {
 if (!await authorized(request,env,"GET")) return hidden();
 // Deliberately no database action or market call from GET (including prefetch).
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>Access private production check</title>'+
  '<h1>Private production quote check</h1><p>Request one unsigned sell quote for one AAPLx. '+
  'This uses the only admission even if an upstream service cannot return a quote. Nothing is signed or traded.</p>'+
  '<form method="post" action="/api/position-private"><button type="submit">Check 1 AAPLx once</button></form></html>',
  {headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
}

export async function onRequestPost({request,env={}}) {
 const site=request.headers.get("Sec-Fetch-Site");
 if (request.headers.get("Origin")!==ORIGIN || (site && site!=="same-origin")) return hidden();
 const admitted=await authorized(request,env,"POST");
 if (!admitted) return hidden();
 try {
  // A single atomic reservation, and no reset. It stays consumed on upstream failure.
  if ((await admitted.db.prepare(RESERVE).bind(PRIVATE_ID).first())?.id!==PRIVATE_ID)
   return json({state:"OFF_OR_ALREADY_USED"},409);
 } catch { return json({state:"NOT_READY"},503); }
 try {
  const q=await measure(token,"1",fetch,admitted.provider,{singleQuote:true});
  if (!q.full?.out) return json({state:"QUOTE_UNAVAILABLE",quoted:false,executed:false},502);
  return json({state:"UNSIGNED_QUOTE",mint:PILOT_MINT,units:"1",rawInput:q.full.amount,
    rawUsdc:q.full.out,usdcDecimals:6,quotedAt:q.full.at,solanaSlot:q.slot,executed:false});
 } catch { return json({state:"QUOTE_UNAVAILABLE",quoted:false,executed:false},502); }
}
