// Check any Solana pool: what share of buy volume is routed onward in the same transaction?
// Usage: node scripts/flow-check-any.mjs <poolAddress> [hours=8]
import { readFileSync, writeFileSync } from "node:fs";

const POOL = process.argv[2];
if (!POOL || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(POOL)) { console.error("usage: node scripts/flow-check-any.mjs <poolAddress> [hours]"); process.exit(1); }
const HOURS = Number(process.argv[3] || 8);
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const GT = "https://api.geckoterminal.com/api/v2";
const H = {};
const RPC = process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com";

const res = await fetch(`${GT}/networks/solana/pools/${POOL}/trades?trade_volume_in_usd_greater_than=0`, { headers: H });
if (!res.ok) { console.error("trades http", res.status); process.exit(1); }
const j = await res.json();
const trades = (j?.data || []).map((t) => t.attributes || {});
const cutoff = Date.now() - HOURS * 3600_000;
const buys = trades.filter((t) => t.kind === "buy" && Date.parse(t.block_timestamp) >= cutoff);
const stock = buys[0]?.from_token_address === USDC ? buys[0]?.to_token_address : null;
// from/to as returned are pool-side; normalise by checking which side is USDC
const stockMint = buys.find((b) => b.to_token_address === USDC)?.from_token_address || stock;
if (!stockMint) { console.error("could not infer the stock mint from the feed"); process.exit(1); }

let id = 0;
const tx = async (sig) => {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" }] }) });
    if (r.status === 429) { await new Promise((s) => setTimeout(s, 1500)); continue; }
    const k = await r.json();
    return k.result || null;
  }
  return null;
};
await import('../web-src/assets/trace.js');
if(buys.some(b=>b.from_token_address!==USDC))throw Error('Choose a pool where buys spend USDC');
const rows=[];
for(const b of buys.slice(0,20)){
 const r={pool:POOL,sig:b.tx_hash,slot:b.block_number,from:b.from_token_address,to:b.to_token_address,fromAmount:b.from_token_amount,toAmount:b.to_token_amount};
 const t=buys.filter(x=>x.tx_hash===r.sig).length===1?await tx(r.sig):null;
 rows.push({...r,...accessTrace.classify(r,accessTrace.project(t,r.sig))});
}
const sum=arr=>arr.reduce((acc,r)=>acc+Math.round(+r.fromAmount*1e6),0)/1e6;
const ok=rows.filter(r=>r.traced);
console.log(JSON.stringify({pool:POOL,hours:HOURS,returned:buys.length,sampled:rows.length,usdc:sum(rows),passUsdc:sum(ok),unresolved:rows.length-ok.length,rows},null,2));
