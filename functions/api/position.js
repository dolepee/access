import { measure } from '../lib/position.mjs';
import { liveGate } from '../lib/live-quote-gate.mjs';
import tokens from '../lib/position-tokens.json' with {type:'json'};
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({request,env={}}){
 const q=new URL(request.url).searchParams;
 const token=tokens.find(t=>t.mint===q.get('mint')),units=q.get('units')||'';
 if(!token||!/^\d{1,9}(?:\.\d{1,8})?$/.test(units)||Number(units)<=0)return reply({reason:'INVALID_QUANTITY'},400);
 const gate=await liveGate(request,env,'position');
 if(!gate.provider)return reply({reason:gate.reason});
 try{return reply(await measure(token,units,fetch,gate.provider,{singleQuote:gate.singleQuote}))}
 catch(err){return reply({reason:['BELOW_PRECISION','PAUSED','ZERO_SUPPLY','MINT_UNKNOWN','UNIT_UNKNOWN','SUPPLY_UNKNOWN','RPC_ACCESS_DENIED','RPC_RATE_LIMIT','RPC_CONFIGURATION'].includes(err.message)?err.message:'RPC_UNAVAILABLE'})}
}
