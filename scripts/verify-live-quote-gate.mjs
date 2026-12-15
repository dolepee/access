import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {liveGate,PILOT_MINT,PREVIEW_HOST,PUBLIC_HOST} from '../functions/lib/live-quote-gate.mjs';
import {onRequestGet as position} from '../functions/api/position.js';
import {onRequestGet as asset} from '../functions/api/asset.js';
import {USDC} from '../functions/lib/position.mjs';
const sql=readFileSync('deploy/live-quote/0001-budget.sql','utf8');
const fixture='https://solana-mainnet.g.alchemy.com/v2/not-a-real-key';
function db(){
 const opened=new DatabaseSync(':memory:');opened.exec(sql);
 return {state:(id,enabled)=>opened.prepare('UPDATE live_quote_control SET enabled=? WHERE id=?').run(enabled,id),prepare(s){const p=opened.prepare(s.replaceAll(/\?[1-5]/g,'?'));return {bind(...a){return {first:async()=>p.get(...reindex(a,s))||null}}}},close:()=>opened.close()};
}
// D1 bind(?1, …) uses positional parameters; expand repeated params for sqlite's anonymous bindings.
function reindex(a,s){return [...s.matchAll(/\?([1-5])/g)].map(x=>a[Number(x[1])-1]);}
let accessToken='unverified';
const req=(kind='position',host=PUBLIC_HOST,extras={},header=accessToken)=>new Request('https://'+host+'/api/'+kind+'?'+new URLSearchParams({mint:PILOT_MINT,[kind==='position'?'units':'size']:kind==='position'?'1':'100',...extras}),{headers:{'Cf-Access-Jwt-Assertion':header}});
const base={ACCESS_LIVE_SOLANA_RPC:fixture,ACCESS_LIVE_QUOTE_MODE:'public',ACCESS_JUPITER_AUTH:'keyless',ACCESS_LIVE_QUOTE_BUDGET:db()};
const issuer='https://fixture.cloudflareaccess.com', aud='1'.repeat(64), kid='fixture-key-for-test';
const now=Date.parse('2026-12-15T16:00:09Z'), epoch=Math.floor(now/1000);
const pre={...base,ACCESS_LIVE_QUOTE_MODE:'preview',ACCESS_PREVIEW_ISSUER:issuer,ACCESS_PREVIEW_AUD:aud,ACCESS_JUPITER_AUTH:'key',ACCESS_LIVE_JUPITER_API_KEY:'approved-free-fixture-key',ACCESS_LIVE_QUOTE_BUDGET:db()};
const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
const pair=await crypto.subtle.generateKey({...alg,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['sign','verify']);
const publicJwk={...(await crypto.subtle.exportKey('jwk',pair.publicKey)),kid,use:'sig',alg:'RS256'};
async function jwt(claims={},header={}){
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const h=enc({alg:'RS256',kid,...header}),p=enc({iss:issuer,aud:[aud],exp:epoch+180000,iat:epoch-1,...claims});
 const verified=await crypto.subtle.sign(alg,pair.privateKey,new TextEncoder().encode(h+'.'+p));
 return h+'.'+p+'.'+Buffer.from(verified).toString('base64url');
}
accessToken=await jwt();
const keyEndpoint=async(url,init)=>{
 assert.equal(url,issuer+'/cdn-cgi/access/certs');assert.equal(init.redirect,'manual');return Response.json({keys:[publicJwk]});
};
const R=(r,e,k='position',at=now)=>liveGate(r,e,k,at,keyEndpoint);
try{
 assert.deepEqual(await R(req(),{...base,ACCESS_LIVE_QUOTE_MODE:'off'}),{reason:'LIVE_DISABLED'});
 assert.deepEqual(await R(req('position','access-dolepee.pages.dev'),base),{reason:'LIVE_DISABLED'});
 assert.deepEqual(await R(req('position',PREVIEW_HOST),base),{reason:'LIVE_DISABLED'});
 assert.deepEqual(await R(req('position',PUBLIC_HOST,{anything:'extra'}),base),{reason:'LIVE_PILOT_SCOPE'});
 assert.deepEqual(await R(req('position',PUBLIC_HOST,{units:'2'}),base),{reason:'LIVE_PILOT_SCOPE'});
 assert.deepEqual(await R(req('position',PUBLIC_HOST,{mint:USDC}),base),{reason:'LIVE_PILOT_SCOPE'});
 assert.deepEqual(await R(req(),{...base,ACCESS_LIVE_QUOTE_BUDGET:null}),{reason:'LIVE_NOT_READY'});
 assert.deepEqual(await R(req(),{...base,ACCESS_LIVE_SOLANA_RPC:undefined,SOLANA_RPC:fixture}),{reason:'LIVE_NOT_READY'});
 assert.deepEqual(await R(req(),{...base,ACCESS_LIVE_SOLANA_RPC:'https://other.invalid/'+fixture}),{reason:'LIVE_NOT_READY'});
 assert.deepEqual(await R(req(),{...base,ACCESS_LIVE_QUOTE_BUDGET:{prepare(){throw Error('offline')}}}),{reason:'LIVE_NOT_READY'});
 assert.deepEqual(await R(new Request(req('position',PREVIEW_HOST).url),pre),{reason:'LIVE_DISABLED'});
 assert.deepEqual(await R(req('asset',PREVIEW_HOST),pre,'asset'),{reason:'LIVE_DISABLED'});
 assert.deepEqual(await R(req(),{...base,ACCESS_JUPITER_AUTH:undefined}),{reason:'LIVE_NOT_READY'});
 assert.deepEqual(await R(req(),base),{reason:'LIVE_DISABLED'});
 assert.deepEqual(await R(req('position',PREVIEW_HOST),pre),{reason:'LIVE_DISABLED'});
 pre.ACCESS_LIVE_QUOTE_BUDGET.state('preview-once-v1',1);
 base.ACCESS_LIVE_QUOTE_BUDGET.state('public-v1',1);
 const missingAuth=await R(req('position',PREVIEW_HOST),{...pre,ACCESS_LIVE_JUPITER_API_KEY:undefined,JUPITER_API_KEY:'legacy-key-not-used'});
 assert.deepEqual(missingAuth,{reason:'LIVE_NOT_READY'});
 const tokenHead=accessToken.split('.')[0];
 const invalid=[
  tokenHead+'.'+Buffer.from(JSON.stringify({iss:issuer,aud:[aud],exp:epoch+100})).toString('base64url')+'.'+accessToken.split('.')[2],
  await jwt({aud:['2'.repeat(64)]}),await jwt({exp:epoch-10}),await jwt({nbf:epoch+31}),
  await jwt({iss:'https://not-the-team.cloudflareaccess.com'}),await jwt({}, {alg:'none'})
 ];
 for(const t of invalid)assert.deepEqual(await R(req('position',PREVIEW_HOST,{},t),pre),{reason:'LIVE_DISABLED'});
 const denied=await liveGate(req('position',PREVIEW_HOST),pre,'position',now,async()=>new Response(null,{status:403}));
 assert.deepEqual(denied,{reason:'LIVE_DISABLED'});
 let redirects=0;
 const redirectRefused=await liveGate(req('position',PREVIEW_HOST),pre,'position',now,async(url,init)=>{
  redirects++;assert.equal(url,issuer+'/cdn-cgi/access/certs');assert.equal(init.redirect,'manual');
  return new Response(null,{status:302,headers:{Location:'https://unexpected.invalid/certs'}});
 });
 assert.deepEqual(redirectRefused,{reason:'LIVE_DISABLED'});assert.equal(redirects,1);

 const one=await Promise.all(Array.from({length:20},()=>R(req('position',PREVIEW_HOST),pre)));
 assert.equal(one.filter(x=>x.provider).length,1);
 assert.equal(one.find(x=>x.provider).provider.JUPITER_API_KEY,pre.ACCESS_LIVE_JUPITER_API_KEY);
 assert.equal(one.filter(x=>x.reason==='LIVE_BUDGET_EXHAUSTED').length,19);
 assert.deepEqual(await R(req('position',PREVIEW_HOST),pre,'position',now+86400000),{reason:'LIVE_BUDGET_EXHAUSTED'});
 let passed=0;
 for(let min=0;min<23;min++){
  const requests=await Promise.all(Array.from({length:8},()=>R(req(),base,'position',now+60000*min)));
  const n=requests.filter(x=>x.provider).length;
  assert(n<=6);passed+=n;
 }
 assert.equal(passed,120);
 assert.deepEqual(await R(req(),base,'position',now),{reason:'LIVE_BUDGET_EXHAUSTED'});
 assert((await R(req(),base,'position',now+86400000)).provider);
 base.ACCESS_LIVE_QUOTE_BUDGET.state('public-v1',0);
 assert.deepEqual(await R(req(),base,'position',now+86400000),{reason:'LIVE_DISABLED'});
 console.log('Gate SQLite/JWT passed: exact host/mint/ticket, signed Access issuer/audience/expiry, missing auth rejected before budget, preview lifetime max one, public 6/min and 120/day across competing requests.');
}finally{base.ACCESS_LIVE_QUOTE_BUDGET.close();pre.ACCESS_LIVE_QUOTE_BUDGET.close();}
const saved=globalThis.fetch, calls=[];
const consumed=new DatabaseSync(':memory:');consumed.exec(sql);
consumed.exec("UPDATE live_quote_control SET enabled=1 WHERE id='public-v1'");
const env={...base,ACCESS_LIVE_QUOTE_BUDGET:{prepare(s){const p=consumed.prepare(s.replaceAll(/\?[1-5]/g,'?'));return{bind(...a){return{first:async()=>p.get(...reindex(a,s))||null}}}}}};
let mode='okay', expectKey;
try{
 globalThis.fetch=async (input,init)=>{
  const url=new URL(input);calls.push(url.origin);
  assert.equal(init.redirect,'manual');
  if(url.origin==='https://solana-mainnet.g.alchemy.com'){
   assert.equal(input,fixture);
   if(mode==='rpc429')return new Response('',{status:429});
   if(mode==='rpcRedirect')return new Response(null,{status:301,headers:{Location:'https://unexpected.invalid/solana'}});
   const {method,params}=JSON.parse(init.body);
   assert.equal(params[0],PILOT_MINT);
   return Response.json({result:{context:{slot:123},value:method==='getAccountInfo'?{owner:'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',data:{parsed:{type:'mint',info:{decimals:8,supply:'9999999999',extensions:[]}}}}:{amount:'9999999999'}}});
  }
  assert.equal(url.origin,'https://api.jup.ag');assert.equal(url.pathname,'/swap/v2/order');
  assert.equal(init.headers['x-api-key'],expectKey);
  assert(!url.searchParams.has('taker')&&!url.searchParams.has('receiver')&&!url.searchParams.has('payer'));
  if(mode==='quote429')return new Response('',{status:429});
  if(mode==='quoteRedirect')return new Response(null,{status:307,headers:{Location:'https://unexpected.invalid/quote'}});
  const [inputMint,outputMint,inAmount]=['inputMint','outputMint','amount'].map(x=>url.searchParams.get(x));
  return Response.json({inputMint,outputMint,inAmount,outAmount:'1000000',swapMode:'ExactIn',routePlan:[{swapInfo:{label:'test'}}],transaction:null});
 };
 const check=async(env2=env)=>await (await position({request:req(),env:env2})).json();
 assert.deepEqual(await check({...env,ACCESS_LIVE_QUOTE_MODE:'off'}),{reason:'LIVE_DISABLED'});assert.equal(calls.length,0);
 const p=await check();assert(p.full.out);assert(!p.second);assert.equal(p.repeatStatus.reason,'SINGLE_QUOTE');
 assert.deepEqual(calls,['https://solana-mainnet.g.alchemy.com','https://api.jup.ag']);
 assert(!JSON.stringify(p).includes(fixture));
 const freeFixture='approved-free-fixture-key';
 expectKey=freeFixture;calls.length=0;
 const keyed=await check({...env,ACCESS_JUPITER_AUTH:'key',ACCESS_LIVE_JUPITER_API_KEY:freeFixture});
 assert(keyed.full.out&&!keyed.second&&!JSON.stringify(keyed).includes(freeFixture));
 expectKey=undefined;
 for(const reason of ['rpc429','quote429']){
  calls.length=0;mode=reason;const p=await check();
  assert.equal(calls.length,reason==='rpc429'?1:2);assert(!p.second);
  assert.equal(p.reason||p.full.reason,reason==='rpc429'?'RPC_RATE_LIMIT':'RATE_LIMIT');
 }

 calls.length=0;mode='rpcRedirect';
 assert.equal((await check()).reason,'RPC_UNAVAILABLE');
 assert.deepEqual(calls,['https://solana-mainnet.g.alchemy.com']);
 calls.length=0;mode='quoteRedirect';
 const noQuote=await check();
 assert.equal(noQuote.full.status,307);assert(!noQuote.full.out&&!noQuote.second);
 assert.deepEqual(calls,['https://solana-mainnet.g.alchemy.com','https://api.jup.ag']);
 calls.length=0;mode='rpc429';
 const a=await(await asset({request:req('asset'),env})).json();
 assert.equal(a.state,'LIVE_DISABLED');assert.equal(calls.length,0);
 console.log('Exact handlers passed: production-off no provider call; one unsigned live position quote; 429 and redirects remain final; no credentialled redirect follow; two-leg asset endpoint remains disabled.');
}finally{globalThis.fetch=saved;consumed.close();}
