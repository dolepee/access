import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {raw,USDC,decode,metadata,measure} from '../functions/lib/position.mjs';
import {onRequestGet} from '../functions/api/position.js';
import {onRequestGet as asset} from '../functions/api/asset.js';
import {readSolana} from '../functions/lib/providers.mjs';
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


// Cloudflare handler contract with fully synthetic RPC and Jupiter responses.
// No provider is contacted: all network calls below go through this fixture.
const primary='https://primary.invalid/rpc', fallback='https://backup.invalid/rpc';
const env={SOLANA_RPC:primary,SOLANA_RPC_FALLBACK:fallback,JUPITER_API_KEY:'unit-test-only'};
const calls=[], previousFetch=globalThis.fetch;
const selected=tokens[0], request=(kind,fields)=>new Request('https://access.invalid/api/'+kind+'?'+new URLSearchParams(fields));
const supplyData={owner:a.program,data:{parsed:{type:'mint',info:{decimals:8,supply:'9000000000',extensions:[]}}}};
const okay=value=>Response.json({jsonrpc:'2.0',id:1,result:{context:{slot:42},value}});
let mode='fallback';
const expectedRefusals={
 rpcDenied:['RPC_ACCESS_DENIED',403],
 rpcAuth:['RPC_ACCESS_DENIED',401],
 rpcRate:['RPC_RATE_LIMIT',429],
 rpcJsonRate:['RPC_RATE_LIMIT',null]
};
try{
 globalThis.fetch=async (input,init={})=>{
  const u=new URL(input);
  calls.push({origin:u.origin,endpoint:u.pathname,headers:init.headers});
  assert.equal(init.redirect,'error');
  if(u.origin===new URL(primary).origin||u.origin===new URL(fallback).origin){
   assert.equal(init.method,'POST');
   assert.equal(init.headers['x-api-key'],undefined);
   const {method,params}=JSON.parse(init.body);
   assert.equal(params[0],selected.mint);
   if(Object.hasOwn(expectedRefusals,mode)){
    assert.equal(input,primary,'No fallback after a refused request');
    const code=expectedRefusals[mode][1];
    return code?Response.json({error:'redacted'}, {status:code}):Response.json({error:{code:-32429,message:'rate limit'}});
   }
   if(mode==='fallback'&&input===primary)return new Response(undefined,{status:503});
   if(mode==='transport'&&input===primary)throw Error('unit test transport failure');
   if(mode==='badPayload')return Response.json({result:null});
   if(method==='getAccountInfo')return okay(supplyData);
   assert.equal(method,'getTokenSupply');
   assert.deepEqual(params,[selected.mint,{commitment:'confirmed'}]);
   return okay({amount:mode==='zeroSupply'?'0':'999999999999999999',uiAmount:null,decimals:8});
  }
  assert.equal(u.origin,mode==='keylessAsset'?'https://lite-api.jup.ag':'https://api.jup.ag');
  assert.equal(u.pathname,'/swap/v2/order');
  assert.equal(init.headers['x-api-key'],mode==='keylessAsset'?undefined:env.JUPITER_API_KEY);
  for(const denied of ['taker','receiver','payer'])assert.equal(u.searchParams.has(denied),false);
  if(mode==='orderDenied')return Response.json({error:'suppressed upstream body'},{status:401});
  if(mode==='orderRate')return Response.json({error:'suppressed upstream body'},{status:429,headers:{'Retry-After':'100'}});
  const [i,o,n]=['inputMint','outputMint','amount'].map(k=>u.searchParams.get(k));
  return Response.json({inputMint:i,outputMint:o,inAmount:n,outAmount:i===USDC?'12345678':'100000000',swapMode:'ExactIn',routePlan:[{swapInfo:{label:'fixture'}}]});
 };
 const mintCheck=()=>onRequestGet({request:request('position',{mint:selected.mint,units:'1'}),env});
 const quote=await (await mintCheck()).json();
 assert.equal(quote.slot,42);assert.equal(quote.full.out,'100000000');assert.equal(quote.second.out,'100000000');
 assert.deepEqual(calls.map(c=>c.origin),[new URL(primary).origin,new URL(fallback).origin,'https://api.jup.ag','https://api.jup.ag']);
 assert.equal(JSON.stringify(quote).includes(env.JUPITER_API_KEY),false);
 assert.equal(JSON.stringify(quote).includes(primary),false);
 calls.length=0;mode='transport';
 assert.equal((await readSolana('getAccountInfo',[selected.mint],env)).context.slot,42);
 assert.equal(calls.length,2);
 for(const [name,[code]] of Object.entries(expectedRefusals)){
  calls.length=0;mode=name;
  assert.deepEqual(await (await mintCheck()).json(),{reason:code});
  assert.deepEqual(calls.map(c=>c.origin),[new URL(primary).origin]);
 }
 calls.length=0;
 const invalid=await (await onRequestGet({request:request('position',{mint:selected.mint,units:'1'}),env:{SOLANA_RPC:'http://localhost'}})).json();
 assert.deepEqual(invalid,{reason:'RPC_CONFIGURATION'});assert.equal(calls.length,0);
 calls.length=0;mode='orderDenied';
 const denied=await (await mintCheck()).json();
 assert.equal(denied.full.reason,'PROVIDER_ACCESS_DENIED');assert(!denied.second);
 assert.equal(calls.length,2);
 calls.length=0;mode='orderRate';
 const limited=await (await mintCheck()).json();
 assert.equal(limited.full.reason,'RATE_LIMIT');assert(!limited.second);
 assert.equal(calls.length,2);
 const assetQuery=request('asset',{mint:selected.mint,size:'100'});
 calls.length=0;mode='fallback';
 const a=await (await asset({request:assetQuery,env})).json();
 assert.deepEqual([a.state,a.supply_checked,a.supply_status],['TWO_WAY',true,'VERIFIED']);
 assert.deepEqual(calls.map(c=>c.origin),[new URL(primary).origin,new URL(fallback).origin,'https://api.jup.ag','https://api.jup.ag']);
 calls.length=0;mode='zeroSupply';
 assert.deepEqual([ (await (await asset({request:assetQuery,env})).json()).state,calls.length],['ZERO_SUPPLY',1]);
 calls.length=0;mode='badPayload';
 const b=await (await asset({request:assetQuery,env})).json();
 assert.deepEqual([b.state,b.supply_checked,b.supply_status],['TWO_WAY',false,'UNAVAILABLE']);
 calls.length=0;mode='keylessAsset';
 const c=await (await asset({request:assetQuery,env:{SOLANA_RPC:primary}})).json();
 assert.equal(c.supply_checked,true);
 assert.deepEqual(calls.map(c=>c.origin),[new URL(primary).origin,'https://lite-api.jup.ag','https://lite-api.jup.ag']);
 calls.length=0;mode='orderDenied';
 const e=await (await asset({request:assetQuery,env})).json();
 assert.equal(e.state,'UNKNOWN_PROVIDER_ACCESS');
 assert.equal(calls.length,2);
 assert(!JSON.stringify(e).includes('suppressed upstream body'));
 console.log('Cloudflare handler mocks PASS: live sell and asset quote sequences, scoped credentials, configured fallback only on transport/5xx, no fallback or extra calls after denial or throttling, and honest unverified supply.');
}finally{globalThis.fetch=previousFetch;}
