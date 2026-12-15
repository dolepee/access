import a from "node:assert/strict";
import {createHash} from "node:crypto";

const digest=b=>createHash("sha256").update(b).digest("hex");
const stable="9703618e7cd1349ca891c8b9808c744055335fdfb1f79a4a3b490dfc64362d77";
export function appleLateClaim(monday,detailBytes,slimBytes) {
 const evidence=JSON.parse(detailBytes), slim=JSON.parse(slimBytes);
 a.equal(digest(detailBytes),stable);
 a.equal(slim.independentReceiptSha256,stable);
 a.equal(slim.scopeId,"aaplx-fixed-window-b");
 const pool=monday.pools.aaplx, late=monday.scopes.aaplx.windows.B;
 a.equal(slim.scope.pool,pool.address);
 a.equal(slim.scope.stockMint,pool.mint);
 a.equal(Date.parse(slim.scope.startAtUtc),Date.parse(monday.windows.B.start));
 a.equal(Date.parse(slim.scope.endAtUtcExclusive),Date.parse(monday.windows.B.end));
 a.deepEqual([slim.totalBuyCount,slim.totalMicroUsdc,slim.matchedOnwardCount,slim.matchedOnwardMicroUsdc,slim.noOnwardMoveDetectedCount,slim.noOnwardMoveDetectedMicroUsdc,slim.unresolvedCount,slim.unresolvedMicroUsdc],
  [late.buyCount,late.totalMicroUsdc,late.matchedCount,late.matchedMicroUsdc,late.retainedCount,late.retainedMicroUsdc,late.unresolvedCount,late.unresolvedMicroUsdc]);
 const q=evidence.stats;
 a.deepEqual([q.references,q.failed,q.successfulReadable,q.unread,q.reconstructedBuyLegs,q.reconstructedSellLegs,q.exactArchivedTrades,q.noSelectedVaultMoveDetected,q.confirmedNonSwapPoolOperations,q.extraPairedLegs,q.ambiguousVault,q.topLevelInstructionsScanned,q.innerInstructionsScanned,q.topLevelRelevantTransfers],
  [173,4,169,0,47,54,101,65,3,0,0,895,376,0]);
 const receipts=Object.fromEntries(Object.entries(monday.receipts).filter(([,r])=>r.ticker==="aaplx"));
 const scope=structuredClone(monday.scopes.aaplx);
 for(const [name,expected] of [["noOnward","RETAINED"],["unresolvedMergedPath","UNRESOLVED"]]){
  const control=slim.controls[name];
  let id=Object.keys(receipts).find(k=>receipts[k].sig===control.sig);
  if(!id){
   const bound=evidence.buyControls.find(x=>x.sig===control.sig);
   const paired=evidence.rows.find(x=>x.sig===control.sig);
   a(bound&&paired&&bound.feedExact&&bound.seededRpcIndexExact&&bound.earlierSourceLabel===expected);
   a.equal(bound.slot,paired.slot);a.equal(bound.timeUtc,control.timeUtc);a.equal(bound.inputMicroUSDC,control.inputMicroUsdc);
   a.equal(bound.explorerUrl,control.source);
   const leg=paired.legs.find(x=>x.side==="buy"&&x.inputRaw===bound.inputMicroUSDC);
   a(leg);a.equal(leg.outputRaw,bound.stockOutFromSelectedVaultRaw);
   const n=BigInt(leg.outputRaw),unit=100000000n;
   const stock=String(n/unit)+"."+String(n%unit).padStart(8,"0");
   id="aaplx-B-verified-"+name.toLowerCase();
   receipts[id]={id,ticker:"aaplx",window:"B",sig:control.sig,slot:bound.slot,ts:bound.timeUtc,pool:pool.address,mint:pool.mint,
    inputMicroUsdc:control.inputMicroUsdc,stockAmount:stock,state:expected,trace:null,sourceExplorer:control.source,recorded:"/flow/check/?pool=aaplx&window=B"};
   scope.windows.B.receiptIds.push(id);
  }
  a.equal(receipts[id].state,expected);a.equal(receipts[id].inputMicroUsdc,control.inputMicroUsdc);
  receipts[id].lateCheck=name;
 }
 return {schemaVersion:1, snapshot:"apple-v1-"+stable.slice(0,24), study:"apple-recheck", generatedFrom:monday.generatedFrom,
  defaultScope:"aaplx",defaultWindow:"B",
  sources:{...monday.sources,retrospectiveAppleEvidence:"/claim/apple-late-evidence.json"},
  pools:{aaplx:pool},windows:monday.windows,scopes:{aaplx:scope},receipts,apple:monday.apple,
  coverageEvidence:monday.coverageEvidence,
  appleLate:{...slim,source:"/claim/apple-late-evidence.json",summarySource:"/claim/apple-late-snapshot.json",topRelevantTransfers:q.topLevelRelevantTransfers}};
}
