import fs from "node:fs";
import {copyClaimArchives} from "./claim-archive.mjs";
import {APPLE_STUDY} from "../claim-evidence/apple-walkthrough.mjs";
import {retainImmutableHistory,currentAssetURL} from "./immutable-assets.mjs";
import { navigationCSS, primaryNavigation, researchNavigation } from "./site-navigation.cjs";
import {createHash} from "node:crypto";
import {scopeComparison,summarize,TICKERS,SCOPES,WINDOWS,toMicro} from "../web-src/assets/claim.mjs";
const sha="f7d645b86785cb84a8fd38a8510360fb8e7b087f";
const repo="https://github.com/dolepee/access/blob/"+sha+"/";
const input="evidence/flow/classification.json";
const read=(p)=>fs.readFileSync(p,"utf8");
const original=read(input);
const signature=JSON.parse(original);
const pins=JSON.parse(read("evidence/flow/prereg-pools.json"));
const ledger=read("evidence/flow/raw/index.jsonl");
const rpc=read("evidence/flow/raw-rpc/index.jsonl");
const sourceHash=createHash("sha256").update(original).digest("hex");
const ledgerHash=createHash("sha256").update(ledger).digest("hex");
const settingsHash=createHash("sha256").update(JSON.stringify(WINDOWS)).digest("hex");
const sources={base:sha,classified:repo+input,raw:repo+"evidence/flow/raw/index.jsonl",rpc:repo+"evidence/flow/raw-rpc/index.jsonl",
 policy:repo+"docs/PREREGISTRATION-AMENDMENT-1.md",definitions:repo+"docs/PREREGISTRATION-AMENDMENT-2.md",
 priorClassifier:"https://github.com/dolepee/access/blob/0f9225f8287b678d78ebe16c4abc582e997d7f62/web-src/assets/trace.js#L35-L54",
 releaseMerge:"https://github.com/dolepee/access/commit/f6cc779428f5ec54eff7c74bb9a51aac149f092b",
 finalDocumentation:"https://github.com/dolepee/access/commit/ef15223a81b1ee467d7ee7f5bfcf49275f9483b3",
 windowLock:"https://github.com/dolepee/access/commit/92ff49eeac926f82cfbe608979b66b0094e626e9",
 classifier:repo+"web-src/assets/trace.js",flow:repo+"FLOW.md",rawSha256:ledgerHash,classifiedSha256:sourceHash,
 pins:repo+"evidence/flow/prereg-pools.json",sunday:repo+"evidence/flow/routes.json"};
const proofPath="claim-evidence/apple-proof.json";
const proofInput=fs.existsSync(proofPath)?read(proofPath):null;
const apple=proofInput?JSON.parse(proofInput):null;
const appleHash=proofInput?createHash("sha256").update(proofInput).digest("hex"):null;
const stressPath="claim-evidence/tsla-definition-proof.json";
const stressInput=fs.existsSync(stressPath)?read(stressPath):null;
const stress=stressInput?JSON.parse(stressInput):null;
const stressHash=stressInput?createHash("sha256").update(stressInput).digest("hex"):null;
const snapshot="monday-v1-"+sourceHash.slice(0,12)+"-"+settingsHash.slice(0,6)+(appleHash?"-"+appleHash.slice(0,8):"")+(stressHash?"-"+stressHash.slice(0,8):"");
const USDC="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const fingerprint=r=>[r.window,r.pool,r.sig,r.slot,r.ts,r.from,r.to,r.fromAmount,r.toAmount].join("|");
const truth=new Map();
const raw=ledger.trim().split("\n").map(l=>JSON.parse(l));
const chainRows=rpc.trim().split("\n").map(l=>JSON.parse(l));
for(const r of raw) if(r.side==="buy") truth.set(fingerprint(r),(truth.get(fingerprint(r))??0)+1);
const chosen=signature.rows.map((r,index)=>({...r,index})).filter(r=>Object.hasOwn(WINDOWS,r.window)&&r.side==="buy");
let nout=0;
const selected=new Map();
const pools=Object.fromEntries(TICKERS.map(k=>[k,{ label:pins.pools[k].chosen.name.split(" / ")[0], address:pins.pools[k].chosen.address, mint:pins.pools[k].mint, primary:["tslax","nvdax"].includes(k) }]));
for(const row of chosen){
 const here=WINDOWS[row.window], p=pools[row.ticker], t=Date.parse(row.ts), key=fingerprint(row);
 if(!p||row.pool!==p.address||row.from!==USDC||row.to!==p.mint||!Number.isFinite(t)||t<Date.parse(here.start)||t>=Date.parse(here.end))throw Error("Row violates pinned identity/window");
 if(!truth.get(key))throw Error("Missing original feed row "+row.sig);
 truth.set(key,truth.get(key)-1);
 const amount=toMicro(row.fromAmount);
 if(amount<=0n||!["PASS_THROUGH","RETAINED","UNRESOLVED"].includes(row.state))throw Error("Unknown record amount or label");
 selected.set(row.index,{...row,amount});
 nout++;
}
if(nout!==2557||[...truth.values()].some(Boolean))throw Error("Monday feed/classification count changed; review snapshot");
const rows=[...selected.values()];
const subset=(k,win)=>rows.filter(r=>r.window===win&&k.includes(r.ticker));
const byPool={};
const scopes={};
const proof={};
function emitted(list,w,keys){
 const timing=list.map(x=>x.ts).sort();
 const observed=list.length;
 return {...summarize(list), status: observed?"OBSERVED":"NO_OBSERVED_TRADES", first:timing[0]??null,last:timing.at(-1)??null,
   coverage:Object.fromEntries(keys.map(k=>{
    const fromFeed=list.filter(r=>r.ticker===k).length;
    const fromRpc=chainRows.filter(r=>r.ticker===k&&r.window===w&&r.side==="buy").length;
    return [k,{feedBuys:fromFeed,rpcBuys:fromRpc}];
   }))};
}
function selectExamples(list,poolOnlyExplore){
 if(!list.length)return [];
 const rich=[...list].sort((a,b)=>a.amount>b.amount?-1:a.amount<b.amount?1:a.sig.localeCompare(b.sig));
 const states=["PASS_THROUGH","UNRESOLVED","RETAINED"];
 const picks=[];
 for(const st of states){
   const run=rich.filter(x=>x.state===st);
   const n=poolOnlyExplore&&st==="PASS_THROUGH"?Math.min(12,run.length):Math.min(2,run.length);
   picks.push(...run.slice(0,n));
 }
 return picks.map(r=>{
  const id=r.ticker+"-"+r.window+"-"+r.index;
  if(!proof[id]){
   const onward=r.state==="PASS_THROUGH"?r.traced:null;
   proof[id]={ id,ticker:r.ticker,window:r.window,sig:r.sig,slot:r.slot,ts:r.ts,pool:r.pool,mint:r.to,
    inputMicroUsdc:String(r.amount),stockAmount:r.toAmount,state:r.state,
    trace:onward?{destinationMint:onward.mint,vaultOwner:onward.owner,receivedRaw:onward.rawIn,vaultRaw:onward.rawToVault}:null,
    sourceExplorer:"https://explorer.solana.com/tx/"+r.sig,
    chart:"https://www.geckoterminal.com/solana/pools/"+r.pool,
    recorded:"/flow/check/?pool="+r.ticker+"&window="+r.window};
  }
  return id;
 });
}
for(const [name,keys] of Object.entries(SCOPES)){
 const title=keys.length===1?pools[name].label:name==="primary"?"TSLAx and NVDAx (primary)":name==="observed_all"?"All four sampled pools (exploratory)":"Three sampled pools without Apple";
 scopes[name]={title,keys,primary:name==="primary"||["tslax","nvdax"].includes(name),windows:{}};
 if(keys.length===1)byPool[name]={};
 for(const w of Object.keys(WINDOWS)){
  const ls=subset(keys,w);
  const summary=emitted(ls,w,keys);
  const receipts=selectExamples(ls,name==="aaplx"&&w==="A");
  const s={...summary,receiptIds:receipts};
  scopes[name].windows[w]=s;
  if(keys.length===1)byPool[name][w]=s;
 }
}
const inputs={schemaVersion:1,snapshot,generatedFrom:signature.generated_at,sources,pools,windows:WINDOWS,byPool,scopes,receipts:proof};
// Separate coverage appendices do not change the existing claim data or its shared snapshot ID.
const appendix=(name,digest)=>{
 const file="claim-evidence/"+name+".json",bytes=fs.readFileSync(file);
 if(createHash("sha256").update(bytes).digest("hex")!==digest)throw Error("Coverage appendix checksum mismatch: "+name);
 const data=JSON.parse(bytes);
 if(data.baselineCommit!==sha)throw Error("Coverage appendix baseline mismatch: "+name);
 return {bytes,data,source:"/claim/"+name+".json",sha256:digest};
};
const mondayCoverage=appendix("monday-coverage","01d415f6233db37a1633d3e4fe09c4ec4ab3af421f9499aa2dd075482a6fbd46");
const appleCoverage=appendix("apple-one-hour-denominator","ea95119f9ee10cfc93f74d9111082fe857fcde16806bd71cec4e2342c5062b61");
const m=mondayCoverage.data.coverage,a=appleCoverage.data.verified;
if(m.feedMatchesByCount.both.numerator!==nout||m.feedMatchesByCount.both.denominator!==2566||appleCoverage.data.scope.pool!==pools.aaplx.address||
   a.buys!==12||a.sells!==26||a.noSelectedVaultTransfers!==56||a.successfulTransactionsRead!==94)throw Error("Coverage appendix is out of scope");
inputs.coverageEvidence={monday:{source:mondayCoverage.source,sha256:mondayCoverage.sha256,feedRows:m.feedMatchesByCount.both.numerator,
 rpcRows:m.feedMatchesByCount.both.denominator,feedMicroUsdc:m.feedMatchesByMicroUsdc.both.numerator,rpcMicroUsdc:m.feedMatchesByMicroUsdc.both.denominator,
 scope:"Saved Solana RPC buy index only; not a measure of full provider or market coverage."},
 appleEarly:{source:appleCoverage.source,sha256:appleCoverage.sha256,scope:"Selected AAPLx/USDC pool, 10:30 to 11:30 UTC on 14 Dec 2026 only",
 successful:a.successfulTransactionsRead,trades:a.decodablePairSwaps,buys:a.buys,sells:a.sells,noVaultTransfers:a.noSelectedVaultTransfers}};
if(apple){
 if(apple.sourceBaseline!==sha||apple.schemaVersion!=="access-claim-proof/1"||apple.apple.role!=="EXPLORATORY_CASE_FILE_NOT_PRIMARY")throw Error("Unexpected Apple proof schema or source");
 const keys=["buyCount","totalMicroUsdc","matchedCount","matchedMicroUsdc","retainedCount","retainedMicroUsdc","unresolvedCount","unresolvedMicroUsdc"];
 for(const k of TICKERS)for(const w of Object.keys(WINDOWS))for(const name of keys){
  if(byPool[k][w][name]!==apple.byPool[k][w][name])throw Error("Independent pool totals disagree "+k+" "+w+" "+name);
 }
 for(const [scope,s] of Object.entries(apple.scopes))for(const w of Object.keys(WINDOWS))for(const name of keys){
  if(scopes[scope].windows[w][name]!==s[w][name])throw Error("Independent scope totals disagree "+scope+" "+w+" "+name);
 }
 const t=apple.apple.transactions;
 const lookup=new Map(subset(["aaplx"],"A").map(x=>[x.sig,x]));
 if(t.length!==12||new Set(t.map(r=>r.sig)).size!==12||apple.apple.destinations.length!==5)throw Error("Unexpected Apple proof counts");
 for(const x of t){
  const v=lookup.get(x.sig);
  if(!v||v.ts!==x.timeUtc||v.slot!==x.slot||v.pool!==x.pool||v.to!==x.stockMint||String(v.amount)!==x.inputMicroUsdc||v.traced?.mint!==x.destinationMint)throw Error("Apple proof is not bound to recorded label and source");
  const have=Object.values(proof).find(y=>y.sig===x.sig&&y.ticker==="aaplx");
  if(have)have.verifiedApple={otherRaw:x.stockOtherTransferRaw,created:x.createdDestinationInTransaction,destinationRaw:x.destinationRawReceived,destinationDecimals:x.destinationDecimals};
 }
 const controls=apple.apple.laterControls.map(x=>{
  const v=Object.values(proof).find(y=>y.sig===x.sig&&y.ticker==="aaplx");
  return {sig:x.sig,slot:x.slot,notes:x.notes,id:v?.id??null,inputMicroUsdc:x.inputMicroUsdc,sourceExplorer:x.explorerUrl};
 });
 const strongest=t.reduce((a,b)=>BigInt(a.inputMicroUsdc)>BigInt(b.inputMicroUsdc)?a:b);
 inputs.apple={role:apple.apple.role,threshold:apple.apple.threshold,metadataSource:apple.apple.metadataSource,source:"/claim/apple-proof.json",sourceSha256:appleHash,
 destinations:apple.apple.destinations,strongest:Object.values(proof).find(x=>x.sig===strongest.sig&&x.ticker==="aaplx")?.id,controls,
 created:t.filter(x=>x.createdDestinationInTransaction).length};
}
if(stress){
 const blob=createHash("sha1").update("blob "+Buffer.byteLength(original)+"\0").update(original).digest("hex");
 if(stress.schemaVersion!=="access-claim-tsla-stress/1"||stress.sourceBaseline!==sha||stress.sourceGitBlob!==blob||stress.role!=="EXPLORATORY_CHAIN_NONRANDOM_OVERLAY_NOT_APPLIED_TO_STUDY")throw Error("Tesla stress proof does not identify the committed source");
 const early=scopes.tslax.windows.A,later=scopes.tslax.windows.B;
 const den=BigInt(later.totalMicroUsdc),m=BigInt(later.matchedMicroUsdc),u=BigInt(later.unresolvedMicroUsdc);
 const i=stress.inspection;
 const largest=subset(["tslax"],"B").filter(r=>r.state==="UNRESOLVED").sort((x,y)=>x.amount>y.amount?-1:x.amount<y.amount?1:x.sig.localeCompare(y.sig)).slice(0,8);
 if(i.checked!==8||i.originallyUnresolvedCount!==56||i.remainingUnresolvedCount!==48||stress.observations.length!==8)throw Error("Tesla overlay scope changed");
 let returns=0n,retained=0n,retCount=0,returnCount=0;
 for(let j=0;j<largest.length;j++){
  const v=largest[j],x=stress.observations[j];
  if(x.rank!==j+1||x.sig!==v.sig||x.slot!==v.slot||x.timeUtc!==v.ts||x.pool!==v.pool||x.stockMint!==v.to||x.sourceLabel!==v.state||x.inputMicroUsdc!==String(v.amount))throw Error("Tesla overlay changes source selection");
  if(x.verifiedObservation==="RETURNED_TO_USDC"){returns+=v.amount;returnCount++}
  else if(x.verifiedObservation==="NO_ONWARD_MULTI_INFLOW"){retained+=v.amount;retCount++}
  else throw Error("Unexpected Tesla proof outcome");
 }
 if(String(returns)!==i.returnedUsdcMicroUsdc||String(retained)!==i.noOnwardMicroUsdc||returnCount!==i.returnedUsdcCount||retCount!==i.noOnwardCount)throw Error("Tesla added proof amounts do not match its summary");
 const remain=u-returns-retained;
 if(remain<0n||String(remain)!==i.remainingUnresolvedMicroUsdc)throw Error("Unreviewed row mass does not reconcile");
 const fr=(a,b,c)=>({numeratorLow:String(a),numeratorHigh:String(b),denominator:String(c)});
 const same=(a,b)=>a.numeratorLow===b.numeratorLow&&a.numeratorHigh===b.numeratorHigh&&a.denominator===b.denominator;
 const oldEarly=fr(BigInt(early.matchedMicroUsdc),BigInt(early.matchedMicroUsdc)+BigInt(early.unresolvedMicroUsdc),early.totalMicroUsdc);
 const oldLater=fr(m,m+u,den),strict=fr(m,m+remain,den),any=fr(m+returns,m+returns+remain,den);
 if(!same(oldEarly,stress.earlierUnchangedBounds)||!same(oldLater,stress.laterOriginalBounds)||!same(strict,stress.laterStrictNonUsdcOverlay.bounds)||!same(any,stress.laterAnyDestinationOverlay.bounds))throw Error("Tesla sensitivity inputs disagree with source amounts");
 inputs.tslaStress={source:"/claim/tsla-definition-proof.json",sourceSha256:stressHash,inspection:i,early:oldEarly,options:{original:oldLater,strict,any},
 observations:stress.observations.map(x=>({sig:x.sig,rank:x.rank,observation:x.verifiedObservation,inputMicroUsdc:x.inputMicroUsdc}))};
}
const title="Claim checker · Access";
const visual="web-src/claim-ui/shell.html";
const ui=fs.existsSync(visual)&&fs.existsSync("web-src/claim-ui/claim.css");
const shell=read(ui?visual:"web-src/claim-shell-fallback.html");
for(const key of ["claim-scope","claim-window","claim-identity","claim-caption","claim-metrics","claim-bounds","claim-control","claim-scope-note","claim-receipts","claim-receipt","claim-source","claim-copy","claim-export","claim-status","claim-data","claim-archives","claim-study","claim-threshold"])if(!shell.includes('id="'+key+'"'))throw Error("Claim shell missing #"+key);
retainImmutableHistory();
const claimJS=currentAssetURL("claim.mjs","web-src/assets/claim.mjs");
const claimCSS=ui?currentAssetURL("claim.css","web-src/claim-ui/claim.css"):"/assets/style.css";
const archives=copyClaimArchives();
const serialized=JSON.stringify(inputs).replace(/</g,"\\u003c");
const current=archives.find(x=>x.id===snapshot);
if(!current||createHash("sha256").update(serialized).digest("hex")!==current.sha256)throw Error("The generated default must match a sealed snapshot. If the evidence changes, register a new snapshot ID.");
const html=shell.replaceAll("{{CLAIM_TITLE}}",title).replaceAll("{{CLAIM_CSS}}",claimCSS).replaceAll("{{CLAIM_JS}}",claimJS)
 .replace("{{APPLE_START}}", "/claim/?snapshot="+APPLE_STUDY+"&amp;scope=aaplx&amp;window=A&amp;receipt=aaplx-A-372#transactions")
 .replace("{{SITE_NAV_CSS}}",navigationCSS).replace("{{SITE_NAV}}",primaryNavigation("/claim/"))
 .replace("{{SITE_RESEARCH}}",researchNavigation({existing:["/method/","/evidence/"]}))
 .replace("{{CLAIM_DATA}}",()=>serialized)
 .replace("{{CLAIM_ARCHIVES}}",()=>JSON.stringify(archives).replace(/</g,"\\u003c"));
if(/\{\{(?:CLAIM|SITE)_[A-Z_]+\}\}/.test(html))throw Error("Unresolved claim template token");
fs.mkdirSync("web/claim",{recursive:true});
fs.mkdirSync("web/assets",{recursive:true});
fs.writeFileSync("web/claim/index.html",html);
if(proofInput)fs.writeFileSync("web/claim/apple-proof.json",proofInput);
if(stressInput)fs.writeFileSync("web/claim/tsla-definition-proof.json",stressInput);
for(const a of [mondayCoverage,appleCoverage])fs.writeFileSync("web"+a.source,a.bytes);
console.log("Claim checker snapshot "+snapshot+" · "+nout+" verified captured rows · "+Object.keys(proof).length+" example receipts");
