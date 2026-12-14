import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {scopeComparison,bounds,toMicro,scopeState,caseExport,pinnedURL,percent,summarize} from "../web-src/assets/claim.mjs";

const read=p=>readFileSync(p,"utf8");
const html=read("web/claim/index.html");
const data=JSON.parse(html.match(/id="claim-data">([\s\S]+?)<\/script>/)[1]);
const {scopes,windows,receipts}=data;
assert.equal(data.sources.base,"f7d645b86785cb84a8fd38a8510360fb8e7b087f");
assert.equal(windows.B.end,"2026-12-14T15:30:00Z");
assert.equal(data.pools.nvdax.address,"49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6");
assert.equal(toMicro("0.000001"),1n);
assert.equal(toMicro("100.001853"),100001853n);
assert.throws(()=>toMicro("0.0000001"));
assert.throws(()=>toMicro("1e-6"));
assert.throws(()=>summarize([{state:"OTHER",amount:1n}]));
assert.throws(()=>bounds({totalMicroUsdc:"2",matchedMicroUsdc:"2",retainedMicroUsdc:"1",unresolvedMicroUsdc:"0"}));

const bi=(scope,w)=>scopes[scope].windows[w];
assert.equal(bi("tslax","A").buyCount,85);
assert.equal(bi("tslax","B").buyCount,1112);
assert.equal(bi("tslax","B").totalMicroUsdc,"375801271481");
assert.equal(bi("tslax","B").unresolvedMicroUsdc,"14207680112");
assert.equal(scopeComparison(bi("tslax","A"),bi("tslax","B")),"overlap");
const t=bounds(bi("tslax","B"));
assert.equal(percent(t.low,t.d),"0.0008%");
assert.equal(percent(t.high,t.d),"3.7814%");
assert.equal(scopeComparison(bi("observed_all","A"),bi("observed_all","B")),"lower-within-observed-bounds");
assert.equal(scopeComparison(bi("observed_without_apple","A"),bi("observed_without_apple","B")),"overlap");
assert.equal(scopeComparison(bi("orclx","A"),bi("orclx","B")),"not-enough-observations");
assert.equal(bi("orclx","A").status,"NO_OBSERVED_TRADES");
assert.equal(bi("aaplx","A").matchedCount,12);
assert.equal(bi("aaplx","A").matchedMicroUsdc,"1532382620");
assert.equal(bi("aaplx","B").buyCount,47);
assert.equal(bi("aaplx","B").retainedMicroUsdc,"6524406357");
assert.equal(bi("aaplx","B").unresolvedCount,1);
assert.equal(scopes.aaplx.primary,false);
assert.equal(scopes.primary.primary,true);
const sample=scopeState(data,{scope:"aaplx",window:"A"});
assert.equal(receipts[sample.receipt].inputMicroUsdc,"514524615");
assert.equal(receipts[sample.receipt].trace.receivedRaw,"150470708");
assert.equal(receipts[sample.receipt].trace.vaultRaw,"149764796");
assert.equal(scopeState(data,{scope:"tslax",window:"B",receipt:sample.receipt}),null);
assert.equal(scopeState(data,{scope:"__proto__",window:"B"}),null);
assert.equal(scopeState(data,{scope:"tslax",window:"__proto__"}),null);
const replay=pinnedURL("https://access.example",data.snapshot,sample);
assert.equal(replay.pathname,"/claim/");
assert.equal(replay.searchParams.get("snapshot"),data.snapshot);
assert.deepEqual(scopeState(data,Object.fromEntries(replay.searchParams)),sample);
const exp=caseExport(data,sample,replay.origin);
assert.equal(exp.selectedReceipt.sig,receipts[sample.receipt].sig);
assert.equal(exp.selection,replay.href);
assert.equal(exp.selectedReceipt.sourceExplorer,"https://explorer.solana.com/tx/"+exp.selectedReceipt.sig);
if(data.apple){
 assert.equal(data.apple.destinations.length,5);assert.equal(data.apple.created,4);
 assert.equal(receipts[data.apple.strongest].verifiedApple.otherRaw,"705912");
 assert.equal(exp.exploratoryCase.sha256,data.apple.sourceSha256);
}
assert.equal(JSON.parse(read("evidence/flow/classification.json")).rows.length,2682);
console.log("Claim checker: pinned data and share restore, exact amounts, missing denominator, scope reversal, Apple receipts and cited export passed.");

if(data.tslaStress){
 assert.equal(data.tslaStress.inspection.remainingUnresolvedCount,48);
 const s=data.tslaStress.options;
 const late=f=>percent(BigInt(f.numeratorLow),BigInt(f.denominator))+" to "+percent(BigInt(f.numeratorHigh),BigInt(f.denominator));
 assert.equal(late(s.strict),"0.0008% to 2.0032%");
 assert.equal(late(s.any),"1.5169% to 3.5193%");
 const state=scopeState(data,{scope:"tslax",window:"B",premise:"any"});
 const link=pinnedURL("https://access.example",data.snapshot,state);
 assert.equal(link.searchParams.get("premise"),"any");
 assert.equal(caseExport(data,state,link.origin).separateStressTest.premise,"any");
 assert.equal(scopeState(data,{scope:"aaplx",window:"B",premise:"any"}),null);
}
