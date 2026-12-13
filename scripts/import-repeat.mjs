import {readFileSync,writeFileSync} from 'node:fs';
import {metadata,raw,decode,USDC} from '../functions/lib/position.mjs';
import assert from 'node:assert/strict';
const read=f=>JSON.parse(readFileSync(f));
const base=process.argv[2]||'../position-test/repeat/';
const rpc=read(base+'rpc.json'), snapshots=read('evidence/positions-20261213.json');
for(const r of snapshots.filter(t=>['abtx','orclx','orclon','tslax'].includes(t.symbol))){
 const i=rpc.post.params[0].indexOf(r.mint), meta=metadata(rpc.data.result.value[i],Date.parse(rpc.end));
 function leg(n,suffix='',excluded=null){
  const amount=raw(String(n),meta.decimals,meta.multiplier);
  const f=read(base+r.symbol+'-'+n+suffix+'.json');
  const u=new URL(f.url);
  assert.equal(u.origin+u.pathname,'https://api.jup.ag/swap/v2/order');
  assert.deepEqual(Object.fromEntries(u.searchParams),{inputMint:r.mint,outputMint:USDC,amount,...(excluded?{excludeRouters:excluded}:{})});
  return decode(f.data,f.http,r.mint,amount,f.end)
 }
 const full=leg(10),second=leg(10,'-repeat');
 r.check={...meta,slot:rpc.data.result.context.slot,observed:rpc.end,full,second,restricted:leg(10,'-excluded',full.router),unit:leg(1),two:leg(2),five:leg(5)};
 assert(full.at<r.check.restricted.at && r.check.restricted.at<second.at);
 console.log(r.symbol,full.out,second.out,r.check.unit.out)
}
writeFileSync('evidence/positions-20261213.json',JSON.stringify(snapshots,null,2));
