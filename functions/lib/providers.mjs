// Server only. Endpoints and secrets never originate in the request or enter replies.
const SOLANA_PUBLIC = "https://api.mainnet-beta.solana.com/";
const JUPITER_ORDER = "https://api.jup.ag/swap/v2/order";
const JUPITER_LITE = "https://lite-api.jup.ag/swap/v2/order";
const RPC_METHODS = new Set(["getAccountInfo","getTokenSupply"]);

const unavailable = code => { throw new Error(code); };
function rpcEndpoint(value){
 if(value==null||value==="")return null;
 try{
  const url=new URL(value);
  if(url.protocol!=="https:"||url.username||url.password||url.hash)unavailable("RPC_CONFIGURATION");
  return url.href;
 }catch{unavailable("RPC_CONFIGURATION");}
}

export async function readSolana(method,params,env={},fetcher=fetch){
 if(!RPC_METHODS.has(method))throw Error("Unsupported Solana method");
 const configured=rpcEndpoint(env.SOLANA_RPC);
 const redundant=rpcEndpoint(env.SOLANA_RPC_FALLBACK);
 // Do not silently use a different provider unless the operator configured it.
 const candidates=[...new Set([configured??SOLANA_PUBLIC,redundant].filter(Boolean))];
 // Compatible with Pages runtimes without fetch_redirect_error. Never follow a provider Location.
 const init={method:"POST",headers:{"Content-Type":"application/json"},redirect:"manual",
  body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})};
 for(const endpoint of candidates){
  let response;
  try{response=await fetcher(endpoint,{...init,signal:AbortSignal.timeout(4800)});}
  catch{continue;}
  // Do not evade provider denial or throttling by moving the request elsewhere.
  if(response.status===429)unavailable("RPC_RATE_LIMIT");
  if(response.status===401||response.status===403)unavailable("RPC_ACCESS_DENIED");
  if(response.status>=500)continue;
  if(!response.ok)unavailable("RPC_UNAVAILABLE");
  let j;
  try{j=await response.json();}catch{continue;}
  if(j?.error?.code===429||j?.error?.code===-32429)unavailable("RPC_RATE_LIMIT");
  if(j?.error)unavailable("RPC_UNAVAILABLE");
  if(!j?.result||!Object.hasOwn(j.result,"value")||!Number.isSafeInteger(j.result.context?.slot))continue;
  return j.result;
 }
 unavailable("RPC_UNAVAILABLE");
}

export function requestQuote(params,env={},fetcher=fetch,{legacyKeyless=false}={}){
 const key=typeof env.JUPITER_API_KEY==="string"?env.JUPITER_API_KEY.trim():"";
 const headers={Accept:"application/json"};
 if(key)headers["x-api-key"]=key;
 const endpoint=legacyKeyless&&!key?JUPITER_LITE:JUPITER_ORDER;
 return fetcher(endpoint+"?"+new URLSearchParams(params),{headers,redirect:"manual",signal:AbortSignal.timeout(8000)});
}
