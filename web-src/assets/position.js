(()=>{
const $=id=>document.getElementById(id);
const {tokens,records}=JSON.parse($('pos-data').textContent);
const sym=$('holding-token'),qty=$('quantity'),goal=$('bill');
const token=s=>tokens.find(t=>t.symbol===s);
const saved=s=>records.find(t=>t.symbol===s);
const label=t=>t.issuer==='xstock'?'xStocks':'Ondo';
const money=n=>n==null?'Unknown':n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const out=q=>q?.out?Number(q.out)/1e6:null;
const time=q=>q?.at?q.at.slice(11,19)+' UTC':'';
const reason=q=>({ABOVE_SUPPLY:'Quantity exceeds observed Solana supply',HOURS:'Market-hours response',NO_MAKER:'No market maker quoted',RATE_LIMIT:'Rate limited',PAUSED:'Mint paused',ZERO_SUPPLY:'Zero supply',BELOW_PRECISION:'Below one raw unit',RPC_UNAVAILABLE:'Solana mint check unavailable',RPC_RATE_LIMIT:'Solana RPC rate limited',RPC_ACCESS_DENIED:'Solana RPC access unavailable',RPC_CONFIGURATION:'Solana mint check not configured',LIVE_DISABLED:'Live quotes are turned off',LIVE_NOT_READY:'Live quotes are not configured',LIVE_PILOT_SCOPE:'Live pilot covers one AAPLx only',LIVE_BUDGET_EXHAUSTED:'Live quote limit reached',SINGLE_QUOTE:'Single quote only',PROVIDER_ACCESS_DENIED:'Live quote provider access unavailable',UNIT_UNKNOWN:'Active Solana display multiplier could not be verified',INVALID_QUANTITY:'Invalid quantity'}[q?.reason]||'No confirmed quote');
const make=(tag,value,parent)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el};
const validGoal=()=>/^\d{1,9}(\.\d{1,2})?$/.test(goal.value)&&Number(goal.value)>0;
const pilotSymbol='aaplx';
let current=null,live=false,seq=0,controller,quotePauseUntil=0;
const arriving=new URL(location.href);
const archiveContext=arriving.searchParams.get('view')==='archive'||arriving.hash==='#archived-quotes';
const base=new URL(location.href);base.search='';base.hash='';
const shareURL=()=>base.href+'?snapshot=20261213&token='+sym.value+'&target='+goal.value;
function setURL(url){
 if(location.protocol==='file:'||archiveContext||new URL(location.href).searchParams.get('view')==='archive'||location.hash==='#archived-quotes')return;
 const updated=new URL(url);if(location.hash==='#sell-balance')updated.hash=location.hash;
 history.replaceState(null,'',updated);
}
function invalidate(){
 seq++;controller?.abort();$('check').disabled=false;current=null;$('output').hidden=true;
 $('share-status').textContent='';setURL(base.href);
 for(const b of $('samples').querySelectorAll('button'))b.setAttribute('aria-pressed','false');
 $('progress').textContent='Check one AAPLx live, or choose a recorded example.';
}
function load(s){
 invalidate();sym.value=s;qty.value='10';current=saved(s);live=false;
 if(!current)return;
 $('progress').textContent='';
 for(const b of $('samples').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.symbol===s));
 render();
}
function render(){
 if(!current)return;
 const r=current, d=r.check||r, a=out(d.full),b=out(d.second), u=d.unit?.out?d.unit:r.unit;
 const estimate=out(u)==null?null:out(u)*Number(r.units);
 const target=validGoal()?Number(goal.value):null;
 const pilot=live&&d.repeatStatus?.reason==='SINGLE_QUOTE';
 const known=a!=null&&b!=null, gap=known?Math.abs(b-a):null;
 const lag=known?Math.abs(Date.parse(d.second.at)-Date.parse(d.full.at))/1000:null;
 $('output').hidden=false;
 $('pos-card').hidden=!known||target===null;
 $('link-pos').hidden=live||target===null||location.protocol==='file:';
 if(!live)setURL(target===null?base.href:shareURL());
 $('stamp').textContent=(live?'Live check':'Recorded')+' · '+d.observed.slice(0,10)+' · '+r.units+' '+r.symbol.toUpperCase();
 $('pos-total').textContent=known?money(Math.min(a,b))+' USDC':a!=null?money(a)+' USDC':'Unknown';
 $('context').textContent=known?'Lower of two quotes, '+lag.toFixed(1)+' seconds apart. Neither is guaranteed.':a!=null?'One full quote only. A second result is missing.':reason(d.full||d)+'. No zero assumed.';
 if(pilot){
   $('context').textContent='One unsigned quote in the live pilot. No repeat or trade was requested.';
 }else if(live && d.repeatStatus?.attempted===false){
   $('context').textContent=(d.full?.out?'One full quote only. ':'')+'No repeat was requested after the '+d.repeatStatus.step+' returned '+reason(d.repeatStatus).toLowerCase()+'.';
 }
 let verdict='Enter a positive target with up to two decimal places.';
 if(target!==null){
   if(pilot)verdict='One live quote, not an execution';
   else if(!known)verdict='Coverage unconfirmed';
   else {
    const k=[a,b].filter(x=>x>=target).length;
    verdict=['Neither quote met the target','Only one quote met the target','Both quotes met the target'][k];
    const diff=Math.min(a,b)-target;
    $('context').textContent='Lower quote · '+(diff===0?'exactly on target':(Math.abs(diff)<.01?'<0.01':money(Math.abs(diff)))+' USDC '+(diff<0?'short':'above target'))+' · '+lag.toFixed(1)+'s between checks';
   }
 }
 $('outcome').textContent=verdict;
 const bars=$('bars');bars.replaceChildren();
 const peak=Math.max(estimate||0,a||0,b||0,0.000001);
 const entries=pilot?[['Unsigned quote · '+time(d.full),a]]:[['One-token quote × '+r.units,estimate],['First · '+time(d.full),a],['Repeat · '+time(d.second),b]];
 for(const [name,n] of entries){
  const row=make('div','',bars);row.className='pos-row';make('span',name,row);make('strong',money(n)+(n===null?'':' USDC'),row);
  const bar=make('div','',bars);bar.className='pos-meter';bar.setAttribute('aria-hidden','true');
  const fill=make('span','',bar);fill.style.width=(n||0)/peak*100+'%';if(name.startsWith('One'))fill.style.background='#939bb6';
 }
 $('difference').textContent=pilot?'This is one price observation for the exact mint, not a fill.':known?(gap===0?'The two quotes matched.':'The quotes differed by '+(gap<.01?'<0.01':money(gap))+' USDC.')+' Same mint and raw quantity.':(d.second?.reason?reason(d.second)+'. ':'')+'Unavailable quotes stay unknown.';
 if(known){
  const path=q=>[...new Set(q.path)].join(' + ')||q.router;
  const first=path(d.full),next=path(d.second);
  $('difference').textContent+=' '+(first===next?'Both used '+first+'.':'First via '+first+', then '+next+'.');
 }
 const pair=$('pair');pair.replaceChildren();
 const alt=records.find(t=>t.company===r.company&&t.mint!==r.mint);
 if(!live&&alt){
  const other=alt.check||alt;
  make('h3','Same company, different token',pair);
  const line=[other.full,other.second].filter(x=>x?.out).map(x=>money(out(x))).join(' and ');
  make('p',alt.symbol.toUpperCase()+' · '+label(alt)+' · '+(line?line+' USDC for 10 displayed tokens.':reason(other.full)+'.')+' This is a separate holding. The two tokens are not interchangeable.',pair);
  const btn=make('button','Inspect '+alt.symbol.toUpperCase()+' →',pair);btn.onclick=()=>{load(alt.symbol);sym.focus()};
 }
 const proof=$('proof');proof.replaceChildren();
 make('p',label(r)+' · '+r.company+' · Mint '+r.mint,proof);
 const link=make('a','CoinGecko · '+r.coinId,proof);link.href='https://www.coingecko.com/en/coins/'+r.coinId;
 make('p','Solana slot '+d.slot+' · '+d.decimals+' decimals · multiplier '+d.multiplier+' · supply '+d.supply+' raw units',proof);
 for(const [title,q] of [['One unit',u],['Full amount',d.full],['Router exclusion',d.restricted],['Repeat',d.second]]){
  if(q)make('p',[title,time(q),q.out?[q.router,...new Set(q.path)].join(' · '):reason(q),q.amount+' raw in',q.out?q.out+' micro-USDC out':''].filter(Boolean).join(' · '),proof);
 }
 if(d.restricted)make('p','Between the two default requests we also excluded '+d.full.router+'. The restricted request is separate from the two numbers above. A route change cannot establish the cause.',proof);
 if(u&&u!==d.unit)make('p','One-unit estimate uses the earlier observation at '+time(u)+' because the later unit check was unavailable.',proof);
}
for(const t of tokens.slice().sort((a,b)=>a.company.localeCompare(b.company)||a.symbol.localeCompare(b.symbol)))sym.add(new Option(t.company+' · '+label(t)+' · '+t.symbol.toUpperCase(),t.symbol));
make('span','Recorded examples',$('samples'));
for(const s of ['orclx','orclon','abtx','tslax']){
 const b=make('button',s.toUpperCase(),$('samples'));b.dataset.symbol=s;b.onclick=()=>load(s);
}
sym.onchange=()=>{if(saved(sym.value)&&qty.value==='10')load(sym.value);else invalidate()};
qty.oninput=invalidate;goal.oninput=()=>{$('share-status').textContent='';render()};
$('holding').onsubmit=async e=>{
 e.preventDefault();seq++;controller?.abort();$('check').disabled=false;
 // Never leave an old live quote visible or exportable during a new attempt.
 if(live){
  live=false;current=saved(sym.value)||null;
  $('share-status').textContent='';
  if(current)render();else $('output').hidden=true;
 }
 if(!validGoal()){$('progress').textContent='Enter a positive USDC target with up to two decimal places.';return}
 if(Date.now()<quotePauseUntil){
  $('progress').textContent='This tab is waiting until '+new Date(quotePauseUntil).toISOString().slice(11,19)+' UTC before another live request. Recorded examples are available now.';
  return;
 }
 const showUnavailable=message=>{
  const link=document.createElement('a');
  link.href='#archived-quotes';link.textContent='Use the recorded comparison';
  $('progress').replaceChildren(message+' No live result was substituted. ',link,' or choose a dated sell example.');
 };
 const n=seq,t=token(pilotSymbol),units='1';
 if(!t){showUnavailable('The supported pilot mint is not available.');return}
 controller=new AbortController();const own=controller;const timer=setTimeout(()=>own.abort(),42000);
 $('check').disabled=true;$('progress').textContent='Checking Solana supply, then a single unsigned quote if the live pilot is available.';
 try{
  const res=await fetch('/api/position?'+new URLSearchParams({mint:t.mint,units}),{signal:controller.signal});
  const data=await res.json();if(n!==seq)return;
  if(data.reason||data.mint!==t.mint||data.units!==units){showUnavailable(reason(data)+'.');return}
  const at=Date.parse(data.retryAt);
  if(Number.isFinite(at))quotePauseUntil=Math.max(quotePauseUntil,at);
  if(!data.full?.out){showUnavailable(reason(data.full||data)+'.');return}
  current=data;live=true;
  $('progress').textContent=quotePauseUntil>Date.now()?'Provider rate limit. No further quote was requested. Try the recorded examples now or check again after '+new Date(quotePauseUntil).toISOString().slice(11,19)+' UTC.':'';
  render();
 }catch{if(n===seq)showUnavailable('Live check unavailable.')}
 finally{clearTimeout(timer);if(n===seq)$('check').disabled=false}
};
$('link-pos').onclick=async()=>{const link=shareURL();try{await navigator.clipboard.writeText(link);$('share-status').textContent='Snapshot link copied. It includes your target.'}catch{$('share-status').textContent=link}};
$('receipt').onclick=()=>{
 if(!current)return;
 const blob=new Blob([JSON.stringify({version:'direct-sell/1',source:live?'live':'20261213',targetUSDC:validGoal()?goal.value:null,endpoint:'https://api.jup.ag/swap/v2/order',outputMint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',quotesOnly:true,observation:current},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='access-'+current.symbol+'-'+current.observed.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
$('pos-card').onclick=()=>{
 const r=current,d=r.check||r,canvas=document.createElement('canvas');
 canvas.width=1600;canvas.height=900;
 const c=canvas.getContext('2d'),ink='#101329',light='#c9cee6',white='#fff';
 const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
 const line=(s,x,y,size,color=white,weight=500,max=1400)=>{
  c.fillStyle=color;c.font=weight+' '+size+'px -apple-system, BlinkMacSystemFont, Arial, sans-serif';c.fillText(s,x,y,max);
 };
 rect(0,0,1600,900,ink);rect(84,68,16,45,'#9a9bff');
 line('Access',120,108,48,white,750);line('SOLANA   /   DIRECT SELL QUOTES',955,100,26,light,600,558);
 line(r.units+' '+r.symbol.toUpperCase()+'   ·   '+r.company+'   /   '+label(r),84,212,56,white,700);
 line($('outcome').textContent+' of '+money(Number(goal.value))+' USDC',84,275,38,light,500);
 const max=Math.max(out(d.full),out(d.second));
 [d.full,d.second].forEach((q,i)=>{
  const y=365+i*164,v=out(q);
  line((i?'REPEAT':'FIRST')+'   ·   '+time(q),84,y,26,light,650);
  line([q.router,...new Set(q.path)].join(' / '),770,y,26,light,500,730);
  line(money(v)+' USDC',84,y+78,56,white,700,620);
  rect(770,y+40,740,26,'#333856');rect(770,y+40,740*v/max,26,i?'#abb6ff':'#7787ff');
 });
 rect(84,695,1426,2,'#444966');
 line(d.observed.slice(0,10)+'   ·   Same mint and raw quantity   ·   Jupiter V2   ·   Quotes only, nothing executed',84,755,28,white,600);
 line(r.mint,84,817,25,light,400,945);line('CoinGecko   /   Solana RPC',1120,817,25,light,400,390);
 canvas.toBlob(blob=>{if(!blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='access-'+r.symbol+'-'+d.observed.slice(0,10)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)},'image/png');
};
const p=new URLSearchParams(location.search);
if(p.has('target'))goal.value=p.get('target');
if(archiveContext){
 sym.prepend(new Option('Choose a holding',''));
 const mint=p.get('mint');const matching=quotesMint(mint,p.get('company'));
 sym.value=matching?.symbol||'';
 $('output').hidden=true;
 $('progress').textContent='This is the separate sell-only tool. Choose your holding or a recorded example when needed.';
}else if(p.has('snapshot')&&(p.get('snapshot')!=='20261213'||!saved(p.get('token')))){invalidate();$('progress').textContent='Snapshot unavailable. Pick a recorded example.'}
else load(saved(p.get('token'))?.symbol||'orclx');
function quotesMint(mint,co){return mint&&co?tokens.find(t=>t.mint===mint&&t.company===co):null}
})();
