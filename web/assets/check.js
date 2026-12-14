(()=>{
 const {USDC,project,classify}=globalThis.accessTrace;
 const $=id=>document.getElementById(id);
 const form=$('any'),status=$('livestatus'),out=$('live'),button=form.querySelector('button');
 const fmt=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:n>0&&n<0.01?6:2});
 button.disabled=false;button.textContent='Check this pool';
 status.setAttribute('role','status');
 const poolName=value=>Array.from($('pool').options).find(o=>o.dataset.address===value)?.textContent || 'Custom USDC pool';
 const hint=status.textContent;
 function reset(){
  $('live-title').textContent='Check a USDC pool live · '+poolName($('pooladdr').value.trim());
  status.textContent=hint;
  out.replaceChildren();
 }
 $('pooladdr').addEventListener('input',reset);
 $('hours').addEventListener('change',reset);
 reset();
 const rpc=['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com'];
 let endpoint=0;
 async function read(row){
  for(let i=0;i<rpc.length;i++){
   try{
    const res=await fetch(rpc[endpoint],{method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(6500),body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTransaction',params:[row.sig,{encoding:'jsonParsed',maxSupportedTransactionVersion:1,commitment:'finalized'}]})});
    if(res.ok){
     const t=(await res.json()).result;
     if(t)return project(t,row.sig);
    }
   }catch{}
   endpoint=(endpoint+1)%rpc.length;
  }
  return null;
 }
 const utc = ms => new Date(ms).toISOString().slice(0,19).replace('T',' ');
 async function run(pool,hours,through){
  const cutoff=through-hours*3600000;
  const scope=poolName(pool)+' · '+pool+' · last '+hours+' hours · '+utc(cutoff)+' to '+utc(through)+' UTC. ';
  out.replaceChildren();
  if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool)){status.textContent='Enter a Solana pool address.';return}
  status.textContent='Fetching trades…';
  const res=await fetch('https://api.geckoterminal.com/api/v2/networks/solana/pools/'+pool+'/trades?trade_volume_in_usd_greater_than=0',{signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error();
  const feed=(await res.json()).data.map(t=>t.attributes);
  const trades=feed.filter(t=>{
   const time=Date.parse(t.block_timestamp);
   return t.kind==='buy'&&time>=cutoff&&time<=through;
  });
  if(!trades.length){status.textContent=scope+'No buys returned in this window. Try a longer window.';return}
  if(trades.some(t=>t.from_token_address!==USDC||t.to_token_address===USDC)){status.textContent=scope+'Unsupported pair. Choose a pool where buys spend Solana USDC.';return}
  const sample=trades.slice(0,20),rows=[];
  const counts=new Map();
  for(const t of trades)counts.set(t.tx_hash,(counts.get(t.tx_hash)||0)+1);
  let failures=0;
  for(const t of sample){
   if(!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(t.tx_hash)||!/^\d+(\.\d{1,6})?$/.test(t.from_token_amount))throw Error();
   const r={pool,sig:t.tx_hash,slot:t.block_number,from:t.from_token_address,to:t.to_token_address,fromAmount:t.from_token_amount,toAmount:t.to_token_amount};
   status.textContent='Reading transaction '+(rows.length+1)+' of '+sample.length+'…';
   const p=counts.get(r.sig)===1&&failures<2?await read(r):null;
   if(!p&&counts.get(r.sig)===1)failures++;
   rows.push({...classify(r,p),sig:r.sig,amount:Math.round(+r.fromAmount*1e6),read:!!p});
   if(p)await new Promise(resolve=>setTimeout(resolve,180));
  }
  const sum=list=>list.reduce((a,r)=>a+r.amount,0);
  const total=sum(rows),routed=rows.filter(r=>r.traced),value=sum(routed);
  const missing=rows.filter(r=>!r.read).length;
  const unresolved=rows.filter(r=>!r.traced&&r.state!=='RETAINED');
  status.textContent=scope+'Sample of '+rows.length+' out of '+trades.length+' returned buys · '+unresolved.length+' unresolved ('+missing+' unread or ambiguous) · feed coverage may be partial.';
  out.innerHTML='<div class="verdict"><p class="big">'+(value&&total?fmt(100*value/total)+'%'+(rows.length<10?' <small>(small)</small>':''):'No route confirmed')+'</p>'+
   '<p>'+fmt(value/1e6)+' of '+fmt(total/1e6)+' USDC in sampled buys went straight back out to a second swap. '+rows.filter(r=>r.state==='RETAINED').length+' retained in the transaction; '+fmt(sum(unresolved)/1e6)+' USDC unresolved.</p>'+
   '<p class="note">Only matched transfers count. Unresolved buys stay in the total and may include other routes. See the method below.</p></div>'+
   '<div class="table-wrap"><table><thead><tr><th>USDC</th><th>Result</th><th>Transaction</th></tr></thead><tbody>'+
   rows.map(r=>'<tr><td>'+fmt(r.amount/1e6)+'</td><td>'+(r.traced?'Routed':r.state==='RETAINED'?'Retained in transaction':r.read?'Unresolved':'Unread / ambiguous')+'</td><td><a target="_blank" rel="noopener" href="https://explorer.solana.com/tx/'+r.sig+'">'+r.sig.slice(0,10)+'…</a></td></tr>').join('')+'</tbody></table></div>';
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(button.disabled)return;
  const controls=[...form.elements,$('pool'),$('win')];controls.forEach(c=>c.disabled=true);
  const pool=$('pooladdr').value.trim(),hours=Number($('hours').value),through=Date.now();
  try{await run(pool,hours,through)}
  catch{
   status.textContent=poolName(pool)+' · '+pool+' · last '+hours+' hours · '+utc(through-hours*3600000)+' to '+utc(through)+' UTC. Trade data unavailable. Retry or use the recorded example below.';
  }
  finally{controls.forEach(c=>c.disabled=false)}
 });
})();
