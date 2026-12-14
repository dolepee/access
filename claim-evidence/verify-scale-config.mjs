import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root=process.argv[2]; if(!root)throw Error('Usage: node verify-scale-config.mjs /path/to/access');
const packet=JSON.parse(readFileSync(new URL('scale-config-reconstruction.json',import.meta.url)));
const evidence={};
for(const [path,{gitBlob}] of Object.entries(packet.sourceBlobs)){
 const data=readFileSync(root+'/'+path);
 assert.equal(createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex'),gitBlob,path);
 evidence[path]=JSON.parse(data);
}
const canonical=v=>{
 if(typeof v!=='string'||!/^[0-9]+(?:\.[0-9]+)?$/.test(v)||!/[1-9]/.test(v))return null;
 const [a,b='']=v.split('.');
 return String(BigInt(a))+(b.replace(/0+$/,'')?'.'+b.replace(/0+$/,''):'');
};
const effective=(before,after,epoch,when)=>{
 const a=canonical(before),b=canonical(after);
 if(!a||!b)return null;
 if(a===b)return a;
 if(!Number.isSafeInteger(epoch)||typeof when!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(when))return null;
 const t=Date.parse(when);
 return Number.isFinite(t)?t>=epoch*1000?b:a:null;
};
function display(raw,dec,scalar){
 if(typeof raw!=='string'||!/^\d+$/.test(raw)||!Number.isInteger(dec)||dec<0||dec>18||scalar==null)return null;
 const [i,f='']=scalar.split('.'), n=String(BigInt(raw)*BigInt(i+f)), all=dec+f.length;
 if(!all)return n;
 const str=n.padStart(all+1,'0');const sub=str.slice(-all).replace(/0+$/,'');
 return str.slice(0,-all)+(sub?'.'+sub:'');
}
const samples=packet.regressionVectors;
assert.equal(samples.length,10);
for(const v of samples){
 let t=effective(v.old,v.next,v.effectiveSeconds,v.at);
 assert.equal(t,v.wantMultiplier,v.name);
 assert.equal(display(packet.fixtureBasis.outputRaw,packet.fixtureBasis.decimals,t),v.wantDisplay,v.name);
}
const f=evidence['evidence/mint-facts.json'], dates=['saturday','monday'];
const cfg=new Map(packet.rows.map(x=>[x.mint,x]));
assert.equal(cfg.size,24); assert.equal(packet.rows.length,24);
let nonOne=0,diff=0;
for(const [mint,x] of cfg){
 const a=f[mint];assert(a.token_2022);assert(a.extensions.includes('scaledUiAmountConfig'));
 assert.equal(Number(x.multiplier),a.multiplier);assert.equal(Number(x.newMultiplier),a.new_multiplier);
 assert.equal(x.decimals,a.decimals);
 assert(Date.parse(x.effectiveAtUtc)===x.newMultiplierEffectiveTimestamp*1000);
 assert(Date.parse(x.effectiveAtUtc)<=Date.parse(packet.scope.firstQuoteAtUtc));
 assert(Date.parse(x.observedAt)>=Date.parse(packet.scope.lastQuoteAtUtc));
 if (x.multiplier!==x.newMultiplier)diff++;
 if (x.newMultiplier!=='1')nonOne++;
}
assert.equal(diff,7);assert.equal(nonOne,14);
let changed=0, withBuy=0, noBuy=0, supply={};
const nflxExpected={saturday:{100:['1.5893905',97.4,97.4],1000:['15.641994',939.4,93.94]},monday:{100:['1.6767104',99.55,99.55],1000:['16.7671032',995.79,99.579]}};
for(const day of dates){
 let p=evidence['evidence/panel-'+day+'.json'];
 assert.equal(p.rows.length,48); supply[day]=[];
 for(const r of p.rows){
  let x=cfg.get(r.mint);assert(x);
  const at=r.quoted_at;assert(at>=x.evidenceValidFrom&&at<=x.evidenceValidThrough);
  const scalar=effective(x.multiplier,x.newMultiplier,x.newMultiplierEffectiveTimestamp,at);
  assert.equal(scalar,x.newMultiplier);
  if(!r.buy?.out_raw){noBuy++;assert.equal(r.symbol,'nflxon');assert.equal(day,'saturday');continue}
  withBuy++;
  const raw=r.buy.out_raw;
  const result=display(raw,x.decimals,scalar), old=display(raw,x.decimals,x.multiplier);
  assert(result!=null);
  if(old!==result)changed++;
  if(r.symbol==='nflxx')assert.deepEqual([result,r.back_usdc,r.return_pct],nflxExpected[day][r.size_usdc]);
  if(BigInt(raw)>BigInt(x.supplyRawAtObservedSlot))supply[day].push(r.symbol+' '+r.size_usdc);
 }
}
assert.deepEqual([changed,withBuy,noBuy],[28,94,2]);
for(const day of dates)assert.deepEqual(supply[day].slice().sort(),['abton 1000','acnon 100','acnon 1000']);
console.log('PASS: 24 mints, 14 active non-unit multipliers, 96 archived records (94 with raw buys), 28 reconstructed displays changed, 2 remain no-buy, 10 activation and missing-data vectors.');
console.log('NFLXx archived $1,000: 15.641994 displayed units; 939.40 USDC and 93.94% recorded return unchanged.');
console.log('Current-only supply screening (not historical validation): '+supply.saturday.join(', '));
console.log('No historical CoinGecko comparison price or same-time premium asserted.');
