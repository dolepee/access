import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {metadata,raw,decode,USDC} from '../functions/lib/position.mjs';
import assert from 'node:assert/strict';
const read=p=>JSON.parse(readFileSync(p));
const tokens=read('functions/lib/position-tokens.json');
const input=process.argv[2]||'../position-test';
const rpc=read(input+'/rpc.json');
const samples=[];
for(const [i,mint] of rpc.post.params[0].entries()){
 const t=tokens.find(v=>v.mint===mint);assert(t);
 const meta=metadata(rpc.data.result.value[i],Date.parse(rpc.end));
 const leg=(n,suffix='',exclude)=>{
  const amount=raw(String(n),meta.decimals,meta.multiplier);
  if(BigInt(amount)>BigInt(meta.supply))return {reason:'ABOVE_SUPPLY',amount};
  const src=read(input+'/'+t.symbol+'-'+n+suffix+'.json'),url=new URL(src.url);
  assert.equal(url.origin+url.pathname,'https://api.jup.ag/swap/v2/order');
  assert.equal(url.searchParams.get('amount'),amount);assert.equal(url.searchParams.get('inputMint'),mint);
  assert.equal(url.searchParams.get('outputMint'),USDC);assert(!url.searchParams.has('taker'));
  assert.equal(url.searchParams.get('excludeRouters'),exclude||null);
  return decode(src.data,src.http,mint,amount,src.end);
 };
 const unit=leg(1),full=leg(10);
 const record={...t,...meta,observed:rpc.end,slot:rpc.data.result.context.slot,units:'10',unit,full};
 if(unit.out){record.excluded=leg(1,'-excluded',unit.router);record.retry=leg(1,'-repeat')}
 samples.push(record);
}
writeFileSync('evidence/positions-20261213.json',JSON.stringify(samples,null,2));
