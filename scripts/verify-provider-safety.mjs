import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {panelOutput} from '../pipeline/panel-output.mjs';
import {measure,retryAfter,USDC} from '../functions/lib/position.mjs';

const root=fs.mkdtempSync(path.join(tmpdir(),'access-capture-guard-'));
try{
  const evidence=path.join(root,'evidence');
  fs.mkdirSync(evidence);
  const historical=path.join(evidence,'panel-saturday.json');
  const original='{"historical":true}';
  fs.writeFileSync(historical,original);
  for(const invalid of [undefined,'','../saturday','new/one','-broken','twice--bad','UPPER','a'.repeat(41)]){
    assert.throws(()=>panelOutput(evidence,invalid),/explicit fresh RUN_LABEL/);
  }
  assert.throws(()=>panelOutput(evidence,'saturday'),/Refusing to overwrite/);
  const a=panelOutput(evidence,'new-panel');
  try{
    assert.throws(()=>panelOutput(evidence,'new-panel'),/capture already holds/);
    a.publish({test:'new'});
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(evidence,'panel-new-panel.json'))),{test:'new'});
    assert.throws(()=>a.publish({x:'overwrite'}),/not writable/);
  }finally{a.release();}
  const race=panelOutput(evidence,'race');
  try{
    const file=path.join(evidence,'panel-race.json');
    fs.writeFileSync(file,'sneaked first');
    assert.throws(()=>race.publish({bad:'replace'}),{code:'EEXIST'});
    assert.equal(fs.readFileSync(file,'utf8'),'sneaked first');
  }finally{race.release();}
  for(const label of [undefined,'saturday']){
    const harness="globalThis.fetch=()=>{throw Error('UNEXPECTED_PROVIDER_CALL')};await import("+JSON.stringify(pathToFileURL(path.resolve("pipeline/panel.mjs")).href)+")";
    const result=spawnSync(process.execPath,['--input-type=module','-e',harness],{cwd:root,env:{PATH:process.env.PATH,...(label?{RUN_LABEL:label}:{})},encoding:'utf8'});
    assert.notEqual(result.status,0);assert.doesNotMatch(result.stderr,/UNEXPECTED_PROVIDER_CALL/);
    assert.match(result.stderr,/explicit fresh RUN_LABEL|Refusing to overwrite/);
  }
  assert.equal(fs.readFileSync(historical,'utf8'),original);
  assert(fs.readdirSync(evidence).every(name=>!name.startsWith('.')));
}finally{fs.rmSync(root,{recursive:true,force:true});}

const mint='KnownSavedTestMint';
const tick='2026-12-15T00:00:00.000Z',now=Date.parse(tick);
assert.equal(retryAfter('120',now),now+120000);
assert.equal(retryAfter('Tue, 15 Dec 2026 00:03:00 GMT',now),now+180000);
assert.equal(retryAfter('nonsense',now),null);
async function exercise(replies){
 const calls=[], waits=[];
 const getAccount={result:{context:{slot:1},value:{owner:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',data:{parsed:{type:'mint',info:{decimals:6,supply:'1200000000'}}}}}};
 const get=async (url,init)=>{
   if(url==='https://mock.invalid/rpc'){
     assert.equal(JSON.parse(init.body).method,'getAccountInfo');return Response.json(getAccount);
   }
   const q=new URL(url);assert.equal(q.origin,'https://api.jup.ag');
   const amount=q.searchParams.get('amount');calls.push(amount);
   const status=replies.shift();assert(status,'unexpected repeat or excess provider call');
   if(status===429)return Response.json({error:'limited'},{status,headers:{'Retry-After':'120'}});
   if(status===503)return Response.json({error:'service unavailable'},{status});
   return Response.json({inputMint:mint,outputMint:USDC,inAmount:amount,outAmount:'500000',swapMode:'ExactIn',routePlan:[{swapInfo:{label:'recorded mock'}}]});
 };
 const p=await measure({mint,symbol:'test'},'10',get,'https://mock.invalid/rpc',{now:()=>now,wait:async ms=>{waits.push(ms);}});
 assert.equal(replies.length,0);
 return {p,calls,waits};
}
const q=await exercise([429]);
assert.deepEqual(q.calls,['10000000']);assert.deepEqual(q.waits,[]);
assert.deepEqual(q.p.repeatStatus,{attempted:false,reason:'RATE_LIMIT',step:'first full quote'});
assert.equal(q.p.retryAt,'2026-12-15T00:02:00.000Z');
assert(!q.p.second);
const mid=await exercise([200,429]);
assert.deepEqual(mid.calls,['10000000','1000000']);
assert.equal(mid.p.repeatStatus.step,'one-token quote');
assert.equal(mid.p.full.out,'500000');assert(!mid.p.second);
const rep=await exercise([200,200,429]);
assert.deepEqual(rep.calls,['10000000','1000000','10000000']);
assert.equal(rep.p.second.reason,'RATE_LIMIT');assert.equal(rep.p.repeatStatus.attempted,true);
const healthy=await exercise([200,200,200]);
assert.equal(healthy.p.full.amount,healthy.p.second.amount);
assert.deepEqual(healthy.waits,[2100,2100]);
assert.equal(healthy.p.second.out,'500000');
const unavailable=await exercise([503]);assert.equal(unavailable.p.repeatStatus.attempted,false);
console.log('Capture and quote safety PASS: explicit labels, collision and atomic no-overwrite, no early network, no extra request after any 429, Retry-After and recorded-fallback states (mock providers only).');
