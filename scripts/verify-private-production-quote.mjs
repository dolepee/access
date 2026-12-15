import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {onRequestGet as readPrivate,onRequestPost as checkPrivate} from "../functions/api/position-private.js";
import {onRequestGet as checkPublic} from "../functions/api/position.js";
import {PILOT_MINT} from "../functions/lib/live-quote-gate.mjs";
import {USDC} from "../functions/lib/position.mjs";

const origin="https://access-dolepee.pages.dev",path="/api/position-private";
const ownerEmail="owner@fixture.invalid",issuer="https://fixture.cloudflareaccess.com",aud="f".repeat(64);
const rpc="https://solana-mainnet.g.alchemy.com/v2/not-a-production-key";
const key="not-a-real-production-key";
const id="production-private-once-v1";
const dbFile=readFileSync(new URL("../deploy/live-quote/private-production/0001-one-shot.sql",import.meta.url),"utf8");
const previewFile=readFileSync(new URL("../deploy/live-quote/0001-budget.sql",import.meta.url),"utf8");
const handles=[];
const createDb=(sql=dbFile)=>{
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec(sql);handles.push(sqlite);
 let touches=0;
 const binding={prepare(s){touches++;const stmt=sqlite.prepare(s.replaceAll("?1","?"));return{bind(value){return{first:async()=>stmt.get(value,value)??null}}};}};
 return {binding,touches:()=>touches,arm:(v=1)=>sqlite.prepare("UPDATE live_quote_control SET enabled=? WHERE id=?").run(v,id),
  used:()=>sqlite.prepare("SELECT count(*) AS n FROM live_quote_budget").get().n,sqlite};
};
const db=createDb();
const pre=createDb(previewFile);
assert.throws(()=>pre.sqlite.exec(dbFile),/already exists/);
let env={ACCESS_PRIVATE_PROD_MODE:"armed",ACCESS_PRIVATE_PROD_ISSUER:issuer,ACCESS_PRIVATE_PROD_AUD:aud,
 ACCESS_PRIVATE_PROD_OWNER_EMAIL:ownerEmail,ACCESS_PRIVATE_PROD_BUDGET:db.binding,
 ACCESS_PRIVATE_PROD_SOLANA_RPC:rpc,ACCESS_PRIVATE_PROD_JUPITER_API_KEY:key};
const alg={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
const pair=await crypto.subtle.generateKey({...alg,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,["sign","verify"]);
const kid="key-for-isolated-fixture";
const publicJwk={...await crypto.subtle.exportKey("jwk",pair.publicKey),kid,alg:"RS256",use:"sig"};
const now=Math.floor(Date.now()/1000);
async function sign(claims={}){
 const encode=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
 const signing=encode({alg:"RS256",kid})+"."+encode({iss:issuer,aud:[aud],email:ownerEmail,exp:now+90,nbf:now-1,...claims});
 const sig=await crypto.subtle.sign(alg,pair.privateKey,new TextEncoder().encode(signing));
 return signing+"."+Buffer.from(sig).toString("base64url");
}
const owner=await sign(),other=await sign({email:"not-the-owner@fixture.invalid"});
const wrongAudience=await sign({aud:["e".repeat(64)]}),expired=await sign({exp:now-5});
const noEmail=await sign({email:undefined});
function request(method,{url=origin+path,jwt=owner,headers={}}={}){
 const common={"Sec-Fetch-Site":"same-origin",...headers};
 if(method==="POST"&&!Object.hasOwn(common,"Origin"))common.Origin=origin;
 if(jwt)common["Cf-Access-Jwt-Assertion"]=jwt;
 return new Request(url,{method,headers:common});
}
const previous=globalThis.fetch,calls=[];
let failure=false;
globalThis.fetch=async (endpoint,init)=>{
 assert.equal(init.redirect,"manual");
 if(endpoint===issuer+"/cdn-cgi/access/certs"){calls.push("test-cert");return Response.json({keys:[publicJwk]});}
 const u=new URL(endpoint);
 if(endpoint===rpc){
  calls.push("test-mint");
  assert.equal(init.headers["x-api-key"],undefined);
  const rpcBody=JSON.parse(init.body);
  assert.equal(rpcBody.method,"getAccountInfo");
  assert.equal(rpcBody.params[0],PILOT_MINT);
  return Response.json({result:{context:{slot:123},value:{
   owner:"TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
   data:{parsed:{type:"mint",info:{decimals:8,supply:"9999999999",extensions:[]}}}}}});
 }
 assert.equal(u.origin,"https://api.jup.ag","No alternate provider may be called");
 calls.push("test-quote");
 assert.equal(u.pathname,"/swap/v2/order");
 assert.equal(init.headers["x-api-key"],key);
 assert.deepEqual([...u.searchParams.keys()],["inputMint","outputMint","amount"]);
 assert.equal(u.searchParams.get("inputMint"),PILOT_MINT);
 assert.equal(u.searchParams.get("outputMint"),USDC);
 assert.equal(u.searchParams.get("amount"),"100000000");
 if(failure)return Response.json({error:"fixture not forwarded"},{status:429});
 return Response.json({inputMint:PILOT_MINT,outputMint:USDC,inAmount:"100000000",outAmount:"123000000",
   swapMode:"ExactIn",routePlan:[{swapInfo:{label:"fixture-only"}}],transaction:null});
};
try{
 const post=(req=request("POST"),settings=env)=>checkPrivate({request:req,env:settings});
 const get=(req=request("GET"),settings=env)=>readPrivate({request:req,env:settings});
 assert.equal((await get()).status,200);
 const page=await get();
 assert.match(await page.text(),/method="post".*Check 1 AAPLx once/);
 assert.equal(page.headers.get("Referrer-Policy"),"same-origin");
 assert.equal(db.touches(),0);
 assert.deepEqual(calls,["test-cert","test-cert"]);
 calls.length=0;
 const rejects=[
  [request("POST",{jwt:""}),env],[request("POST",{jwt:other}),env],
  [request("POST",{jwt:noEmail}),env],[request("POST",{jwt:wrongAudience}),env],[request("POST",{jwt:expired}),env],
  [request("POST",{url:"https://access.dolepee.com"+path}),env],
  [request("POST",{url:"https://rpc-review.access-dolepee.pages.dev"+path}),env],
  [request("POST",{url:origin+path+"?anything=1"}),env],
  [request("POST",{headers:{Origin:"null"}}),env],
  [request("POST"),{...env,ACCESS_PRIVATE_PROD_MODE:undefined}],
  [request("POST"),{...env,ACCESS_LIVE_QUOTE_MODE:"public"}],
  [request("POST"),{...env,ACCESS_LIVE_QUOTE_MODE:"preview"}],
  [request("POST"),{...env,ACCESS_PRIVATE_PROD_BUDGET:undefined}],
  [request("POST"),{...env,ACCESS_PRIVATE_PROD_SOLANA_RPC:undefined}],
  [request("POST"),{...env,ACCESS_PRIVATE_PROD_JUPITER_API_KEY:undefined,JUPITER_API_KEY:key}],
  [request("POST"),{...env,ACCESS_PREVIEW_AUD:aud}],
  [request("POST"),{...env,ACCESS_PRIVATE_PROD_OWNER_EMAIL:undefined}],
 ];
 for(const [req,settings] of rejects)assert.equal((await post(req,settings)).status,404);
 assert.equal(db.touches(),0);assert.deepEqual(calls,[]);
 const closed=await post();
 assert.equal(closed.status,409);assert.equal(db.used(),0);assert.deepEqual(calls,["test-cert"]);
 calls.length=0;
 const wrongDb=await post(request("POST"),{...env,ACCESS_PRIVATE_PROD_BUDGET:pre.binding});
 assert.equal(wrongDb.status,503);assert.equal(pre.used(),0);assert.deepEqual(calls,["test-cert"]);
 calls.length=0;
 const before=await checkPublic({request:new Request("https://access.dolepee.com/api/position?mint="+PILOT_MINT+"&units=1"),env});
 assert.deepEqual(await before.json(),{reason:"LIVE_DISABLED"});assert.deepEqual(calls,[]);
 db.arm();
 const simultaneous=await Promise.all(Array.from({length:12},()=>post()));
 assert.equal(simultaneous.filter(r=>r.status===200).length,1);
 assert.equal(simultaneous.filter(r=>r.status===409).length,11);
 assert.equal(db.used(),1);assert.equal(pre.used(),0);
 assert.deepEqual(calls.filter(c=>c!=="test-cert"),["test-mint","test-quote"]);
 const good=simultaneous.find(r=>r.status===200);
 const body=await good.json();
 assert.deepEqual({...body,quotedAt:"verified"},{state:"UNSIGNED_QUOTE",mint:PILOT_MINT,units:"1",
  rawInput:"100000000",rawUsdc:"123000000",usdcDecimals:6,quotedAt:"verified",solanaSlot:123,executed:false});
 assert(/^\d{4}-\d{2}-\d{2}T/.test(body.quotedAt));
 assert(!JSON.stringify(body).includes(key)&&!JSON.stringify(body).includes(rpc));
 db.arm(0);calls.length=0;
 assert.equal((await post()).status,409);assert.equal(db.used(),1);assert.deepEqual(calls,["test-cert"]);
 const failDb=createDb();failDb.arm();failure=true;calls.length=0;
 const failedSettings={...env,ACCESS_PRIVATE_PROD_BUDGET:failDb.binding};
 const providerDenied=await post(request("POST"),failedSettings);
 assert.equal(providerDenied.status,502);
 assert.deepEqual(await providerDenied.json(),{state:"QUOTE_UNAVAILABLE",quoted:false,executed:false});
 assert.equal((await post(request("POST"),failedSettings)).status,409);
 assert.equal(failDb.used(),1);
 assert.deepEqual(calls.filter(c=>c!=="test-cert"),["test-mint","test-quote"]);
 console.log("Private production quote: fixed host/path and signed owner, disabled/missing/config mismatch, no market calls on GET, isolated budget, exactly one of 12 admissions, no retry after provider denial, public mode stays off (all upstream fixtures).");
}finally{globalThis.fetch=previous;for(const h of handles)h.close();}
