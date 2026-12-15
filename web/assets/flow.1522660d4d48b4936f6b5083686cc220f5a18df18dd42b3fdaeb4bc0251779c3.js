(()=>{
const $=id=>document.getElementById(id)
const {rows,buys}=JSON.parse($('flowdata').textContent)
const tickets=rows.filter(r=>'proof'in r)
const hits=new Set(tickets.filter(r=>r.proof).map(r=>r.sig))
const fmt=(n,d=2)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})
const cash=r=>fmt(r.usdc/1e6)
const stock=n=>(n/1e8).toFixed(8)
const tx=r=>'https://solscan.io/tx/'+r.sig
const link=a=>'<a href="https://solscan.io/account/'+a+'">'+a.slice(0,5)+'…'+a.slice(-4)+'</a>'
const url=new URL(location.href)
let wide=url.searchParams.get('window')==='wide'
let selected=tickets.find(r=>r.sig===url.searchParams.get('tx'))||tickets.find(r=>r.sig.startsWith('2QYmn'))
function sync(interacted=false){
 if(url.hash==='#monday'&&!interacted)return;
 if(url.hash==='#monday')url.hash='trace';
 url.searchParams.set('window',wide?'wide':'hour')
 url.searchParams.set('tx',selected.sig)
 history.replaceState(null,'',url)
 $('status').textContent=''
}
function chart(){
 const f=buys.filter(v=>wide||v.time.slice(11,16)>='10:30').reverse()
 const sum=l=>l.reduce((n,x)=>n+Math.round(Number(x.amount)*1e6),0)
 const matched=f.filter(v=>hits.has(v.sig)),m=sum(matched),total=sum(f)
 $('hour').setAttribute('aria-pressed',!wide)
 $('wide').setAttribute('aria-pressed',wide)
 $('numbers').innerHTML='<small>'+(wide?'03:00':'10:30')+'–11:30 UTC · '+matched.length+' of '+f.length+' buys</small><strong>'+fmt(100*m/total)+'%</strong>'+fmt(m/1e6)+' of '+fmt(total/1e6)+' USDC in buys shared a transaction with an HP purchase.'
 const scale=Math.max(...f.map(v=>Math.log1p(+v.amount)))
 $('plot').innerHTML=f.map(v=>'<i class="'+(hits.has(v.sig)?'hit':'')+'" style="height:'+Math.max(4,100*Math.log1p(+v.amount)/scale)+'%"></i>').join('')
 $('context').textContent=wide?'HP accounts for 5.39% of the full sample. Including other destinations, the checker links 15.94% to another swap. Narrow the window and the same eight trades account for 99.95%.':'Those eight trades clustered within eight minutes. Widen the window and their share falls to 5.39%. A pool’s buy volume alone tells us little about who kept the stock token.'
}
function receipt(){
 const r=selected
 Array.from($('tickets').children).forEach((b,i)=>b.setAttribute('aria-pressed',tickets[i]===r))
 const top='<small>'+r.time.slice(11,19)+' UTC　/　TSLAx buy　/　'+(r.proof?'HP match':'No HP match in feed')+'</small>'
 $('receipt').innerHTML=top+(r.proof?
 '<div class="route"><div>USDC into first pool<b>'+cash(r)+' USDC</b></div><span>→</span><div>TSLAx out<b>'+stock(r.raw)+' TSLAx</b></div><span>→</span><div>HP out of second pool<b>'+fmt(Number(r.hpOut))+' HP</b></div></div>'+
 '<p>The '+(r.temporary?'temporary ':'')+'account '+link(r.account)+' sent <b>'+stock(r.hpRaw)+' TSLAx</b> to the HP pool vault '+link(r.dest)+' and '+stock(r.residual)+' TSLAx to '+link(r.other)+'. That accounts for the entire incoming amount. '+(r.temporary?'The account opened and closed in this transaction.':'Its TSLAx balance started and ended at zero.')+'</p>':
 '<p>This '+(r.usdc/1e6).toFixed(6)+' USDC buy received '+stock(r.raw)+' TSLAx from the pool. We found no corresponding trade in the captured HP feed. What the buyer retained remains unknown.</p>')+
 '<a href="'+tx(r)+'">Inspect transaction on Solscan ↗</a>'
}
tickets.forEach(r=>{
 const b=document.createElement('button')
 b.textContent=cash(r);b.setAttribute('aria-label',cash(r)+' USDC at '+r.time.slice(11,19)+' UTC')
 b.onclick=()=>{selected=r;receipt();sync(true)}
 $('tickets').append(b)
})
$('wide').onclick=()=>{wide=true;chart();sync(true)}
$('hour').onclick=()=>{wide=false;chart();sync(true)}
$('share-monday').onclick=async()=>{
 const target=new URL("/flow/#monday",location.origin);
 const line="Access, 14 Dec 2026, TSLAx / USDC: confirmed third-mint matches were 3.1545% and 0.0008% of observed buy input. The recorded bounds overlap: 3.1545% to 16.0829% early and 0.0008% to 3.7814% later. These samples do not establish a change in onward share or demand. "+target.href;
 try{await navigator.clipboard.writeText(line);$('status-monday').textContent='Copied'}catch{$('status-monday').textContent=line}
}
$('share').onclick=async()=>{
 sync(true);
 const line=(location.hostname==='127.0.0.1'?'Local preview · ':'')+'One TSLAx / USDC pool on Solana, 13 Dec 2026. Eight buys also bought HP. Their share of observed buy volume was 99.95% over one hour and 5.39% over 8½ hours ending 11:30 UTC. Source: Access, GeckoTerminal + finalized Solana records. '+url.href.split('#')[0]+'#trace'
 try{await navigator.clipboard.writeText(line);$('status').textContent='Copied'}catch{$('status').textContent=line}
}
$('image').onclick=()=>{
 const c=document.createElement('canvas');c.width=1600;c.height=900
 const g=c.getContext('2d')
 g.fillStyle='#101329';g.fillRect(0,0,1600,900)
 function line(t,y,size,color='white'){g.fillStyle=color;g.font='600 '+size+'px Arial';g.fillText(t,80,y,1440)}
 line('Access    /    Solana    /    13 December 2026',92,34,'#76e6d4')
 line('Same eight buys. Two very different headlines.',200,64)
 line('Share of TSLAx / USDC buy volume linked to HP purchases in the same transaction',270,34)
 ;[['10:30–11:30 UTC     8 of 9 buys     99.95%',.9995],['03:00–11:30 UTC     8 of 125 buys     5.39%',.0539]].forEach(([s,n],i)=>{
 line(s,395+i*175,42);g.fillStyle='#747d9e';g.fillRect(80,425+i*175,1440,52);g.fillStyle='#76e6d4';g.fillRect(80,425+i*175,1440*n,52)})
 line('1,229.49 USDC in matched buys. One sampled pool. Ownership and intent unknown.',770,32)
 line('Access · Flow v1    /    CoinGecko GeckoTerminal trades + finalized Solana transactions',832,30,'#c3c6dc')
 const a=document.createElement('a');a.href=c.toDataURL();a.download='Access-TSLAx-20261213.png';a.click()
}
function screen(){
 const f=rows.filter(r=>['ticker','side','state'].every(k=>!$(k).value||r[k]===$(k).value))
 $('count').textContent=f.length?f.length+' trades · '+cash({usdc:f.reduce((s,v)=>s+v.usdc,0)})+' USDC · Open a row on Solscan':'No trades match. Try a different filter.'
 $('list').innerHTML=f.map(r=>'<a href="'+tx(r)+'"><span>'+r.time.slice(11,19)+'</span><span>'+r.ticker+' '+r.side+'</span><span>'+cash(r)+'</span><span>'+r.state+'</span></a>').join('')
}
for(const k of ['ticker','side','state'])$(k).onchange=screen
document.querySelector('a[href="#method"]').onclick=()=>{$('method').open=true}
$('wide').disabled=$('hour').disabled=false
chart();receipt();screen();sync()
})()
