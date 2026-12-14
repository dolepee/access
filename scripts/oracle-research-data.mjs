import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const json=f=>JSON.parse(readFileSync(f,"utf8"));
const integer=x=>typeof x==="string"&&/^[1-9]\d*$/.test(x);
const address=x=>typeof x==="string"&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
const utc=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x));
export const ORACLE="XsjFwUPiLofddX5cWFHW35GCbXcSu1BCUGfxoQAQjeL";
const BASE="f7d645b86785cb84a8fd38a8510360fb8e7b087f";
const RAYDIUM="CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
const SHA="6b779fd963639fe52d601c2b6c0a446e972ee349adf540dbe93c586946427427";
export function compareExecution(q,t){
 const reasons=[];
 const elapsedMs=utc(q?.timeUtc)&&utc(t?.timeUtc)?Date.parse(t.timeUtc)-Date.parse(q.timeUtc):null;
 if(q?.kind!=="UNSIGNED_QUOTE")reasons.push("QUOTE_UNVERIFIED");
 if(t?.kind!=="OBSERVED_FINALIZED_TRADE"||!Number.isSafeInteger(t?.slot)||t.slot<1)reasons.push("EXECUTION_UNVERIFIED");
 if(!address(q?.pool)||q.pool!==t?.pool)reasons.push("POOL_NOT_EQUAL");
 if(!address(q?.inputMint)||!address(q?.outputMint)||q.inputMint===q.outputMint||q.inputMint!==t?.inputMint||q.outputMint!==t?.outputMint)reasons.push("MINTS_OR_DIRECTION_NOT_EQUAL");
 if(!integer(q?.inputRaw)||q.inputRaw!==t?.inputRaw)reasons.push("RAW_SIZE_NOT_EQUAL");
 if(elapsedMs===null||elapsedMs<0||elapsedMs>60000)reasons.push("OUTSIDE_QUOTE_WINDOW");
 if(!integer(q?.outputRaw)||!integer(t?.outputRaw))reasons.push("OUTPUT_NOT_VERIFIED");
 return {status:reasons.length?"NOT_COMPARABLE":"COMPARABLE_MARKET_OBSERVATIONS",reasons,elapsedMs,
   rawDifference:reasons.length?null:String(BigInt(t.outputRaw)-BigInt(q.outputRaw))};
}
function archivedTimeline(){
 const names=["Saturday panel","Saturday repeat","Monday repeat","Monday panel"];
 const paths=["evidence/panel-saturday.json","evidence/requote.json","evidence/requote-monday.json","evidence/panel-monday.json"];
 const timeline=paths.map((file,i)=>{
  const d=json(file),isPanel=i===0||i===3;
  const r=d.rows.find(r=>r.issuer==="xstock"&&r.company==="Oracle"&&(isPanel?r.mint===ORACLE&&r.size_usdc===1000:d.size_usdc===1000));
  if(!r||r.state!=="TWO_WAY")throw Error("Incorrect Oracle archive source");
  const timeUtc=isPanel?r.quoted_at:d.at;
  if(!utc(timeUtc))throw Error("Oracle archive time missing");
  return {title:names[i],timeUtc,timeKind:isPanel?"Row saved":"Run completed, not an individual quote timestamp",returnedPct:isPanel?r.return_pct:r.now,
   backUsdc:isPanel?r.back_usdc:null,source:"https://github.com/dolepee/access/blob/"+BASE+"/"+file,kind:"ROUND_TRIP_QUOTE_ONLY"};
 });
 if(JSON.stringify(timeline.map(x=>x.returnedPct))!=="[89.182,0.17,99.57,99.573]"||timeline[0].backUsdc!==891.82||timeline[3].backUsdc!==995.73)throw Error("Oracle quote timeline changed");
 return timeline;
}
export function oracleDataset(){
 const packetPath="claim-evidence/oracle-quote-coverage.json";
 const bytes=readFileSync(packetPath);
 if(createHash("sha256").update(bytes).digest("hex")!==SHA)throw Error("Oracle coverage checksum mismatch");
 const p=JSON.parse(bytes),c=p.coverage,e=p.nearestVerified;
 if(p.baseline!==BASE||p.matchPolicy.maxMillisecondsAfterQuote!==60000||JSON.stringify([c.attempted,c.unsignedExactIn,c.addressedSingleLeg,c.samePoolAndDirection,c.inside60Seconds,c.exactRawSize,c.fullyMatched])!=="[357,266,218,5,0,0,0]")throw Error("Coverage denominator mismatch");
 if(p.samePoolAndDirectionCases.length!==c.samePoolAndDirection || p.samePoolAndDirectionCases.some(x=>x.withinWindowRecords||x.exactSizeRecords))throw Error("Coverage case totals disagree");
 const outcome=compareExecution(e.quote,e.trade);
 if(outcome.elapsedMs!==-1509688||outcome.status!=="NOT_COMPARABLE"||outcome.reasons.join(",")!=="RAW_SIZE_NOT_EQUAL,OUTSIDE_QUOTE_WINDOW")throw Error("Oracle comparability mismatch");
 const t=e.trade,q=e.quote;
 if(t.poolProgram!==RAYDIUM||t.poolVaultBalanceChanges.length!==2||t.explorerUrl!=="https://explorer.solana.com/tx/"+t.sig||
    q.inputMint!==ORACLE||q.inputRaw!=="98821834"||q.outputRaw!=="96204528"||t.inputRaw!=="33092"||t.outputRaw!=="32749")throw Error("Oracle selected receipt does not bind the exact pool and transfer");
 for(const x of t.poolVaultBalanceChanges)if(String(BigInt(x.afterRaw)-BigInt(x.beforeRaw))!==x.deltaRaw||(![t.inputRaw,"-"+t.outputRaw].includes(x.deltaRaw)))throw Error("Oracle vault balance mismatch");
 return {case:"Oracle Quote Audit",assetMint:ORACLE,quoteTicket:1000,outcome,timeline:archivedTimeline(),coverage:c,example:e,packetHash:SHA,packetPath,sources:p.sources,baseline:BASE};
}
