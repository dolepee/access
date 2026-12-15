import fs from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {summarize,toMicro} from "../web-src/assets/claim.mjs";
import "../web-src/assets/trace.js";

const root="evidence/flow/";
const base="04007a4afbccf765493f7b7174be0b5cc83f1dee";
const source=(name)=>"https://github.com/dolepee/access/blob/"+base+"/"+root+name;
const bytes=(name)=>fs.readFileSync(root+name);
export const digest=(b)=>createHash("sha256").update(b).digest("hex");
export function sundayClaim() {
 const files=["routes.json","window.json","classification.json"];
 const checks=Object.fromEntries(files.map(name=>[name,digest(bytes(name))]));
 const projection=JSON.parse(bytes("routes.json"));
 const feed=JSON.parse(bytes("window.json"));
 const published=JSON.parse(bytes("classification.json")).rows.filter(r=>r.window==="FULL");
 const fixed={label:"Saved Sunday window",start:"2026-12-13T03:00:00Z",end:"2026-12-13T11:30:00Z"};
 const pool="8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF";
 const mint="XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB";
 const USDC="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
 const indexed=new Map(feed.buys.map(r=>[r.sig,r]));
 assert.equal(indexed.size,125);
 assert.equal(projection.length,125);
 assert.equal(published.length,125);
 const rows=projection.map(({r,projection},i)=>{
   const f=indexed.get(r.sig);
   assert(f&&f.time===r.ts&&f.amount===r.fromAmount,"Archived feed row does not bind to instructions");
   assert(r.from===USDC&&r.to===mint&&r.pool===pool&&r.ticker==="tslax"&&r.window==="FULL");
   assert(Date.parse(r.ts)>=Date.parse(fixed.start)&&Date.parse(r.ts)<Date.parse(fixed.end));
   const result=globalThis.accessTrace.classify(r,projection);
   assert.deepEqual({...r,...result},published[i]);indexed.delete(r.sig);
   return {...r,...result,amount:toMicro(r.fromAmount),ordinal:i};
 });
 assert.equal(indexed.size,0);
 const amounts=summarize(rows);
 assert.equal(amounts.totalMicroUsdc,"22830608038");assert.equal(amounts.matchedMicroUsdc,"3639826636");assert.equal(amounts.matchedCount,27);
 const byTime=rows.map(r=>r.ts).sort();
 const receipts={};
 const select=["PASS_THROUGH","RETAINED","UNRESOLVED"].flatMap(state=>rows.filter(r=>r.state===state).sort((x,y)=>x.amount===y.amount?x.ordinal-y.ordinal:x.amount>y.amount?-1:1).slice(0,3));
 for(const x of select){
  const id="tslax-S-"+x.ordinal, trace=x.traced;
  receipts[id]={id,ticker:"tslax",window:"S",sig:x.sig,slot:x.slot,ts:x.ts,pool:x.pool,mint:x.to,inputMicroUsdc:String(x.amount),stockAmount:x.toAmount,state:x.state,
   trace:trace?{destinationMint:trace.mint,vaultOwner:trace.owner,receivedRaw:trace.rawIn,vaultRaw:trace.rawToVault}:null,
   sourceExplorer:"https://explorer.solana.com/tx/"+x.sig,recorded:source("routes.json")};
 }
 const summary={...amounts,status:"OBSERVED",first:byTime[0],last:byTime.at(-1),coverage:{},receiptIds:Object.keys(receipts)};
 return {schemaVersion:1,snapshot:"sunday-v1-"+digest(JSON.stringify({checks,fixed,pool,mint})).slice(0,24),
  study:"sunday",generatedFrom:byTime.at(-1),
  defaultScope:"tslax",defaultWindow:"S",
  sources:{base,projection:source("routes.json"),feed:source("window.json"),classification:source("classification.json"),checks,
    classifier:"https://github.com/dolepee/access/blob/"+base+"/web-src/assets/trace.js",method:"https://github.com/dolepee/access/blob/"+base+"/FLOW.md"},
  pools:{tslax:{label:"TSLAx",address:pool,mint,primary:false}},windows:{S:fixed},
  scopes:{tslax:{title:"TSLAx · saved Sunday sample",keys:["tslax"],primary:false,windows:{S:summary}}},receipts};
}
