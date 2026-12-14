import assert from "node:assert/strict";
import fs from "node:fs";
import {oracleCard} from "./oracle-card-data.mjs";
const read=p=>fs.readFileSync(p,"utf8"),j=p=>JSON.parse(read(p));
const old=j("evidence/capacity.json"),cap=j("web/assets/capacity-states.json");
const dirty=[];
const adjusted=structuredClone(old);
for(let i=0;i<adjusted.rows.length;i++)for(const k of Object.keys(adjusted.rows[i].states)){
 const a=adjusted.rows[i], b=cap.rows[i];
 assert(a.company===b.company&&a.issuer===b.issuer);
 if(a.states[k]!==b.states[k]){dirty.push(a.company+"|"+a.issuer+"|"+k);assert.equal(b.states[k],"NO_BUY_QUOTE");a.states[k]=b.states[k];}
}
assert.deepEqual(cap,adjusted);
assert.deepEqual(dirty.sort(),["Netflix|ondo|100000","Netflix|ondo|30000","Netflix|xstock|100000"]);
const board=j("web/assets/board.json"), records=j("evidence/census-saturday.json");
for(const r of records.filter(x=>/\bETF\b/i.test(x.name)))assert.equal(board.find(x=>x.m===r.mint)?.t,"etf",r.symbol);
const no=board.find(x=>x.m==="51SfaAyrYaR8FpibXT4TXtxEpnZSNoDwYVRojtKupump");
assert(no.identityQuarantined&&no.i==="other"&&no.t==="other");
assert.equal(board.length,1338);
const oracle=oracleCard();
assert(oracle.alt.includes("1,000 USDC")&&oracle.alt.includes("0.17%")&&oracle.alt.includes("89.182%")&&!oracle.alt.includes("2,000"));
for(const p of ["web/evidence/index.html","web/study/index.html"]){const h=read(p);assert(h.includes(oracle.alt));assert(!h.includes("0.17% at 2,000"));}
const png=fs.readFileSync("web/assets/cards/oracle.png");assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);
const ck=read("web/flow/check/index.html");assert(ck.includes('id="matched-shortcuts"')&&ck.includes('const previous=winSel.value')&&ck.includes('No observed buys in this captured feed window.'));
console.log("Narrow existing-view repairs: quote evidence, original capacity parity except 3 states, 20 explicit ETF fixes, meme-coin quarantine, retained window and reachable receipts passed.");
