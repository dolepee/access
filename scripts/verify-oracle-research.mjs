import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compareExecution,oracleDataset} from "./oracle-research-data.mjs";
const p=oracleDataset(),q=p.example.quote,t=p.example.trade;
assert.deepEqual(compareExecution(q,t),{status:"NOT_COMPARABLE",reasons:["RAW_SIZE_NOT_EQUAL","OUTSIDE_QUOTE_WINDOW"],elapsedMs:-1509688,rawDifference:null});
const virtual={...t,timeUtc:new Date(Date.parse(q.timeUtc)+1500).toISOString(),inputRaw:q.inputRaw,outputRaw:"96200000"};
assert.deepEqual(compareExecution(q,virtual),{status:"COMPARABLE_MARKET_OBSERVATIONS",reasons:[],elapsedMs:1500,rawDifference:"-4528"});
for(const bad of [
 {...virtual,pool:"fake"}, {...virtual,inputMint:q.outputMint,outputMint:q.inputMint},
 {...virtual,inputRaw:"98821833"}, {...virtual,outputRaw:"0"}, {...virtual,slot:0},
 {...virtual,timeUtc:new Date(Date.parse(q.timeUtc)-1).toISOString()},
 {...virtual,timeUtc:new Date(Date.parse(q.timeUtc)+60001).toISOString()},
 {...virtual,timeUtc:"2026-12-13"},
 {...virtual,kind:"UNSIGNED_QUOTE"}
])assert.equal(compareExecution(q,bad).rawDifference,null);
assert.equal(compareExecution(q,{...virtual,timeUtc:new Date(Date.parse(q.timeUtc)+60000).toISOString()}).rawDifference,"-4528");
assert.equal(compareExecution({...q,pool:null},virtual).status,"NOT_COMPARABLE");
assert.deepEqual(p.timeline.map(r=>r.backUsdc),[891.82,null,null,995.73]);
for(const floor of [95,90,0,100])assert.equal(p.timeline.filter(x=>x.returnedPct>=floor).length,({95:2,90:2,0:4,100:0})[floor]);
const page=readFileSync("web/research/index.html","utf8");
for(const marker of ["Oracle Quote Audit","Not comparable","96.204528 quoted","0.032749 observed","Nothing executed","Raw proceeds not saved","357 saved Jupiter","No execution gap","0 eligible execution pairs"])assert(page.includes(marker),marker);
assert.deepEqual(readFileSync("web/research/oracle-quote-coverage.json"),readFileSync(p.packetPath));
for(const entry of ["web/compare/index.html","web/study/index.html"])assert(readFileSync(entry,"utf8").includes("/research/"));
console.log("Oracle workflow: four archived quote values and precision, 357 original attempts, five market-overlap exclusions, no comparable real pair, exact pool receipt, eligible synthetic fixture and changed-input controls, navigation and packet parity.");
