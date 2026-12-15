import { verifyPreviewAccess } from "./preview-access.mjs";

// Exact, fail-closed pilot. Do not consume provider quota until D1 reserves it.
export const PILOT_MINT='XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp';
export const PREVIEW_HOST='rpc-review.access-dolepee.pages.dev';
export const PUBLIC_HOST='access.dolepee.com';
const PUBLIC_DAILY=120, PUBLIC_PER_MINUTE=6;
const RESERVE=`INSERT INTO live_quote_budget (id, day, minute, day_hits, minute_hits)
SELECT ?1, ?2, ?3, 1, 1
WHERE EXISTS (SELECT 1 FROM live_quote_control WHERE id=?1 AND enabled=1)
ON CONFLICT(id) DO UPDATE SET
    day=excluded.day,
    minute=excluded.minute,
    day_hits=CASE WHEN live_quote_budget.day=excluded.day THEN live_quote_budget.day_hits+1 ELSE 1 END,
    minute_hits=CASE WHEN live_quote_budget.minute=excluded.minute THEN live_quote_budget.minute_hits+1 ELSE 1 END
WHERE (live_quote_budget.day < excluded.day OR
       (live_quote_budget.day=excluded.day AND live_quote_budget.day_hits < ?4))
  AND (live_quote_budget.minute < excluded.minute OR
       (live_quote_budget.minute=excluded.minute AND live_quote_budget.minute_hits < ?5))
RETURNING day_hits`;

function safeRpc(s){
 if(typeof s!=='string'||!/^https:\/\/solana-mainnet\.g\.alchemy\.com\/v2\/[A-Za-z0-9_-]{10,128}$/.test(s))return null;
 return s;
}

export async function liveGate(request,env,kind,at=Date.now(),fetcher=fetch){
 const mode=env.ACCESS_LIVE_QUOTE_MODE;
 if(mode!=='preview'&&mode!=='public')return {reason:'LIVE_DISABLED'};
 const u=new URL(request.url);
 if(u.protocol!=='https:'||u.host!==(mode==='preview'?PREVIEW_HOST:PUBLIC_HOST))return {reason:'LIVE_DISABLED'};
 // This first release never activates the separate two-leg asset quote endpoint.
 if(kind!=='position')return {reason:'LIVE_DISABLED'};
 const q=u.searchParams, name='units', allowed='1';
 if(q.size!==2||q.getAll('mint').length!==1||q.getAll(name).length!==1||
    q.get('mint')!==PILOT_MINT||q.get(name)!==allowed)return {reason:'LIVE_PILOT_SCOPE'};
 const rpc=safeRpc(env.ACCESS_LIVE_SOLANA_RPC), db=env.ACCESS_LIVE_QUOTE_BUDGET;
 if(!rpc||!db||typeof db.prepare!=='function'||!Number.isFinite(at))return {reason:'LIVE_NOT_READY'};
 const auth=env.ACCESS_JUPITER_AUTH, key=env.ACCESS_LIVE_JUPITER_API_KEY;
 if(auth!=='keyless'&&(auth!=='key'||typeof key!=='string'||!/^[A-Za-z0-9_.-]{12,256}$/.test(key)))return {reason:'LIVE_NOT_READY'};
 // Require a signed assertion in addition to an independently verified preview-only edge policy.
 if(mode==='preview'&&!await verifyPreviewAccess(request,env,at,fetcher))return {reason:'LIVE_DISABLED'};
 const day=mode==='preview'?'one':new Date(at).toISOString().slice(0,10);
 const minute=mode==='preview'?'one':new Date(at).toISOString().slice(0,16);
 const id=mode==='preview'?'preview-once-v1':'public-v1';
 const lim=mode==='preview'?1:PUBLIC_DAILY, perMinute=mode==='preview'?1:PUBLIC_PER_MINUTE;
 try{
  const granted=await db.prepare(RESERVE).bind(id,day,minute,lim,perMinute).first();
  if(!granted){
   const control=await db.prepare('SELECT enabled FROM live_quote_control WHERE id=?1').bind(id).first();
   return {reason:control?.enabled===1?'LIVE_BUDGET_EXHAUSTED':'LIVE_DISABLED'};
  }
 }catch{return {reason:'LIVE_NOT_READY'};}
 // Deliberately omit other project credentials and fallback gateways.
 return {provider:{SOLANA_RPC:rpc,...(auth==='key'?{JUPITER_API_KEY:key}:{})},singleQuote:true};
}
