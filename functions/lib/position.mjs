export const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const fail=reason=>{throw new Error(reason)};
export function raw(units,decimals,factor){
  if(!/^\d{1,9}(?:\.\d{1,8})?$/.test(units)||!Number(units)) fail('INVALID_QUANTITY');
  if(!Number.isInteger(decimals)||decimals<0||decimals>18||!/^\d+(\.\d+)?$/.test(factor)||!Number(factor))fail('UNIT_UNKNOWN');
  const [a,b='']=units.split('.'),[x,y='']=String(factor).split('.');
  const n=BigInt(a+b)*10n**BigInt(decimals+y.length)/(BigInt(x+y)*10n**BigInt(b.length));
  if(!n)fail('BELOW_PRECISION');
  return String(n);
}
export function metadata(acc,at){
  if(!['TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb','TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'].includes(acc?.owner)||acc.data?.parsed?.type!=='mint')fail('MINT_UNKNOWN');
  const info=acc.data.parsed.info;
  const ext=Object.fromEntries((info.extensions||[]).map(x=>[x.extension,x.state]));
  const sc=ext.scaledUiAmountConfig;
  if(ext.pausableConfig?.paused)fail('PAUSED');
  if(!/^\d+$/.test(info.supply))fail('SUPPLY_UNKNOWN');
  if(!BigInt(info.supply))fail('ZERO_SUPPLY');
  let multiplier='1';
  if(sc){
   const epoch=sc.newMultiplierEffectiveTimestamp;
   const old=String(sc.multiplier??''),next=String(sc.newMultiplier??'');
   if(!Number.isFinite(at) || !(typeof epoch==='number'||(typeof epoch==='string'&&/^(?:0|[1-9]\d*)$/.test(epoch))) ||
      !Number.isSafeInteger(Number(epoch))||Number(epoch)<0||Number(epoch)>8640000000000||
      ![old,next].every(s=>/^\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(Number(s))&&Number(s)>0))fail('UNIT_UNKNOWN');
   multiplier=Number(epoch)*1000<=at?next:old;
  }
  return {decimals:info.decimals,supply:info.supply,multiplier,program:acc.owner};
}
export function decode(d,status,mint,amount,at){
 const base={at,amount,status};
 if(status!==200||d.error||d.errorCode){
   const msg=String(d.error||'');
   return {...base,reason:status===429?'RATE_LIMIT':/market hours/i.test(msg)?'HOURS':/no market maker/i.test(msg)?'NO_MAKER':'UNKNOWN'};
 }
 if(d.inputMint!==mint||d.outputMint!==USDC||d.inAmount!==amount||d.swapMode!=='ExactIn'||!d.routePlan?.length||d.taker||d.transaction||!/^\d+$/.test(d.outAmount)||!BigInt(d.outAmount))return {...base,reason:'INVALID_PREVIEW'};
 return {...base,out:d.outAmount,router:d.router||'unspecified',path:d.routePlan.map(p=>p.swapInfo?.label).filter(Boolean)};
}
export function retryAfter(header, now) {
 if(!header || !Number.isFinite(now))return null;
 const h=String(header).trim();
 if(/^\d+$/.test(h)){
   const t=now+Number(h)*1000;
   return Number.isSafeInteger(t)&&t<=8640000000000000?t:null;
 }
 if(!/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(h))return null;
 const at=Date.parse(h);
 return Number.isFinite(at)?Math.max(now,at):null;
}
export async function measure(token,units,fetcher=fetch,rpcURL='https://api.mainnet-beta.solana.com',timing={}){
 const now=timing.now??Date.now;
 const wait=timing.wait??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
 const time=()=>new Date(now()).toISOString();
 const rpc=await fetcher(rpcURL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[token.mint,{encoding:'jsonParsed',commitment:'confirmed'}]}),signal:AbortSignal.timeout(8500)});
 if(!rpc.ok)fail('RPC_UNAVAILABLE');
 const {result}=await rpc.json();
 if(!result?.value)fail('RPC_UNAVAILABLE');
 const meta=metadata(result.value,now());
 const r={...token,...meta,slot:result.context.slot,units,observed:time()};
 const quantity=raw(units,meta.decimals,meta.multiplier);
 if(BigInt(quantity)>BigInt(meta.supply))return {...r,reason:'ABOVE_SUPPLY'};
 const unit=raw('1',meta.decimals,meta.multiplier);
 const quote=async amount=>{
  if(BigInt(amount)>BigInt(meta.supply))return {amount,reason:'ABOVE_SUPPLY'};
  try{
   const qs=new URLSearchParams({inputMint:token.mint,outputMint:USDC,amount});
   const res=await fetcher('https://api.jup.ag/swap/v2/order?'+qs,{signal:AbortSignal.timeout(8500)});
   const answer=decode(await res.json().catch(()=>({})),res.status,token.mint,amount,time());
   if(answer.reason==="RATE_LIMIT"){
    const until=retryAfter(res.headers?.get('Retry-After'),now());
    answer.retryAt=new Date(until??(now()+30000)).toISOString();
    answer.retryAfterSource=until===null?"local cooldown":"provider";
   }
   return answer;
  }catch{return {amount,reason:'PROVIDER_UNAVAILABLE',at:time()}}
 };
 r.full=await quote(quantity);
 if(quantity===unit)r.unit=r.full;
 const stopped=(step,q)=>{
  r.repeatStatus={attempted:false,reason:q.reason,step};
  if(q.reason==="RATE_LIMIT")r.retryAt=q.retryAt;
  return r;
 };
 if(!r.full.out)return stopped("first full quote",r.full);
 if(quantity!==unit){
  await wait(2100);r.unit=await quote(unit);
  if(r.unit.reason==="RATE_LIMIT")return stopped("one-token quote",r.unit);
 }
 await wait(2100);r.second=await quote(quantity);
 r.repeatStatus={attempted:true,reason:r.second.reason??null,step:"repeat full quote"};
 if(r.second.reason==="RATE_LIMIT")r.retryAt=r.second.retryAt;
 return r;
}
