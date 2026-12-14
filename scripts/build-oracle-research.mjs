import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {oracleDataset} from "./oracle-research-data.mjs";
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[m]);
const time=s=>s.replace("T"," ").replace("Z"," UTC");
const usd=n=>Number(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" USDC";
const micro=s=>{const u=s.padStart(7,"0");return u.slice(0,-6)+"."+u.slice(-6);};
export function buildOracleResearch({out,head,foot,build}){
 const p=oracleDataset(),n=p.coverage,e=p.example,q=e.quote,t=e.trade;
 const fields={
  TIMELINE:p.timeline.map(r=>'<tr><th scope="row"><a href="'+esc(r.source)+'">'+esc(r.title)+'</a></th><td><time datetime="'+esc(r.timeUtc)+'">'+esc(time(r.timeUtc))+'</time><br><small>'+esc(r.timeKind)+'</small></td><td>'+r.returnedPct.toFixed(r.backUsdc==null?2:3)+'%</td><td>'+(r.backUsdc==null?"Raw proceeds not saved":esc(usd(r.backUsdc)))+"</td></tr>").join(""),
  QUOTE_TIME:esc(time(q.timeUtc)),QUOTE_IN:esc(q.inputRaw),QUOTE_OUT:micro(q.outputRaw),
  TX_LINK:esc(t.explorerUrl),TX_TIME:esc(time(t.timeUtc)),TX_IN:esc(t.inputRaw),TX_OUT:micro(t.outputRaw),
  POOL_LINK:"https://www.geckoterminal.com/solana/pools/"+esc(q.pool),
  ATTEMPTS:n.attempted,QUOTE_COUNT:n.unsignedExactIn,DIRECT:n.addressedSingleLeg,SAME_MARKET:n.samePoolAndDirection,MATCHES:n.fullyMatched,
  JUPITER:esc(p.sources.jupiter),SOLANA:esc(p.sources.solana),COINGECKO:esc(p.sources.coingecko)
 };
 const page=readFileSync("web-src/oracle-research.html","utf8").replace(/\{\{([A-Z_]+)\}\}/g,(_,k)=>{
  if(!Object.hasOwn(fields,k))throw Error("Unknown Oracle template field "+k);return fields[k];
 });
 mkdirSync(out+"/research",{recursive:true});
 writeFileSync(out+"/research/index.html",head("Oracle Quote Audit","../").replace("</head>",'<meta name="robots" content="noindex"></head>')+page+'<script id="oracle-research-data" type="application/json">'+JSON.stringify(p).replace(/</g,"\\u003c")+'</script><script src="/assets/oracle-research.js?v='+esc(build)+'" defer></script>'+foot("../"));
 writeFileSync(out+"/research/oracle-quote-coverage.json",readFileSync(p.packetPath));
}
