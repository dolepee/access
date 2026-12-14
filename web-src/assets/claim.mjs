export const TICKERS=["tslax","nvdax","aaplx","orclx"];
export const SCOPES={tslax:["tslax"],nvdax:["nvdax"],aaplx:["aaplx"],orclx:["orclx"],primary:["tslax","nvdax"],observed_all:TICKERS,observed_without_apple:["tslax","nvdax","orclx"]};
export const WINDOWS={
 A:{label:"Before US market open",start:"2026-12-14T10:30:00Z",end:"2026-12-14T11:30:00Z"},
 B:{label:"After US market open",start:"2026-12-14T14:30:00Z",end:"2026-12-14T15:30:00Z"}
};
const f6=new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:6});
const commas=new Intl.NumberFormat("en-US");
export function toMicro(s) {
 const m=/^(\d+)(?:\.(\d{1,6}))?$/.exec(s);
 if(!m)throw Error("Expected a plain decimal amount in USDC");
 return BigInt(m[1])*1000000n+BigInt((m[2]??"").padEnd(6,"0"));
}
export function summarize(rows){
 const b={buyCount:0,matchedCount:0,retainedCount:0,unresolvedCount:0};
 const d={totalMicroUsdc:0n,matchedMicroUsdc:0n,retainedMicroUsdc:0n,unresolvedMicroUsdc:0n};
 for(const r of rows){
  const map={PASS_THROUGH:"matched",RETAINED:"retained",UNRESOLVED:"unresolved"};
  const k=map[r.state];
  if(!k)throw Error("Unknown classification");
  const amount=BigInt(r.amount);
  if(amount<=0n)throw Error("Nonpositive buy amount");
  b.buyCount++;b[k+"Count"]++;d.totalMicroUsdc+=amount;d[k+"MicroUsdc"]+=amount;
 }
 return {...b,...Object.fromEntries(Object.entries(d).map(([k,v])=>[k,String(v)]))};
}
export function bounds(s){
 const d=BigInt(s.totalMicroUsdc);
 if(!d)return null;
 const m=BigInt(s.matchedMicroUsdc),u=BigInt(s.unresolvedMicroUsdc),n=BigInt(s.retainedMicroUsdc);
 if(m+u+n!==d||[m,u,n].some(v=>v<0n))throw Error("Volume columns do not reconcile");
 return {low:m, high:m+u, d};
}
export function percent(n,d){
 const precision=10000n;
 const x=(200n*n*precision+d)/(2n*d);
 return (x/precision).toString()+"."+(x%precision).toString().padStart(4,"0")+"%";
}
export function scopeComparison(a,b){
 const x=bounds(a),y=bounds(b);
 if(!x||!y)return "not-enough-observations";
 if(x.low*y.d>y.high*x.d)return "lower-within-observed-bounds";
 if(y.low*x.d>x.high*y.d)return "higher-within-observed-bounds";
 return "overlap";
}
export function scopeState(packet,requested){
 const scope=Object.hasOwn(packet.scopes,requested.scope)?packet.scopes[requested.scope]:null;
 const w=scope&&Object.hasOwn(scope.windows,requested.window)?scope.windows[requested.window]:null;
 if(!w)return null;
 const valid=!requested.receipt||w.receiptIds.includes(requested.receipt);
 if(!valid)return null;
 const receipt=requested.receipt||w.receiptIds[0]||null;
 const premise=requested.premise??"original";
 if(premise!=="original"&&(requested.scope!=="tslax"||!packet.tslaStress||!Object.hasOwn(packet.tslaStress.options,premise)))return null;
 return {scope:requested.scope,window:requested.window,receipt,premise,anchor:requested.anchor==="#transactions"&&receipt?"#transactions":null};
}
export function pinnedURL(origin,snapshot,state){
 const u=new URL("/claim/",origin);
 u.searchParams.set("snapshot",snapshot);
 u.searchParams.set("scope",state.scope);
 u.searchParams.set("window",state.window);
 if(state.receipt)u.searchParams.set("receipt",state.receipt);
 if(state.premise&&state.premise!=="original")u.searchParams.set("premise",state.premise);
 if(state.anchor==="#transactions")u.hash=state.anchor;
 return u;
}
const esc=(v)=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const lookup={PASS_THROUGH:"Matched onward",RETAINED:"No onward observed",UNRESOLVED:"Unresolved"};
const coin=(m)=>f6.format(Number(BigInt(m))/1e6);
const utc=(iso)=>iso?iso.slice(11,19)+" UTC":"none observed";
const tlabel=(a)=>a.start.slice(11,16)+" to "+a.end.slice(11,16)+" UTC";
const short=(a)=>a.slice(0,8)+"…"+a.slice(-4);
export function scopeText(code){
 return ({
 "lower-within-observed-bounds":"The later upper bound is below the earlier lower bound in this observed scope.",
 "higher-within-observed-bounds":"The later lower bound is above the earlier upper bound in this observed scope.",
 "overlap":"The ranges overlap. These observations cannot establish a change in onward share.",
 "not-enough-observations":"At least one window has no observed buys. There is no comparison to make."
 })[code];
}
export function caseExport(packet,state,origin){
 const s=packet.scopes[state.scope], cur=s.windows[state.window], b=bounds(cur);
 const w=packet.windows[state.window];
 return {format:"Access claim receipt v1",snapshot:packet.snapshot,scope:state.scope,scopeLabel:s.title,primary:s.primary,selectedWindow:state.window, windowUtc:{start:w.start,endExclusive:w.end},
  selection:pinnedURL(origin,packet.snapshot,state).href,
  observed:cur,bounds:b?{confirmedNumerator:String(b.low),possibleNumerator:String(b.high),denominator:String(b.d),meaning:"Sensitivity under recorded labels only. Not a confidence interval or exhaustive upper bound; missed instructions and feed trades are not included."}:null,
  comparativeAssessment:scopeComparison(s.windows.A,s.windows.B),windows:s.windows,pools:s.keys.map(k=>packet.pools[k]),
  selectedReceipt:packet.receipts[state.receipt]??null,sources:packet.sources,
  coverageEvidence:packet.coverageEvidence?{savedIndex:packet.coverageEvidence.monday,appleEarly:state.scope==="aaplx"&&state.window==="A"?packet.coverageEvidence.appleEarly:null}:null,
  separateStressTest:state.scope==="tslax"&&state.premise!=="original"&&packet.tslaStress?{premise:state.premise,proof:packet.tslaStress.source,sha256:packet.tslaStress.sourceSha256,later:packet.tslaStress.options[state.premise],earlier:packet.tslaStress.early,asymmetric:true}:null,
  exploratoryCase:state.scope==="aaplx"&&packet.apple?{role:packet.apple.role,alternateEvidence:packet.apple.source,sha256:packet.apple.sourceSha256}:null,
  limitation:"Snapshot of observed GeckoTerminal rows. Monday counts replay saved labels, not all original instructions. Matching is a strict same-transaction non-USDC onward route pattern. Negative results cover the inner transfer instructions checked, not actual retention. No proof of intent, ownership, fraud or demand."};
}
function boot(){
 const $=(id)=>document.getElementById("claim-"+id);
 const packet=JSON.parse($("data").textContent);
 const scopeSel=$("scope"),windowSel=$("window");
 const startURL=new URL(location.href);
 const origins=location.origin;
 function fail(msg){
  $("status").textContent=msg;
  const safe=document.createElement("a");
  safe.href="/claim/";safe.textContent="Open this available snapshot";
  $("status").append(" ",safe);
  $("copy").disabled=$("export").disabled=scopeSel.disabled=windowSel.disabled=true;
 }
 if(startURL.searchParams.has("snapshot")&&startURL.searchParams.get("snapshot")!==packet.snapshot){ fail("This exact snapshot is not available in this build.");return; }
 const names={tslax:"Tesla · TSLAx",nvdax:"NVIDIA · NVDAx",aaplx:"Apple · AAPLx",orclx:"Oracle · ORCLx",primary:"TSLAx + NVDAx · primary",observed_all:"Four pools · exploratory",observed_without_apple:"Three pools · no Apple"};
 for(const key of Object.keys(packet.scopes))scopeSel.add(new Option(names[key],key));
 for(const [k,value] of Object.entries(packet.windows))windowSel.add(new Option(tlabel(value).replace(" UTC",""),k));
 let state=scopeState(packet,{scope:startURL.searchParams.get("scope")??"tslax",window:startURL.searchParams.get("window")??"B",receipt:startURL.searchParams.get("receipt"),premise:startURL.searchParams.get("premise"),anchor:startURL.hash});
 if(!state){fail("The link does not identify a valid scope, window and receipt in this snapshot.");return;}
 scopeSel.value=state.scope;windowSel.value=state.window;
 const metrics=[
 ["Gross observed buy input","totalMicroUsdc","buyCount"],
 ["Matched onward","matchedMicroUsdc","matchedCount"],
 ["No onward observed","retainedMicroUsdc","retainedCount"],
 ["Unresolved","unresolvedMicroUsdc","unresolvedCount"]
 ];
 const interval=(data)=>{
  const a=bounds(data);
  return a?percent(a.low,a.d)+" to "+percent(a.high,a.d):"No observed buys";
 };
 function cite(){
  const x=packet.scopes[state.scope],s=x.windows[state.window],w=packet.windows[state.window],b=bounds(s);
  const proof=packet.receipts[state.receipt];
  const headline=b?x.title+", "+tlabel(w)+" on 14 Dec 2026: "+percent(b.low,b.d)+" of "+coin(s.totalMicroUsdc)+" USDC in observed buy input matched the strict onward-route test; "+coin(s.unresolvedMicroUsdc)+" USDC remains unresolved.":"No buys were observed in this feed window for "+x.title+". This is not proof of zero market activity.";
  const note=b?"Across observed rows, the sensitivity bounds are "+interval(s)+". These are conditional on recorded labels, not a confidence interval or a correction for missed instructions or trades.":"This window has no observed buy denominator, so a share cannot be calculated.";
  const extra=state.premise!=="original"&&state.scope==="tslax"?"Separate, later-only eight-transaction sensitivity check ("+state.premise+"); the original observations and earlier window above are unchanged.":null;
  return [headline,note,extra,"Source: CoinGecko GeckoTerminal observed Solana pool feed, Access saved labels. "+pinnedURL(origins,packet.snapshot,state).href,proof?"Selected transaction: "+proof.sourceExplorer:null].filter(Boolean).join("\n");
 }
 const buys=n=>commas.format(n)+(n===1?" buy":" buys");
 function draw(){
  const scope=packet.scopes[state.scope],w=packet.windows[state.window],s=scope.windows[state.window],a=scope.windows.A,b=scope.windows.B;
  const p=scope.keys.map(k=>packet.pools[k]);
  const u=pinnedURL(origins,packet.snapshot,state);
  history.replaceState(null,"",u);
  $("identity").innerHTML=p.map(x=>'<p class="claim-identity-row"><strong>'+esc(x.label)+'</strong> <a href="https://www.geckoterminal.com/solana/pools/'+esc(x.address)+'" title="'+esc(x.address)+'">Pool '+esc(short(x.address))+'</a> <a href="https://explorer.solana.com/address/'+esc(x.mint)+'" title="'+esc(x.mint)+'">Mint '+esc(short(x.mint))+'</a></p>').join("");
  const observation=s.buyCount?commas.format(s.matchedCount)+" of "+commas.format(s.buyCount)+" observed buys matched the onward rule.":"No buys observed in this feed window.";
  $("caption").innerHTML='<strong class="claim-observation">'+esc(observation)+'</strong> <span>'+esc((scope.primary?"Primary study":"Exploratory scope")+" · 14 Dec 2026 · "+tlabel(w)+(s.buyCount?" · observed "+s.first.slice(11,19)+" to "+s.last.slice(11,19)+" UTC.":"."))+'</span>';
  if(s.buyCount && state.scope==="tslax"){
    const context=document.createElement("p");
    context.className="claim-scope-context";
    const chain=s.coverage.tslax?.rpcBuys;
    context.textContent="TSLAx / USDC · "+commas.format(s.buyCount)+" observed feed buys, "+commas.format(s.unresolvedCount)+" unresolved. "+(Number.isFinite(chain)?"A separate saved Solana index counted "+commas.format(chain)+". ":"")+"A strict match swaps to a third mint in the same transaction; returns to USDC are excluded. Historical coverage only.";
    $("caption").append(context);
  }
  $("metrics").innerHTML=metrics.map(([label,key,count],i)=>{
   const kind=["gross","matched","retained","unresolved"][i];
   const fill=s.buyCount&&i?'<meter min="0" max="100" value="'+percent(BigInt(s[key]),BigInt(s.totalMicroUsdc)).slice(0,-1)+'" aria-label="'+esc(label)+' share of observed USDC"></meter>':"";
   const share=s.buyCount&&i?" · "+percent(BigInt(s[key]),BigInt(s.totalMicroUsdc)):"";
   return '<div class="claim-metric" data-kind="'+kind+'"><span class="claim-metric-label">'+esc(label)+'</span><strong>'+(s.buyCount?esc(coin(s[key]))+' <small>USDC</small>':'—')+'</strong><span class="claim-metric-count">'+buys(s[count])+share+'</span>'+fill+'</div>';
  }).join("");
  const val=bounds(s);
  $("bounds").innerHTML=val?'<strong>'+esc(interval(s))+'</strong><p>Confirmed matched input ÷ all observed input, up to (matched + unresolved input) ÷ all observed input. These are sensitivity ranges under the recorded classification, not a confidence interval or a complete upper bound on all routes. They do not account for missed instructions or feed trades.</p>':
   '<strong>Not calculable</strong><p>No observed buy denominator. No inference of zero trading activity.</p>';
  const alt=state.window==="A"?"B":"A";
  const alternative=scopeState(packet,{scope:state.scope,window:alt,premise:state.premise});
  $("control").innerHTML='<p><strong>Before open:</strong> '+esc(interval(a))+' · '+commas.format(a.buyCount)+' buys.<br><strong>After open:</strong> '+esc(interval(b))+' · '+commas.format(b.buyCount)+' buys.</p><p class="claim-result">'+esc(scopeText(scopeComparison(a,b)))+'</p><a data-claim-window="'+alt+'" href="'+esc(pinnedURL(origins,packet.snapshot,alternative))+'">Inspect '+esc(packet.windows[alt].label.toLowerCase())+'</a>';
  const all=packet.scopes.observed_all, no=packet.scopes.observed_without_apple;
  const allText=scopeComparison(all.windows.A,all.windows.B),noText=scopeComparison(no.windows.A,no.windows.B);
  $("scope-note").innerHTML='<p><strong>All four:</strong> '+esc(interval(all.windows.A))+' before, '+esc(interval(all.windows.B))+' after. '+esc(scopeText(allText))+'</p><p><strong>Exclude Apple:</strong> '+esc(interval(no.windows.A))+' before, '+esc(interval(no.windows.B))+' after. '+esc(scopeText(noText))+'</p>';
  $("scope-note").innerHTML+=["observed_all","observed_without_apple","primary"].map(k=>'<a class="claim-chip" data-claim-scope="'+k+'" aria-current="'+(state.scope===k?"true":"false")+'" href="'+esc(pinnedURL(origins,packet.snapshot,scopeState(packet,{scope:k,window:state.window})))+'">'+esc(packet.scopes[k].title)+'</a>').join(" ");
  if(!s.receiptIds.length)$("receipts").innerHTML="<p>No recorded receipt for this scope and window.</p>";
  else $("receipts").innerHTML=s.receiptIds.map(id=>{
   const x=packet.receipts[id];
   const next=pinnedURL(origins,packet.snapshot,{...state,receipt:id});
   return '<a class="claim-receipt-choice" data-claim-receipt="'+esc(id)+'" aria-current="'+(id===state.receipt?"true":"false")+'" href="'+esc(next)+'"><span>'+esc(packet.pools[x.ticker].label)+' · '+esc(lookup[x.state])+'</span><strong>'+esc(coin(x.inputMicroUsdc))+' USDC</strong><small>'+esc(utc(x.ts))+'</small></a>';
  }).join("");
  const stress=state.scope==="tslax"?packet.tslaStress:null;
  if(stress){
   const inspection=stress.inspection;
   const cur=stress.options[state.premise];
   const intervalStress=(x)=>percent(BigInt(x.numeratorLow),BigInt(x.denominator))+" to "+percent(BigInt(x.numeratorHigh),BigInt(x.denominator));
   const separated=BigInt(stress.early.numeratorLow)*BigInt(cur.denominator)>BigInt(cur.numeratorHigh)*BigInt(stress.early.denominator);
   const links=Object.entries({original:"Original reported bounds",strict:"Resolve 8, exclude USDC returns",any:"Resolve 8, include USDC returns"}).map(([k,name])=>'<a class="claim-chip" data-claim-premise="'+k+'" aria-current="'+(state.premise===k?"true":"false")+'" href="'+esc(pinnedURL(origins,packet.snapshot,{...state,premise:k}))+'">'+esc(name)+'</a>').join(" ");
   $("control").innerHTML+='<details class="claim-premise"'+(state.premise!=="original"?" open":"")+'><summary>What if USDC returns count?</summary><p><strong>Separate exploratory check, not a reclassification.</strong> We checked the eight largest by USDC input of 56 later unresolved buys, not a random sample. Six returned to USDC ('+coin(inspection.returnedUsdcMicroUsdc)+' USDC); two showed no onward transfer ('+coin(inspection.noOnwardMicroUsdc)+' USDC). The other 48 remain unresolved.</p>'+links+'<p><strong>Earlier, unchanged:</strong> '+intervalStress(stress.early)+'<br><strong>Later, selected premise:</strong> '+intervalStress(cur)+'</p><p class="claim-result">'+(separated?"The ranges separate under this later-only non-USDC stress test.":"The ranges overlap under this selection.")+'</p><p>Only the later window changes. This is not a like-for-like broader definition study or a population inference. <a href="'+esc(stress.source)+'" download>Download the eight finalized chain receipts</a>.</p></details>';
  }
  const appleCase=$("case");
  if(appleCase){
   const apple=state.scope==="aaplx"?packet.apple:null;
   appleCase.innerHTML=apple?'<h2>Apple: one displayed name, five mint addresses</h2><p>Exploratory case, not headline evidence. All 12 observed early AAPLx buys matched the rule. Four of these destination mints were created inside a sampled transaction.</p><ol class="claim-mints">'+apple.destinations.map(d=>'<li><div><strong>'+esc(d.name)+'</strong> <a href="https://explorer.solana.com/address/'+esc(d.mint)+'" title="'+esc(d.mint)+'">'+esc(short(d.mint))+'</a></div><span>'+buys(d.matchedBuyCount)+' · '+esc(coin(d.matchedMicroUsdc))+' USDC</span></li>').join("")+'</ol><p>Mint address identifies the asset; the shared display name does not. '+esc(apple.threshold)+'</p><p><a href="'+esc(pinnedURL(origins,packet.snapshot,{scope:"aaplx",window:"A",receipt:apple.strongest,anchor:"#transactions"}))+'">Inspect the largest Apple receipt</a> · <a href="'+esc(apple.source)+'" download>Download the independently checked proofs</a>.</p><details><summary>Later control transactions</summary><ul>'+apple.controls.map(x=>'<li><a href="'+esc(x.sourceExplorer)+'">'+esc(short(x.sig))+'</a>: '+esc(x.notes)+'</li>').join("")+'</ul></details>':"";
  }
  const r=packet.receipts[state.receipt];
  if(!r)$("receipt").innerHTML="";
  else $("receipt").innerHTML='<p class="claim-chip">'+esc(lookup[r.state])+'</p><dl><dt>Buy input</dt><dd>'+esc(coin(r.inputMicroUsdc))+' USDC</dd><dt>Stock output</dt><dd>'+esc(r.stockAmount)+' '+esc(packet.pools[r.ticker].label)+'</dd><dt>Timestamp and slot</dt><dd>'+esc(r.ts)+' · '+commas.format(r.slot)+'</dd><dt>Pool</dt><dd><code>'+esc(r.pool)+'</code></dd><dt>Signature</dt><dd><code>'+esc(r.sig)+'</code></dd>'+(r.trace?'<dt>Destination mint</dt><dd><code>'+esc(r.trace.destinationMint)+'</code></dd><dt>Stock received / into next vault (raw units)</dt><dd>'+commas.format(BigInt(r.trace.receivedRaw))+' / '+commas.format(BigInt(r.trace.vaultRaw))+'</dd>':'')+'</dl><p><a href="'+esc(r.sourceExplorer)+'">Open exact Solana receipt</a> · <a href="'+esc(r.recorded)+'">Open all buys in this pool/window</a></p>';
  if(r?.verifiedApple)$("receipt").innerHTML+='<p>Independent Apple proof: '+commas.format(BigInt(r.verifiedApple.otherRaw))+' raw AAPLx units went to a different recipient. The measurement does not assign that transfer a purpose.'+(r.verifiedApple.created?' The destination mint was created in this transaction.':'')+'</p>';
  const coverage=Object.entries(s.coverage).map(([k,l])=>packet.pools[k].label+" feed "+l.feedBuys+" / separate Solana count "+l.rpcBuys).join(" · ");
  $("source").innerHTML='<p>'+esc(coverage)+'. The feed, not the separate Solana count, is the denominator. Exact second swaps back to USDC do not count under the strict non-USDC route test. “No onward observed” means no onward transfer detected in the instructions checked, not verified retention. The legacy projector reads inner token transfers only, so a top-level onward transfer may be missed. No affected row count is known. No claim about intent, ownership, fraud, demand or full market coverage.</p><p>Monday rechecks saved labels. Sunday ships complete instruction projections for its 125 rows. The <a href="'+esc(packet.sources.windowLock)+'">window and pool choices</a> and <a href="'+esc(packet.sources.priorClassifier)+'">classifier code</a> existed before capture. <a href="'+esc(packet.sources.releaseMerge)+'">Release-branch merge</a> and the <a href="'+esc(packet.sources.finalDocumentation)+'">final methodology amendment</a> occurred during the first Monday window. Raw polls and last-page saturation logs are not preserved; exhaustive provider coverage or its stated exclusion rule cannot be independently verified. <a href="'+esc(packet.sources.raw)+'">Pinned feed extract</a> · <a href="'+esc(packet.sources.classified)+'">Recorded labels</a> · <a href="'+esc(packet.sources.classifier)+'">Classifier</a> · <a href="'+esc(packet.sources.policy)+'">Pre-registered scope</a> · <a href="https://www.coingecko.com/">CoinGecko</a> via <a href="https://www.geckoterminal.com/">GeckoTerminal</a>.</p>';
  const evidence=packet.coverageEvidence;
  if(evidence){
   const m=evidence.monday,x=evidence.appleEarly;
   $("source").innerHTML+='<p><strong>Saved chain index cross-check:</strong> '+commas.format(m.feedRows)+' of '+commas.format(m.rpcRows)+' saved buys matched the feed ('+percent(BigInt(m.feedRows),BigInt(m.rpcRows))+' by row, '+percent(BigInt(m.feedMicroUsdc),BigInt(m.rpcMicroUsdc))+' by USDC input). Neither source enumerates the whole market. The nine additional finalized Tesla buys are a separate cross-check, not part of the original denominator. <a href="'+esc(m.source)+'" download>Inspect the coverage evidence</a>.</p>';
   if(state.scope==="aaplx"&&state.window==="A"){
    $("source").innerHTML+='<p><strong>One independently checked Apple pool-hour:</strong> '+x.successful+' successful finalized transactions were read; '+x.trades+' affected the selected vault pair and matched feed rows exactly ('+x.buys+' buys, '+x.sells+' sells). The other '+x.noVaultTransfers+' had no transfer in the selected pair. This does not verify other pools or hours. <a href="'+esc(x.source)+'" download>Inspect the Apple hour check</a>.</p>';
   }
  }
  $("status").textContent="";
 }
 function update(next){
  if(next.scope===state.scope&&!next.premise)next.premise=state.premise;
  const v=scopeState(packet,next);
  if(!v)return;
  state=v;scopeSel.value=state.scope;windowSel.value=state.window;draw();
 }
 scopeSel.addEventListener("change",()=>update({scope:scopeSel.value,window:state.window}));
 windowSel.addEventListener("change",()=>update({window:windowSel.value,scope:state.scope}));
 for(const name of ["receipts","control","scope-note"]){
  $(name).addEventListener("click",e=>{
   const a=e.target.closest("a[data-claim-receipt],a[data-claim-window],a[data-claim-scope],a[data-claim-premise]");
   if(!a||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
   e.preventDefault();
   const receipt=a.dataset.claimReceipt??null;
   update({scope:a.dataset.claimScope??state.scope,window:a.dataset.claimWindow??state.window,receipt,premise:a.dataset.claimPremise,anchor:receipt?"#transactions":null});
   if(receipt)$("receipt").focus({preventScroll:true});
  });
 }
 $("copy").addEventListener("click",async()=>{
  const c=cite();
  try{await navigator.clipboard.writeText(c);$("status").textContent="Copied finding and exact replay link.";}
  catch{$("status").textContent=c;}
 });
 $("export").addEventListener("click",()=>{
  const receipt=caseExport(packet,state,origins);
  const url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)+"\n"],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="access-"+packet.snapshot+"-"+state.scope+"-"+state.window+".json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
  $("status").textContent="Downloaded a cited JSON replay receipt.";
 });
 draw();
 if(state.anchor)requestAnimationFrame(()=>{document.getElementById("transactions")?.scrollIntoView();$("receipt").focus({preventScroll:true});});
}
if(typeof document!=="undefined")boot();
