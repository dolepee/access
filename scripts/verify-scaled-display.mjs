import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {metadata} from "../functions/lib/position.mjs";
import {activeMultiplier,displayedAmount,effectiveTimestamp,rawVsLaterSupply,readScaleProof} from "./scaled-display.mjs";
const read=p=>readFileSync(p,"utf8"),json=p=>JSON.parse(read(p));
const {bytes,rows}=readScaleProof();
const facts=json("evidence/mint-facts.json");
const panel=json("evidence/panel-saturday.json").rows, monday=json("evidence/panel-monday.json").rows;
const abov={saturday:[],monday:[]};let displayed=0,changed=0,missing=0;
for(const [key,p] of [["saturday",panel],["monday",monday]]){
 for(const r of p){
  const f=facts[r.mint],s=rows.get(r.mint);
  if(r.buy?.out_raw==null){missing++;continue}
  const m=activeMultiplier(f,r.quoted_at,s);
  assert.equal(m,s.newMultiplier);
  const units=displayedAmount(r.buy.out_raw,f.decimals,m);
  assert(units!=null);
  if(units!==displayedAmount(r.buy.out_raw,f.decimals,s.multiplier))changed++;
  if(rawVsLaterSupply(r.buy.out_raw,r.quoted_at,f,s))abov[key].push(r.symbol+" "+r.size_usdc);
  displayed++;
 }
 assert.deepEqual(abov[key].sort(),["abton 1000","acnon 100","acnon 1000"]);
}
assert.deepEqual([displayed,changed,missing],[94,28,2]);
const r=panel.find(x=>x.symbol==="nflxx"&&x.size_usdc===1000), nft=facts[r.mint], conf=rows.get(r.mint);
assert.equal(r.buy.out_raw,"156419940");
assert.equal(activeMultiplier(nft,r.quoted_at,conf),"10");
assert.equal(displayedAmount(r.buy.out_raw,nft.decimals,"10"),"15.641994");
assert.equal(r.back_usdc,939.4);assert.equal(r.return_pct,93.94);
const html=read("web/a/"+r.mint+"/index.html");
assert.match(html,/15\.641994/);assert.match(html,/156419940/);assert.match(html,/939\.40/);assert.match(html,/93\.94%/);
assert.match(html,/Historical quote-time supply and same-time, same-unit reference prices were not verified/);
for(const mint of readdirSync("web/a"))assert.doesNotMatch(read("web/a/"+mint+"/index.html"),/Premium vs reference|928\.98%/);
assert.deepEqual(readFileSync("web/assets/scale-config-reconstruction.json"),bytes);
const at="2026-12-13T12:00:00.000Z", epoch=Date.parse(at)/1000;
const fixture={...conf,newMultiplierEffectiveTimestamp:epoch};
for(const [delta,m] of [[-1,"1"],[0,"10"],[1,"10"]]){
 const time=new Date(epoch*1000+delta).toISOString();
 assert.equal(activeMultiplier(nft,time,fixture),m);
}
for(const bad of [null,""," ",undefined,false,-1,1.5,"1e10","NaN",Infinity]){
 assert.equal(effectiveTimestamp(bad),null);
 assert.equal(activeMultiplier(nft,at,{...fixture,newMultiplierEffectiveTimestamp:bad}),null);
}
assert.equal(effectiveTimestamp(0),0);
assert.equal(activeMultiplier(nft,null,fixture),null);
assert.equal(activeMultiplier(nft,at,null),null);
assert.equal(activeMultiplier(nft,"2026-12-10T12:00:00.000Z",fixture),null);
assert.equal(activeMultiplier(nft,"2026-12-14T20:00:00.000Z",fixture),null);
assert.equal(rawVsLaterSupply("12",at,nft,null),null);
const info={supply:"1000",decimals:8,extensions:[{extension:"scaledUiAmountConfig",state:{newMultiplierEffectiveTimestamp:epoch,multiplier:"1",newMultiplier:"10"}}]};
const mintAcc={owner:nft.program,data:{parsed:{type:"mint",info}}};
assert.equal(metadata(mintAcc,epoch*1000-1).multiplier,"1");
assert.equal(metadata(mintAcc,epoch*1000).multiplier,"10");
for(const bad of [null,""," ",undefined,false,-1,1.5,"1e10"]){
 info.extensions[0].state.newMultiplierEffectiveTimestamp=bad;
 assert.throws(()=>metadata(mintAcc,epoch*1000),/UNIT_UNKNOWN/);
}
console.log("Scale parity: 94 archived buy units (28 corrected), two no buy, exact NFLXx, supply after quote only, 24 mint pages omit premium, finalized evidence copy and activation/missing regressions passed.");
