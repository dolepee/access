// One implementation for browser, capture and offline replay. Quantities remain raw.
(function(root){
 const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
 function project(t,sig){
  if(!t?.meta || t.meta.err!==null || t.transaction.signatures[0]!==sig)return null;
  const msg=t.transaction.message, owners=new Map();
  for(const b of [...t.meta.preTokenBalances,...t.meta.postTokenBalances]){
   owners.set(msg.accountKeys[b.accountIndex].pubkey,{mint:b.mint,owner:b.owner});
  }
  const moves=[];
  for(const g of t.meta.innerInstructions){
   const frames=[null,g.index+'.root'];
   for(const [j,ix] of g.instructions.entries()){
    const h=ix.stackHeight;
    if(!Number.isInteger(h)||h<2)return null;
    frames.length=h;frames[h]=g.index+'.'+j;
    const info=ix.parsed?.info;
    if(ix.program!=='spl-token'||!['transferChecked','transfer'].includes(ix.parsed?.type))continue;
    const a=owners.get(info.source),b=owners.get(info.destination);
    const mint=info.mint||a?.mint||b?.mint;
    if(!mint||!frames[h-1])continue;
    moves.push({frame:frames[h-1],from:info.source,to:info.destination,mint,
      amount:info.tokenAmount?.amount||info.amount,decimals:info.tokenAmount?.decimals,
      sourceOwner:a?.owner,targetOwner:b?.owner});
   }
  }
  return {sig,slot:t.slot,moves};
 }
 function units(s,d){
  if(!Number.isInteger(d)||d<0||d>18||!/^\d+(\.\d+)?$/.test(String(s)))return null;
  const [i,f='']=String(s).split('.');
  if(f.length>d)return null;
  return BigInt(i+f.padEnd(d,'0'));
 }
 function classify(r,p){
  const unknown={state:'UNRESOLVED'};
  if(!p||p.sig!==r.sig||r.from!==USDC||!r.to||r.to===USDC||!r.pool||r.slot!=null&&p.slot!==r.slot)return unknown;
  const moves=p.moves, stock=moves.filter(m=>m.mint===r.to);
  const outputs=stock.filter(m=>m.sourceOwner===r.pool&&BigInt(m.amount)===units(r.toAmount,m.decimals));
  if(outputs.length!==1)return unknown;
  const first=outputs[0];
  if(!moves.some(m=>m.frame===first.frame&&m.mint===USDC&&m.targetOwner===r.pool&&BigInt(m.amount)===units(r.fromAmount,6)))return unknown;
  const incoming=stock.filter(m=>m.to===first.to), outgoing=stock.filter(m=>m.from===first.to);
  // The buy was read and the buyer kept the stock in its own account for now.
  // Retention is not demand: the buyer may sell later, here or elsewhere.
  if(incoming.length===1&&!outgoing.length)return {state:'RETAINED',traced:null};
  if(incoming.length!==1||!outgoing.length||outgoing.some(m=>moves.indexOf(m)<=moves.indexOf(first)||m.frame===first.frame||m.frame!==outgoing[0].frame))return unknown;
  if(outgoing.reduce((s,m)=>s+BigInt(m.amount),0n)!==BigInt(first.amount))return unknown;
  const vault=outgoing.find(m=>2n*BigInt(m.amount)>BigInt(first.amount));
  if(!vault?.targetOwner||vault.targetOwner===r.pool)return unknown;
  const other=moves.filter(m=>m.frame===vault.frame&&m.sourceOwner===vault.targetOwner&&m.mint!==r.to&&m.mint!==USDC&&BigInt(m.amount)>0n);
  if(!other.length||new Set(other.map(m=>m.mint)).size!==1)return unknown;
  return {state:'PASS_THROUGH',traced:{owner:vault.targetOwner,mint:other[0].mint,account:first.to,rawIn:first.amount,rawToVault:vault.amount}};
 }

 // Sensitivity rule: same test, but the stock may arrive over several hops. A route that
 // delivers in pieces and passes everything on counts, provided the buyer ends flat.
 function classifyMultiHop(r,p){
  const base=classify(r,p);
  if(base.state!=='UNRESOLVED')return base;
  if(!p||p.sig!==r.sig)return base;
  const moves=p.moves, stock=moves.filter(m=>m.mint===r.to);
  const outputs=stock.filter(m=>m.sourceOwner===r.pool&&BigInt(m.amount)===units(r.toAmount,m.decimals));
  if(outputs.length!==1)return base;
  const first=outputs[0];
  if(!moves.some(m=>m.frame===first.frame&&m.mint===USDC&&m.targetOwner===r.pool&&BigInt(m.amount)===units(r.fromAmount,6)))return base;
  const incoming=stock.filter(m=>m.to===first.to), outgoing=stock.filter(m=>m.from===first.to);
  if(!incoming.length||!outgoing.length)return base;
  const sum=a=>a.reduce((s,m)=>s+BigInt(m.amount),0n);
  const totalIn=sum(incoming), totalOut=sum(outgoing);
  const diff=totalIn>totalOut?totalIn-totalOut:totalOut-totalIn;
  if(diff>1n)return base;
  const vault=outgoing.reduce((a,b)=>BigInt(b.amount)>BigInt(a.amount)?b:a);
  if(!vault?.targetOwner||vault.targetOwner===r.pool)return base;
  const other=moves.filter(m=>m.frame===vault.frame&&m.sourceOwner===vault.targetOwner&&m.mint!==r.to&&m.mint!==USDC&&BigInt(m.amount)>0n);
  if(!other.length||new Set(other.map(m=>m.mint)).size!==1)return base;
  return {state:'PASS_THROUGH',traced:{owner:vault.targetOwner,mint:other[0].mint,account:first.to,rawIn:first.amount,rawToVault:vault.amount},multiHop:true};
 }
 root.accessTrace={classify,classifyMultiHop,project,USDC};
})(globalThis);
