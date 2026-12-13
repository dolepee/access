import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {raw,USDC,decode,metadata,measure} from '../functions/lib/position.mjs';
import {onRequestGet} from '../functions/api/position.js';
const read=p=>JSON.parse(readFileSync(p));
const data=read('evidence/positions-20261213.json'), tokens=read('functions/lib/position-tokens.json');
const amounts=new Set();
for(const r of data){
 assert(tokens.some(t=>t.mint===r.mint&&t.coinId===r.coinId&&t.symbol===r.symbol));
 for(const d of [r,r.check].filter(Boolean)){
  for(const [key,n] of Object.entries({unit:1,two:2,five:5,full:10,second:10,excluded:1,restricted:10,retry:1})){
   const q=d[key];if(!q)continue;
   const input=raw(String(n),d.decimals,d.multiplier);assert.equal(input,q.amount);
   if(q.out){assert(!q.reason&&BigInt(input)<=BigInt(d.supply));assert.match(q.out,/^[1-9]\d*$/);amounts.add(q.at)}
   else assert(q.reason);
  }
  if(d.second){assert.equal(d.full.amount,d.second.amount);assert(d.full.at<d.restricted.at&&d.restricted.at<d.second.at)}
 }
}
const a=data.find(t=>t.symbol==='orclx').check;
assert.equal(a.full.out,'679067204');assert.equal(a.second.out,'1682612');
assert.equal(a.full.amount,'988218349');assert.equal(a.unit.out,'96204528');
assert.equal(raw('1.01',8,'1.01'),'100000000');
assert.throws(()=>raw('0.00000001',6,'1'),/BELOW_PRECISION/);
for(const x of ['-1','0','1e5','1.000000000','NaN','Infinity','1000000000'])assert.throws(()=>raw(x,9,'1'));
const mint=tokens[0].mint;
const test={inputMint:mint,outputMint:USDC,inAmount:'1',outAmount:'1',swapMode:'ExactIn',routePlan:[{swapInfo:{label:'test'}}]};
for(const bad of [{inAmount:'2'},{outAmount:'0'},{routePlan:[]},{transaction:'unexpected'},{outputMint:mint}])assert(!decode({...test,...bad},200,mint,'1','').out);
assert.equal(decode({},429,mint,'1','').reason,'RATE_LIMIT');
assert(!decode({error:'No routes'},400,mint,'1','').out);
const acc={owner:a.program,data:{parsed:{type:'mint',info:{decimals:8,supply:'100',extensions:[]}}}};
const mock=async()=>Response.json({result:{value:acc,context:{slot:1}}});
assert.equal((await measure(tokens[0],'10',mock)).reason,'ABOVE_SUPPLY');
acc.data.parsed.info.supply='0';assert.throws(()=>metadata(acc,Date.now()),/ZERO_SUPPLY/);
const bad=await onRequestGet({request:new Request('https://localhost/api/position?mint=bad&units=1')});assert.equal(bad.status,400);
console.log('Passed amount, mint, input, missing-data and ordering checks for',amounts.size,'successful observations on',data.length,'recorded mints.');
