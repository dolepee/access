import a from 'node:assert/strict';
import fs from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {scopeState,ruleResult,caseExport,loadArchivedClaim,pinnedURL,receiptFilename} from '../web-src/assets/claim.mjs';
import {appleLateClaim} from '../scripts/apple-late-claim-record.mjs';
import {sundayClaim} from './sunday-claim-record.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const html=fs.readFileSync('web/claim/index.html','utf8');
const embedded=JSON.parse(html.match(/id="claim-data">([\s\S]*?)<\/script>/)[1]);
const archives=JSON.parse(html.match(/id="claim-archives">([\s\S]*?)<\/script>/)[1]);
const read=url=>fs.readFileSync('web'+url);
const local=async url=>new Response(read(url));
a.equal(archives.length,3);
for(const e of archives)a.equal(sha(read('/claim/snapshots/'+e.id+'/packet.json')),e.sha256);
const o=archives.find(x=>x.id.startsWith('monday-'));
const old=await loadArchivedClaim(archives,o.id,{resolveFetch:local,crypt:webcrypto});
a.equal(old.snapshot,embedded.snapshot);
const link=new URL('https://access.dolepee.com/claim/?snapshot=monday-v1-175db1fb63ea-5434a2-5be6744c-f332315b&scope=aaplx&window=A&receipt=aaplx-A-372#transactions');
const restore=scopeState(old,{...Object.fromEntries(link.searchParams),anchor:link.hash});
a.equal(pinnedURL(link.origin,old.snapshot,restore).href,link.href);
a.equal(caseExport(old,restore,link.origin).selectedReceipt.inputMicroUsdc,'514524615');
a.ok(old.apple.source.includes('/snapshots/'+o.id+'/'));
for(const d of [old.apple,old.tslaStress,old.coverageEvidence.monday,old.coverageEvidence.appleEarly])a.ok(read(d.source).length);
const second=sundayClaim();
const packet=await loadArchivedClaim(archives,second.snapshot,{resolveFetch:local,crypt:webcrypto});
a.deepEqual(packet,second);
const summary=packet.scopes.tslax.windows.S;
a.equal(ruleResult(summary,'10').status,'SUPPORTED');
a.equal(ruleResult(summary,'20').status,'INSUFFICIENT_EVIDENCE');
a.equal(ruleResult(summary,'20').verdict,'UNCERTAIN');
a.equal(ruleResult(summary,'50').status,'INSUFFICIENT_EVIDENCE');
a.equal(ruleResult(summary,'50').verdict,'ABOVE_RECORDED_RANGE');
a.notEqual(ruleResult(summary,'20').state,ruleResult(summary,'50').state);
a.match(ruleResult(summary,'20').detail,/unresolved volume could raise/i);
a.match(ruleResult(summary,'50').detail,/even treating every unresolved/i);
a.equal(ruleResult(old.scopes.orclx.windows.A,'5').status,'NO_OBSERVATIONS');
a.equal(ruleResult(old.scopes.aaplx.windows.A,'100').status,'SUPPORTED');
const state=scopeState(packet,{scope:'tslax',window:'S',threshold:'10',receipt:summary.receiptIds[0],anchor:'#transactions'});
a.equal(caseExport(packet,state,link.origin).checkedClaim.status,'SUPPORTED');
a.equal(pinnedURL(link.origin,packet.snapshot,state).searchParams.get('threshold'),'10');
a.equal(scopeState(packet,{scope:'tslax',window:'S',threshold:'100.01'}),null);
a.equal(scopeState(packet,{scope:'tslax',window:'S',threshold:'0'}),null);
const x=archives.find(m=>m.id.startsWith("apple-"));
const folder="/claim/snapshots/"+x.id+"/";
const apple=await loadArchivedClaim(archives,x.id,{resolveFetch:local,crypt:webcrypto});
const stored=JSON.parse(read(folder+"packet.json"));
a.deepEqual(stored,appleLateClaim(embedded,read(folder+"apple-late-evidence.json"),read(folder+"apple-late-snapshot.json")));
a.equal(apple.scopes.aaplx.windows.B.unresolvedCount,1);
a.equal(apple.appleLate.validation.successfulSignatures,169);
a.equal(apple.appleLate.source,folder+"apple-late-evidence.json");
for(const [threshold,verdict] of [["2","UNCERTAIN"],["5","ABOVE_RECORDED_RANGE"]]){
 const selection=scopeState(apple,{scope:"aaplx",window:"B",threshold});
 const exported=caseExport(apple,selection,link.origin);
 a.equal(exported.format,"Access claim receipt v1");
 a.equal(exported.checkedClaim.thresholdPct,threshold);
 a.equal(exported.checkedClaim.status,"INSUFFICIENT_EVIDENCE");
 a.equal(exported.checkedClaim.verdict,verdict);
 a.equal(new URL(exported.selection).searchParams.get("threshold"),threshold);
}
const bSelection=scopeState(apple,{scope:"aaplx",window:"B",receipt:"aaplx-B-1509",threshold:"2"});
const stem="access-"+apple.snapshot+"-aaplx-B-aaplx-B-1509";
for(const [input,expected] of [["2","2"],["5","5"],["2.50","2.5"],["10","10"],["100","100"],["0.01","0.01"]]){
 const selection=scopeState(apple,{...bSelection,threshold:input});
 a.equal(receiptFilename(apple.snapshot,selection),stem+"-threshold-"+expected+"pct.json");
 a.equal(caseExport(apple,selection,link.origin).checkedClaim.thresholdPct,expected);
}
a.equal(receiptFilename(apple.snapshot,{...bSelection,threshold:undefined}),stem+"-unchecked.json");
a.notEqual(receiptFilename(old.snapshot,{...bSelection}),receiptFilename(apple.snapshot,bSelection));
a.notEqual(receiptFilename(apple.snapshot,{...bSelection,receipt:"aaplx-B-1"}),receiptFilename(apple.snapshot,bSelection));
a.notEqual(receiptFilename(old.snapshot,{...state,premise:"original"}),receiptFilename(old.snapshot,{...state,premise:"any_destination"}));
const safeName=receiptFilename("00/A:B?".repeat(25),{scope:" /aa…".repeat(30),window:"A/B",receipt:"../".repeat(60)+"ok",premise:" /A".repeat(30),threshold:"2.50"});
a.match(safeName,/^[a-z0-9_-]+-threshold-2\.5pct\.json$/i);
a.ok(safeName.length<=200);
a.equal(ruleResult(apple.scopes.aaplx.windows.A,"10").status,"SUPPORTED");
a.match(ruleResult(apple.scopes.aaplx.windows.B,"10").detail,/even treating every unresolved/i);
a.match(ruleResult(apple.scopes.aaplx.windows.B,"1").detail,/unresolved volume could rise|unresolved volume could raise/i);
const neg=Object.values(apple.receipts).find(r=>r.lateCheck==="noOnward"),unknown=Object.values(apple.receipts).find(r=>r.lateCheck==="unresolvedMergedPath");
a.equal(neg.inputMicroUsdc,"60897317");a.equal(unknown.inputMicroUsdc,"269053411");
a.equal(caseExport(apple,scopeState(apple,{scope:"aaplx",window:"B",receipt:neg.id,threshold:"10"}),link.origin).independentAppleLate.topRelevantTransfers,0);
let calls=0;
const refusesUrl=async ()=>{calls++;throw Error('must not fetch an unknown ID');};
for(const invalid of ['../../relative','//third-party.invalid','unknown-snapshot','constructor','__proto__']){
 await a.rejects(loadArchivedClaim(archives,invalid,{resolveFetch:refusesUrl,crypt:webcrypto}),/unrecognized archive/i);
}
a.equal(calls,0);
for(const fail of [async()=>new Response('{"changed":true}'),async()=>new Response(new Uint8Array(512001)),async()=>new Response('',{status:404})]){
 await a.rejects(loadArchivedClaim(archives,o.id,{resolveFetch:fail,crypt:webcrypto}));
}
console.log('Claim Workbench PASS: three fixed saved studies, prior Apple citation preserved, exact Sunday replay, three verdicts, threshold/receipt restore, unsafe IDs and changed/oversized archive rejected without fallback.');
