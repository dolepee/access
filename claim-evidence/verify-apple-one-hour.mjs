import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
if(!process.argv[2])throw Error('Usage: node verify-apple-one-hour.mjs /path/to/access');
const read=p=>readFileSync(new URL(p,import.meta.url));
const json=p=>JSON.parse(read(p));
const c=json('apple-one-hour-denominator.json'), p=json('apple-proof.json');
assert.equal(createHash('sha256').update(read('apple-proof.json')).digest('hex'),'5be6744cb51f7f6aac087e76e299a11dd6f3a825a033627abfdd24f3ce56f0c6');
const path='evidence/flow/raw/index.jsonl';
const f=readFileSync(resolve(process.argv[2],path));
assert.equal(createHash('sha1').update('blob '+f.length+'\0').update(f).digest('hex'),p.sources[path].gitBlob);
assert.equal(c.baselineCommit,p.sourceBaseline);
function raw(x,n){const [a,b='']=x.split('.');assert(/^\d+$/.test(a)&&/^\d*$/.test(b)&&b.length<=n);return BigInt(a+b.padEnd(n,'0'));}
function check(q) {
 const s=q.scope, t=q.listingPages;
 assert(t[0].first.timeUtc>s.endAtUtcExclusive&&t.at(-1).last.timeUtc<s.startAtUtc);
 assert(t.every(x=>x.nullBlockTimes===0));
 assert.equal(t.reduce((n,r)=>n+r.windowSignatureCount,0),95);
 const count={BUY:0,SELL:0,NO_SELECTED_VAULT_TRANSFERS:0,FAILED_REFERENCE:0};
 const frows=f.toString('utf8').trim().split('\n').map(JSON.parse).filter(r=>r.pool===s.pool&&r.window==='A');
 const bysig=new Map(frows.map(r=>[r.sig,r]));
 assert.equal(frows.length,38);
 assert.equal(bysig.size,38);
 assert.equal(new Set(q.rows.map(r=>r.sig)).size,95);
 let knownInput=0n;
 for(const r of q.rows){
  count[r.classification]++;
  assert(r.timeUtc>=s.startAtUtc&&r.timeUtc<s.endAtUtcExclusive);
  assert.equal(r.explorerUrl,'https://explorer.solana.com/tx/'+r.sig);
  let source=bysig.get(r.sig);
  if(r.classification==='BUY'||r.classification==='SELL'){
   assert(source&&r.matchedFeed);
   assert.deepEqual([r.slot,r.timeUtc],[source.slot,source.ts]);
   bysig.delete(r.sig);
  }else assert(!source&&!r.matchedFeed);
  if(r.classification==='BUY'){
   const idx=+r.proofReference.split('/').at(-1);
   const buy=p.apple.transactions[idx];
   assert.equal(r.sig,buy.sig);
   assert.deepEqual([r.inputMicroUsdc,r.outputRawAaplx],[buy.inputMicroUsdc,buy.stockReceivedRaw]);
   assert.deepEqual([r.inputMicroUsdc,r.outputRawAaplx],[String(raw(source.fromAmount,6)),String(raw(source.toAmount,8))]);
   assert.deepEqual([source.from,source.to,source.side],[s.usdcMint,s.stockMint,'buy']);
   assert.equal(buy.proof.deposit.destination,s.usdcVault);
   assert.equal(buy.proof.buy.source,s.stockVault);
   knownInput+=BigInt(r.inputMicroUsdc);
  }else if(r.classification==='SELL'){
   assert.deepEqual([source.from,source.to,source.side],[s.stockMint,s.usdcMint,'sell']);
   assert.deepEqual([r.inputRawAaplx,r.outputMicroUsdc],[String(raw(source.fromAmount,8)),String(raw(source.toAmount,6))]);
   const m=r.proof.moves;
   assert(m.every(([frame,from,to,v])=>typeof frame==='string'&&/^[0-9]+$/.test(v)));
   assert.equal(new Set(m.map(x=>x[0])).size,1);
   const delta=v=>m.reduce((n,[g,a,b,x])=>n+BigInt(x)*(BigInt(b===v)-BigInt(a===v)),0n);
   assert.deepEqual([delta(s.usdcVault),delta(s.stockVault)],[-BigInt(r.outputMicroUsdc),BigInt(r.inputRawAaplx)]);
   for(const [v,pre,post] of r.proof.verifiedVaultPrePost)assert.equal(delta(v),BigInt(post??0)-BigInt(pre??0));
  }else if(r.classification==='NO_SELECTED_VAULT_TRANSFERS'){
   assert.deepEqual(r.verifiedVaultPrePost.map(v=>v[0]),[s.usdcVault,s.stockVault]);
   assert(r.verifiedVaultPrePost.every(([,a,b])=>BigInt(a??0)===BigInt(b??0)));
  }
 }
 assert.deepEqual(count,{BUY:12,SELL:26,NO_SELECTED_VAULT_TRANSFERS:56,FAILED_REFERENCE:1});
 assert.equal(bysig.size,0);
 assert.equal(knownInput,1532382620n);
}
check(c);
for (const mutate of [q=>q.rows[0].timeUtc=q.scope.endAtUtcExclusive,q=>{const x=q.rows.find(r=>r.classification==='SELL');x.outputMicroUsdc=String(BigInt(x.outputMicroUsdc)+1n)},q=>q.rows.find(r=>r.classification==='FAILED_REFERENCE').classification='BUY']){
 const t=structuredClone(c);mutate(t);assert.throws(()=>check(t));
}
console.log('PASS: one scoped Apple hour, 95 finalized references, 94 successful, 1 failed, 12 buys, 26 sells, 56 no selected vault transfer; all 38 archived trade rows match.');
console.log('Three bad receipts were rejected. Offline verifier did not query a provider.');
