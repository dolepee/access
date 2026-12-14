import fs from 'node:fs';
import assert from 'node:assert/strict';
import '../web-src/assets/trace.js';
const read=f=>JSON.parse(fs.readFileSync('evidence/flow/'+f+'.json'));
const dataset=read('routes'), rows=read('classification').rows.filter(r=>r.window==='FULL');
const buys=new Map(read('window').buys.map(v=>[v.sig,v]));
assert.equal(dataset.length,125);
for(const [i,{r,projection}] of dataset.entries()){
 const b=buys.get(r.sig);
 assert.equal(b.time,r.ts);
 assert.equal(b.amount,r.fromAmount);
 buys.delete(r.sig);
 const result=accessTrace.classify(r,projection);
 assert.deepEqual({...r,...result},rows[i]);
 if(result.traced){
  const test=(x,v)=>assert.equal(accessTrace.classify(x,v).state,'UNRESOLVED');
  test({...r,from:r.to},projection);
  test({...r,fromAmount:'0'},projection);
  test(r,{...projection,moves:[]});
  test(r,{...projection,moves:projection.moves.map(m=>({...m,frame:'same'}))});
 }
}
assert.equal(buys.size,0);
const sums=r=>r.reduce((s,x)=>s+Math.round(+x.fromAmount*1e6),0);
for(const [a,n,t,q] of [[rows,27,22830608038,3639826636],[rows.filter(r=>r.ts.slice(11,16)>='10:30'),8,1230066601,1229491229]]){
 const ok=a.filter(x=>x.traced);
 assert.equal(ok.length,n);assert.equal(sums(a),t);assert.equal(sums(ok),q);
 assert.equal(sums(ok.filter(x=>x.traced.mint==='CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g')),1229491229);
 const pct=(100*q/t).toFixed(2);
 assert(fs.readFileSync('web/explore/index.html','utf8').includes(pct+'%'));
 console.log(a.length,n,pct);
}
