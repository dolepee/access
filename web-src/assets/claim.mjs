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
export function readThreshold(value){
 if(typeof value!=="string"||!(/^(?:[0-9]{1,2}(?:\.[0-9]{1,2})?|100(?:\.0{1,2})?)$/).test(value)||Number(value)<=0)return null;
 return String(Number(value));
}
export function ruleResult(summary, threshold){
 const t=readThreshold(threshold);
 const b=bounds(summary);
 if(!b)return {status:"NO_OBSERVATIONS",verdict:"NO_OBSERVATIONS",state:"No observations",detail:"No observed buy volume in this window. The result does not imply zero market activity."};
 if(!t)return null;
 const [a,frac=""]=t.split(".");
 const min=BigInt(a)*100n+BigInt(frac.padEnd(2,"0"));
 if(b.low*10000n>=min*b.d)return {status:"SUPPORTED",verdict:"SUPPORTED",state:"Supported for this saved sample",detail:"The reported confirmed matches meet the threshold under the recorded onward rule. This is not a statement about all trading or buyer intent."};
 const even=b.high*10000n<min*b.d;
 return {status:"INSUFFICIENT_EVIDENCE",verdict:even?"ABOVE_RECORDED_RANGE":"UNCERTAIN",state:even?"Above this sample’s recorded range":"Inconclusive for this saved sample",detail:even?"Even treating every unresolved recorded buy as a match would not meet the threshold. The captured data do not establish a broader negative.":"Confirmed input is below the threshold, but unresolved volume could raise it above. The recorded evidence does not decide the claim."};
}
const idOK=id=>typeof id==="string"&&id.length<=100&&/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(id);
export async function loadArchivedClaim(entries,id,{resolveFetch=globalThis.fetch,crypt=globalThis.crypto}={}){
 if(!idOK(id)||!Array.isArray(entries))throw Error("Unrecognized archive");
 const entry=entries.find(x=>x.id===id);
 if(!entry||!(/^[a-f0-9]{64}$/).test(entry.sha256)||!Array.isArray(entry.files))throw Error("Unrecognized archive");
 const prefix="/claim/snapshots/"+id+"/";
 const r=await resolveFetch(prefix+"packet.json",{redirect:"error",signal:AbortSignal.timeout(8500),credentials:"omit"});
 if(!r.ok||!r.body)throw Error("Archive unavailable");
 const reader=r.body.getReader(), chunks=[];
 let size=0;
 while(true){
  const {value,done}=await reader.read();if(done)break;
  size+=value.byteLength;
  if(size>512000){await reader.cancel();throw Error("Archive exceeds review limit");}
  chunks.push(value);
 }
 const bytes=new Uint8Array(size);let offset=0;
 for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 const checksum=Array.from(new Uint8Array(await crypt.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
 if(checksum!==entry.sha256)throw Error("Archived claim digest mismatch");
 const packet=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 if(packet.snapshot!==id||packet.schemaVersion!==1||!packet.sources||!packet.scopes||!packet.windows||!packet.pools||!packet.receipts)throw Error("Invalid archive packet");
 const evidencePath=x=>{
   if(typeof x!=="string")return x;
   const name=x.split("/").at(-1);
   return entry.files.includes(name)&&x==="/claim/"+name?prefix+name:x;
 };
 if(packet.apple)packet.apple.source=evidencePath(packet.apple.source);
 if(packet.tslaStress)packet.tslaStress.source=evidencePath(packet.tslaStress.source);
 if(packet.appleLate){
  packet.appleLate.source=evidencePath(packet.appleLate.source);
  packet.appleLate.summarySource=evidencePath(packet.appleLate.summarySource);
  packet.sources.retrospectiveAppleEvidence=packet.appleLate.source;
 }
 if(packet.coverageEvidence)for(const x of Object.values(packet.coverageEvidence))x.source=evidencePath(x.source);
 return packet;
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
 const threshold=readThreshold(requested.threshold);
 if(requested.threshold!=null&&!threshold)return null;
 return {scope:requested.scope,window:requested.window,receipt,premise,...(threshold?{threshold}:{}),anchor:requested.anchor==="#transactions"&&receipt?"#transactions":null};
}
export function pinnedURL(origin,snapshot,state){
 const u=new URL("/claim/",origin);
 u.searchParams.set("snapshot",snapshot);
 u.searchParams.set("scope",state.scope);
 u.searchParams.set("window",state.window);
 if(state.receipt)u.searchParams.set("receipt",state.receipt);
 if(state.premise&&state.premise!=="original")u.searchParams.set("premise",state.premise);
 if(state.threshold)u.searchParams.set("threshold",state.threshold);
 if(state.anchor==="#transactions")u.hash=state.anchor;
 return u;
}
const esc=(v)=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const lookup={PASS_THROUGH:"Matched onward",RETAINED:"No onward detected",UNRESOLVED:"Unresolved"};
const coin=(m)=>f6.format(Number(BigInt(m))/1e6);
const utc=(iso)=>iso?iso.slice(11,19)+" UTC":"none observed";
const tlabel=(a)=>a.start.slice(11,16)+" to "+a.end.slice(11,16)+" UTC";
const dateLabel=(a)=>new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(a.start));
const historyLimit="No onward detected means no onward transfer was detected in the inspected instructions. It is not proof of retention. The saved projection examined inner token transfers only.";
const sampleSource=packet=>packet.study==="sunday"?"Saved Sunday CoinGecko / GeckoTerminal buys and Solana instruction projections":"Saved CoinGecko / GeckoTerminal observed Solana pool trades and their recorded labels";
const short=(a)=>a.slice(0,8)+"…"+a.slice(-4);
export function scopeText(code){
 return ({
 "lower-within-observed-bounds":"The later upper bound is below the earlier lower bound in this observed scope.",
 "higher-within-observed-bounds":"The later lower bound is above the earlier upper bound in this observed scope.",
 "overlap":"The ranges overlap. These observations cannot establish a change in onward share.",
 "not-enough-observations":"At least one window has no observed buys. There is no comparison to make."
 })[code];
}
export function receiptFilename(snapshot,state){
 const safePart=(value,limit)=>String(value??"").replace(/[^a-z0-9_-]+/gi,"-").replace(/^-+|-+$/g,"").slice(0,limit);
 const threshold=readThreshold(state.threshold);
 const parts=["access",safePart(snapshot,100)||"study",safePart(state.scope,25)||"scope",safePart(state.window,4)||"window",
  safePart(state.receipt,24),state.premise==="original"?"":safePart(state.premise,18),threshold?"threshold-"+threshold+"pct":"unchecked"];
 return parts.filter(Boolean).join("-")+".json";
}
export function caseExport(packet,state,origin){
 const s=packet.scopes[state.scope], cur=s.windows[state.window], b=bounds(cur);
 const w=packet.windows[state.window];
 return {format:"Access claim receipt v1",snapshot:packet.snapshot,scope:state.scope,scopeLabel:s.title,primary:s.primary,selectedWindow:state.window, windowUtc:{start:w.start,endExclusive:w.end},
  selection:pinnedURL(origin,packet.snapshot,state).href,
  observed:cur,bounds:b?{confirmedNumerator:String(b.low),possibleNumerator:String(b.high),denominator:String(b.d),meaning:"Sensitivity under recorded labels only. Not a confidence interval or exhaustive upper bound; missed instructions and feed trades are not included."}:null,
  comparativeAssessment:s.windows.A&&s.windows.B?scopeComparison(s.windows.A,s.windows.B):null,windows:s.windows,pools:s.keys.map(k=>packet.pools[k]),
  checkedClaim:state.threshold?{thresholdPct:state.threshold,rule:"Original recorded classification; any later-only stress premise is separate.",...ruleResult(cur,state.threshold)}:null,
  independentAppleLate:packet.appleLate&&state.scope==="aaplx"&&state.window==="B"?{...packet.appleLate,publicReplay:"Inspect the derived receipts, pinned digest and arithmetic. The raw scan inputs for a full rebuild are not included."}:null,
  selectedReceipt:packet.receipts[state.receipt]??null,sources:packet.sources,
  coverageEvidence:packet.coverageEvidence?{savedIndex:packet.coverageEvidence.monday,appleEarly:state.scope==="aaplx"&&state.window==="A"?packet.coverageEvidence.appleEarly:null}:null,
  separateStressTest:state.scope==="tslax"&&state.premise!=="original"&&packet.tslaStress?{premise:state.premise,proof:packet.tslaStress.source,sha256:packet.tslaStress.sourceSha256,later:packet.tslaStress.options[state.premise],earlier:packet.tslaStress.early,asymmetric:true}:null,
  exploratoryCase:state.scope==="aaplx"&&packet.apple?{role:packet.apple.role,alternateEvidence:packet.apple.source,sha256:packet.apple.sourceSha256}:null,
  limitation:sampleSource(packet)+". "+historyLimit+" Matching uses a strict same-transaction route to a third mint. No proof of intent, ownership, fraud or demand."};
}
async function boot(){
 const $=(id)=>document.getElementById("claim-"+id);
 const active=JSON.parse($("data").textContent);
 const entries=JSON.parse($("archives").textContent);
 const scopeSel=$("scope"),windowSel=$("window"),studySel=$("study"),ruleInput=$("threshold");
 const startURL=new URL(location.href);
 const origins=location.origin;
 function fail(msg){
  $("status").textContent=msg;
  const safe=document.createElement("a");
  safe.href="/claim/";safe.textContent="Open the current saved study";
  $("status").append(" ",safe);
  $("copy").disabled=$("export").disabled=scopeSel.disabled=windowSel.disabled=true;
 }
 const id=startURL.searchParams.get("snapshot");
 let packet=active;
 if(id!==null){
  studySel.disabled=scopeSel.disabled=windowSel.disabled=$("copy").disabled=$("export").disabled=$("rule").querySelector("button").disabled=true;
  $("status").textContent="Verifying the exact saved snapshot.";
  try {packet=await loadArchivedClaim(entries,id);} catch {fail("This exact snapshot could not be verified. It was not replaced with newer evidence.");return;}
  studySel.disabled=scopeSel.disabled=windowSel.disabled=$("copy").disabled=$("export").disabled=$("rule").querySelector("button").disabled=false;
 }
 for(const x of entries)studySel.add(new Option(x.label,x.id));
 studySel.value=packet.snapshot;
 studySel.addEventListener("change",()=>{
  if(!entries.some(x=>x.id===studySel.value))return;
  const target=new URL("/claim/",origins);
  target.searchParams.set("snapshot",studySel.value);
  location.assign(target);
 });
 const isSunday=packet.study==="sunday";
 const date=$("date");
 if(date){const w=Object.values(packet.windows)[0];date.textContent=dateLabel(w);date.dateTime=w.start.slice(0,10);}
 if(isSunday&&$("comparison-title"))$("comparison-title").textContent="What the Sunday sample supports";
 const names={tslax:"Tesla · TSLAx",nvdax:"NVIDIA · NVDAx",aaplx:"Apple · AAPLx",orclx:"Oracle · ORCLx",primary:"TSLAx + NVDAx · primary",observed_all:"Four pools · exploratory",observed_without_apple:"Three pools · no Apple"};
 for(const key of Object.keys(packet.scopes))scopeSel.add(new Option(isSunday?packet.scopes[key].title:(names[key]??packet.scopes[key].title),key));
 for(const [k,value] of Object.entries(packet.windows))windowSel.add(new Option(tlabel(value).replace(" UTC",""),k));
 let state=scopeState(packet,{scope:startURL.searchParams.get("scope")??packet.defaultScope??"tslax",window:startURL.searchParams.get("window")??packet.defaultWindow??"B",receipt:startURL.searchParams.get("receipt"),premise:startURL.searchParams.get("premise"),threshold:startURL.searchParams.get("threshold"),anchor:startURL.hash});
 if(!state){fail("The link does not identify a valid scope, window, receipt or threshold in this snapshot.");return;}
 if(state.threshold)ruleInput.value=state.threshold;

 scopeSel.value=state.scope;windowSel.value=state.window;
 const copyButton=$("copy"),exportButton=$("export");
 let thresholdDraft=false;
 const hasDraft=()=>thresholdDraft||ruleInput.value!==(state.threshold??"");
 const currentSummary=()=>packet.scopes[state.scope].windows[state.window];
 function drawDecisionRange(summary,checked){
  const el=$("decision-range");
  if(!el)return;
  const b=bounds(summary);
  if(!b){el.innerHTML='<h3>Recorded onward share</h3><p>No observed buy input to calculate a share.</p>';return;}
  const low=percent(b.low,b.d),high=percent(b.high,b.d);
  // The axis is labelled. It contains the whole possible range and the checked target.
  const end=[10,25,50,100].find(x=>x>=Number(high.slice(0,-1))&&x>=Number(checked??0));
  const left=Number(low.slice(0,-1)),right=Number(high.slice(0,-1));
  const span=n=>Math.max(0,Math.min(100,n*100/end)).toFixed(5);
  const marker=checked===null?"":'<i class="decision-target" style="left:'+span(Number(checked))+'%"> </i>';
  const hatch=b.high===b.low?"":'<i class="decision-unresolved" style="left:'+span(left)+'%;width:'+span(right-left)+'%"> </i>';
  const tick=end/2;
  el.innerHTML='<div class="decision-heading"><h3>Recorded onward share</h3><strong>'+esc(low)+' to '+esc(high)+'</strong></div>'+
    '<div class="decision-scale" aria-hidden="true"><div class="decision-track"><i class="decision-confirmed" style="width:'+span(left)+'%"> </i>'+hatch+marker+'</div><div class="decision-axis"><span>0%</span><span>'+tick+'%</span><span>'+end+'%</span></div></div>'+
    '<div class="decision-key"><span>Solid: confirmed · Hatch: unresolved</span><span class="'+(checked===null?'decision-scratch':'decision-checked')+'">'+ (checked===null?'No checked threshold':'<b>Checked threshold:</b> '+esc(checked)+'%')+'</span></div>'+
    '<p>Uses observed USDC buy input only. Missing trades and instructions are not counted.</p>';
 }
 function renderVerdict(){
  const draft=hasDraft(), verdict=draft?null:ruleResult(currentSummary(),state.threshold);
  drawDecisionRange(currentSummary(),draft?null:state.threshold??null);
  copyButton.disabled=exportButton.disabled=draft;
  $("verdict").textContent=draft
   ? ruleInput.getAttribute("aria-invalid")==="true"
    ? "Enter a percentage above 0 and at most 100, with up to two decimal places. Check the claim before sharing."
    : "Threshold changed. Check the claim again before copying or saving it."
   : verdict?verdict.state+". "+verdict.detail:"";
 }
 function invalidateThreshold(){
  if(thresholdDraft){renderVerdict();return;}
  thresholdDraft=true;
  // The previous threshold must also disappear from current and related replay links.
  const {threshold:previous,...selection}=state;
  state=selection;
  draw();
 }
 function readyToShare(){
  if(!hasDraft())return true;
  invalidateThreshold();
  ruleInput.focus();
  return false;
 }
 const metrics=[
 ["Gross observed buy input","totalMicroUsdc","buyCount"],
 ["Matched onward","matchedMicroUsdc","matchedCount"],
 ["No onward detected in inspected instructions","retainedMicroUsdc","retainedCount"],
 ["Unresolved","unresolvedMicroUsdc","unresolvedCount"]
 ];
 const interval=(data)=>{
  const a=bounds(data);
  return a?percent(a.low,a.d)+" to "+percent(a.high,a.d):"No observed buys";
 };
 function cite(){
  const x=packet.scopes[state.scope],s=x.windows[state.window],w=packet.windows[state.window],b=bounds(s);
  const scope=x.title+" · "+dateLabel(w)+" · "+tlabel(w);
  const share=b?interval(s)+" of observed buy input under the recorded third-mint rule":"no observed buys, which does not establish zero trading activity";
  const check=state.threshold?ruleResult(s,state.threshold):null;
  const claim=check?"Claim of at least "+state.threshold+"%: "+check.state.toLowerCase()+"; ":"";
  const overlay=state.premise!=="original"&&state.scope==="tslax"?" (the separate later-only sensitivity check is in the replay)":"";
  return scope+": "+claim+share+overlay+".\n"+pinnedURL(origins,packet.snapshot,state).href;
 }
 const buys=n=>commas.format(n)+(n===1?" buy":" buys");
 function draw(){
  const scope=packet.scopes[state.scope],w=packet.windows[state.window],s=scope.windows[state.window],a=scope.windows.A,b=scope.windows.B;
  const p=scope.keys.map(k=>packet.pools[k]);
  const u=pinnedURL(origins,packet.snapshot,state);
  history.replaceState(null,"",u);
  $("identity").innerHTML=p.map(x=>'<p class="claim-identity-row"><strong>'+esc(x.label)+'</strong> <a href="https://www.geckoterminal.com/solana/pools/'+esc(x.address)+'" title="'+esc(x.address)+'">Pool '+esc(short(x.address))+'</a> <a href="https://explorer.solana.com/address/'+esc(x.mint)+'" title="'+esc(x.mint)+'">Mint '+esc(short(x.mint))+'</a></p>').join("");
  const context=$("study-context");
  if(context)context.hidden=state.scope!=="tslax"||isSunday;
  const observation=s.buyCount?commas.format(s.matchedCount)+" of "+commas.format(s.buyCount)+" observed buys matched the onward rule.":"No buys observed in this feed window.";
  $("caption").innerHTML='<strong class="claim-observation">'+esc(observation)+'</strong> <span>'+esc((isSunday?"Replayed Sunday sample":scope.primary?"Primary study":"Exploratory scope")+" · "+dateLabel(w)+" · "+tlabel(w)+(s.buyCount?" · observed "+s.first.slice(11,19)+" to "+s.last.slice(11,19)+" UTC.":"."))+'</span>';
  renderVerdict();
  const ruleHelp=$("rule-help");
  if(ruleHelp)ruleHelp.textContent=packet.appleLate&&state.scope==="aaplx"&&state.window==="B"
    ?"Try 2% and 5% and check each claim. The saved sample and selected receipt stay the same."
    :"Enter more than 0% and up to 100%. The check uses this sample’s recorded rule, not the separate Tesla stress test.";
  if(s.buyCount && state.scope==="tslax"&&!isSunday){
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
  if(isSunday){
   $("control").innerHTML='<p>All 125 saved buys were replayed locally against the retained instruction projections, for one archived TSLAx pool window. No independent full-market denominator was recorded. This sample is not a like-for-like comparison with Monday.</p>';
   $("scope-note").innerHTML='<p><a href="/claim/">Return to the current weekday study</a> to compare selected Monday hours.</p>';
  }else{
  const alt=state.window==="A"?"B":"A";
  const alternative=scopeState(packet,{scope:state.scope,window:alt,premise:state.premise,threshold:state.threshold});
  $("control").innerHTML='<p><strong>Before open:</strong> '+esc(interval(a))+' · '+commas.format(a.buyCount)+' buys.<br><strong>After open:</strong> '+esc(interval(b))+' · '+commas.format(b.buyCount)+' buys.</p><p class="claim-result">'+esc(scopeText(scopeComparison(a,b)))+'</p><a data-claim-window="'+alt+'" href="'+esc(pinnedURL(origins,packet.snapshot,alternative))+'">Inspect '+esc(packet.windows[alt].label.toLowerCase())+'</a>';
  if(packet.scopes.observed_all&&packet.scopes.observed_without_apple){
  const all=packet.scopes.observed_all, no=packet.scopes.observed_without_apple;
  const allText=scopeComparison(all.windows.A,all.windows.B),noText=scopeComparison(no.windows.A,no.windows.B);
  $("scope-note").innerHTML='<p><strong>All four:</strong> '+esc(interval(all.windows.A))+' before, '+esc(interval(all.windows.B))+' after. '+esc(scopeText(allText))+'</p><p><strong>Exclude Apple:</strong> '+esc(interval(no.windows.A))+' before, '+esc(interval(no.windows.B))+' after. '+esc(scopeText(noText))+'</p>';
  $("scope-note").innerHTML+=["observed_all","observed_without_apple","primary"].map(k=>'<a class="claim-chip" data-claim-scope="'+k+'" aria-current="'+(state.scope===k?"true":"false")+'" href="'+esc(pinnedURL(origins,packet.snapshot,scopeState(packet,{scope:k,window:state.window,threshold:state.threshold})))+'">'+esc(packet.scopes[k].title)+'</a>').join(" ");
  }else{
   $("scope-note").innerHTML='<p>Apple remains an exploratory single-pool case. Its independently checked hours <strong>do not</strong> change the original multi-pool release. <a href="/claim/">Open the four-pool study</a>.</p>';
  }
  }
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
   $("control").innerHTML+='<details class="claim-premise" open><summary>What if USDC returns count?</summary><p><strong>Separate exploratory check, not a reclassification.</strong> We checked the eight largest by USDC input of 56 later unresolved buys, not a random sample. Six returned to USDC ('+coin(inspection.returnedUsdcMicroUsdc)+' USDC); two showed no onward transfer ('+coin(inspection.noOnwardMicroUsdc)+' USDC). The other 48 remain unresolved.</p>'+links+'<p><strong>Earlier, unchanged:</strong> '+intervalStress(stress.early)+'<br><strong>Later, selected premise:</strong> '+intervalStress(cur)+'</p><p class="claim-result">'+(separated?"The ranges separate under this later-only non-USDC stress test.":"The ranges overlap under this selection.")+'</p><p>Excluding returns to USDC separates the ranges in the eight checked rows; including the returns makes the ranges overlap. Only the later window changes. This is not a like-for-like broader definition study or a population inference. <a href="'+esc(stress.source)+'" download>Download the eight finalized chain receipts</a>.</p></details>';
  }
  const appleCase=$("case");
  if(appleCase){
   const apple=state.scope==="aaplx"?packet.apple:null;
   appleCase.innerHTML=apple?'<h2>Apple: one displayed name, five mint addresses</h2><p>Exploratory case, not a market estimate. In the earlier recorded hour (10:30 to 11:30 UTC), all 12 observed AAPLx buys matched the rule. Four of these destination mints were created inside a sampled transaction.</p><ol class="claim-mints">'+apple.destinations.map(d=>'<li><div><strong>'+esc(d.name)+'</strong> <a href="https://explorer.solana.com/address/'+esc(d.mint)+'" title="'+esc(d.mint)+'">'+esc(short(d.mint))+'</a></div><span>'+buys(d.matchedBuyCount)+' · '+esc(coin(d.matchedMicroUsdc))+' USDC</span></li>').join("")+'</ol><p>Mint address identifies the asset; the shared display name does not. '+esc(apple.threshold)+'</p><p><a href="'+esc(pinnedURL(origins,packet.snapshot,{scope:"aaplx",window:"A",receipt:apple.strongest,anchor:"#transactions"}))+'">Inspect the largest Apple receipt</a> · <a href="'+esc(apple.source)+'" download>Download the independently checked proofs</a>.</p><details><summary>Later control transactions</summary><ul>'+apple.controls.map(x=>'<li><a href="'+esc(x.sourceExplorer)+'">'+esc(short(x.sig))+'</a>: '+esc(x.notes)+'</li>').join("")+'</ul></details>':"";
  }
  const r=packet.receipts[state.receipt];
  if(!r)$("receipt").innerHTML="";
  else $("receipt").innerHTML='<p class="claim-chip">'+esc(lookup[r.state])+'</p><dl><dt>Buy input</dt><dd>'+esc(coin(r.inputMicroUsdc))+' USDC</dd><dt>Stock output</dt><dd>'+esc(r.stockAmount)+' '+esc(packet.pools[r.ticker].label)+'</dd><dt>Timestamp and slot</dt><dd>'+esc(r.ts)+' · '+commas.format(r.slot)+'</dd><dt>Pool</dt><dd><code>'+esc(r.pool)+'</code></dd><dt>Signature</dt><dd><code>'+esc(r.sig)+'</code></dd>'+(r.trace?'<dt>Destination mint</dt><dd><code>'+esc(r.trace.destinationMint)+'</code></dd><dt>Stock received / into next vault (raw units)</dt><dd>'+commas.format(BigInt(r.trace.receivedRaw))+' / '+commas.format(BigInt(r.trace.vaultRaw))+'</dd>':'')+'</dl><p><a href="'+esc(r.sourceExplorer)+'">Open exact Solana receipt</a> · <a href="'+esc(r.recorded)+'">Open all buys in this pool/window</a></p>';
  if(r?.verifiedApple)$("receipt").innerHTML+='<p>Independent Apple proof: '+commas.format(BigInt(r.verifiedApple.otherRaw))+' raw AAPLx units went to a different recipient. The measurement does not assign that transfer a purpose.'+(r.verifiedApple.created?' The destination mint was created in this transaction.':'')+'</p>';
  if(r?.lateCheck==="noOnward")$("receipt").append(Object.assign(document.createElement("p"),{textContent:"The later Apple review checked top-level and inner instructions and reconciled this receiving account. No onward AAPLx transfer from the receiving account was detected in this transaction. This does not establish continued retention."}));
  if(r?.lateCheck==="unresolvedMergedPath")$("receipt").append(Object.assign(document.createElement("p"),{textContent:"An independently reviewed receiving account had three AAPLx inflows and one outgoing transfer. The outgoing transfer cannot be attributed to this specific buy."}));
  const coverage=Object.entries(s.coverage).map(([k,l])=>packet.pools[k].label+" feed "+l.feedBuys+" / separate Solana count "+l.rpcBuys).join(" · ");
  if(isSunday){
   $("source").innerHTML='<p>One saved TSLAx pool, 125 recorded buys, all replayed against their saved instruction projections. '+esc(historyLimit)+'</p><p>The archive is not a provider coverage guarantee or a finding about holders, intent or demand. <a href="'+esc(packet.sources.feed)+'">Pinned CoinGecko / GeckoTerminal buy rows</a> · <a href="'+esc(packet.sources.projection)+'">Solana instruction projections</a> · <a href="'+esc(packet.sources.classifier)+'">Classifier source</a> · <a href="'+esc(packet.sources.method)+'">Window and method</a>.</p>';
  }else $("source").innerHTML='<p>'+esc(coverage)+'. The feed, not the separate Solana count, is the denominator. Exact second swaps back to USDC do not count under the strict non-USDC route test. “No onward detected” means no onward transfer detected in the instructions checked, not verified retention. The legacy projector reads inner token transfers only, so a top-level onward transfer may be missed. No affected row count is known. No claim about intent, ownership, fraud, demand or full market coverage.</p><p>Monday rechecks saved labels. Sunday ships complete instruction projections for its 125 rows. The <a href="'+esc(packet.sources.windowLock)+'">window and pool choices</a> and <a href="'+esc(packet.sources.priorClassifier)+'">classifier code</a> existed before capture. <a href="'+esc(packet.sources.releaseMerge)+'">Release-branch merge</a> and the <a href="'+esc(packet.sources.finalDocumentation)+'">final methodology amendment</a> occurred during the first Monday window. Raw polls and last-page saturation logs are not preserved; exhaustive provider coverage or its stated exclusion rule cannot be independently verified. <a href="'+esc(packet.sources.raw)+'">Pinned feed extract</a> · <a href="'+esc(packet.sources.classified)+'">Recorded labels</a> · <a href="'+esc(packet.sources.classifier)+'">Classifier</a> · <a href="'+esc(packet.sources.policy)+'">Pre-registered scope</a> · <a href="https://www.coingecko.com/">CoinGecko</a> via <a href="https://www.geckoterminal.com/">GeckoTerminal</a>.</p>';
  const evidence=packet.coverageEvidence;
  if(evidence){
   const m=evidence.monday,x=evidence.appleEarly;
   $("source").innerHTML+='<p><strong>Saved chain index cross-check:</strong> '+commas.format(m.feedRows)+' of '+commas.format(m.rpcRows)+' saved buys matched the feed ('+percent(BigInt(m.feedRows),BigInt(m.rpcRows))+' by row, '+percent(BigInt(m.feedMicroUsdc),BigInt(m.rpcMicroUsdc))+' by USDC input). Neither source enumerates the whole market. The nine additional finalized Tesla buys are a separate cross-check, not part of the original denominator. <a href="'+esc(m.source)+'" download>Inspect the coverage evidence</a>.</p>';
   if(state.scope==="aaplx"&&state.window==="A"){
    $("source").innerHTML+='<p><strong>One independently checked Apple pool-hour:</strong> '+x.successful+' successful finalized transactions were read; '+x.trades+' affected the selected vault pair and matched feed rows exactly ('+x.buys+' buys, '+x.sells+' sells). The other '+x.noVaultTransfers+' had no transfer in the selected pair. This does not verify other pools or hours. <a href="'+esc(x.source)+'" download>Inspect the Apple hour check</a>.</p>';
   }
  }
  if(packet.appleLate&&state.scope==="aaplx"){
   const late=packet.appleLate;
   const group=scope.windows.B;
   const negative=group.receiptIds.find(id=>packet.receipts[id].lateCheck==="noOnward");
   const unresolved=group.receiptIds.find(id=>packet.receipts[id].lateCheck==="unresolvedMergedPath");
   const link=id=>pinnedURL(origins,packet.snapshot,{scope:"aaplx",window:"B",receipt:id,threshold:state.threshold,anchor:"#transactions"}).href;
   if(state.window==="A"&&r?.verifiedApple){
    const laterCheck=pinnedURL(origins,packet.snapshot,{scope:"aaplx",window:"B",receipt:unresolved,threshold:"2"}).href;
    $("receipt").innerHTML+='<p>In each of the 12 saved early transactions, the USDC payer and Hotd0g recipient token accounts had the same recorded owner address. This does not show why anyone traded or what was held afterward.</p>'+
     '<p><a href="'+esc(laterCheck)+'">Continue to the later Apple hour and check 2%</a></p>';
   }
   $("control").innerHTML+='<p><strong>Later-hour check, 14:30 to 15:30 UTC.</strong> '+late.validation.swapsExactlyReconciled+' recorded trades, '+late.totalBuyCount+' buys. For '+late.noOnwardMoveDetectedCount+' buys, the receiving account showed no onward stock transfer in the inspected transaction. One merged path remains unresolved. Zero buys matched the strict onward rule.</p>';
   $("control").innerHTML+='<p><a href="'+esc(link(negative))+'">Inspect no onward detected</a> · <a href="'+esc(link(unresolved))+'">Inspect unresolved merged path</a></p>';
   $("source").innerHTML+='<p><strong>Independent recheck of the later Apple pool-hour.</strong> '+late.validation.successfulSignatures+' successful finalized transactions read; '+late.validation.swapsExactlyReconciled+' trades exactly matched the archived amounts, times and slots. Three separate verified pool operations were not swaps. '+late.validation.checkedTopLevelInstructions+' top-level and '+late.validation.checkedInnerInstructions+' inner instructions were checked. No relevant transfer was top-level in this hour. You can inspect the derived receipts and verify their published digest and arithmetic. The raw scan inputs needed to rebuild this later Apple result are not included in the public packet. These checks apply only to this pool and hour, not the legacy analyzer, later holding or the market. <a href="'+esc(late.source)+'" download>Download the later Apple evidence</a> · <a href="'+esc(late.summarySource)+'" download>Download the concise receipt</a>.</p>';
  }
  $("status").textContent="";
 }
 function update(next){
  if(next.scope===state.scope&&!next.premise)next.premise=state.premise;
  if(!Object.hasOwn(next,"threshold")&&state.threshold)next.threshold=state.threshold;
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
   if(receipt){
    $("receipt").focus({preventScroll:true});
    $("receipt").scrollIntoView({block:"nearest",inline:"nearest"});
   }
  });
 }
 ruleInput.addEventListener("input",()=>{
  ruleInput.removeAttribute("aria-invalid");
  invalidateThreshold();
 });
 $("rule").addEventListener("submit",event=>{
  event.preventDefault();
  const t=readThreshold(ruleInput.value.trim());
  if(!t){ruleInput.setAttribute("aria-invalid","true");invalidateThreshold();ruleInput.focus();return;}
  ruleInput.removeAttribute("aria-invalid");
  ruleInput.value=t;
  thresholdDraft=false;
  update({...state,threshold:t});
 });
 copyButton.addEventListener("click",async()=>{
  if(!readyToShare())return;
  const c=cite(),checked=state;
  let message;
  try{await navigator.clipboard.writeText(c);message="Copied finding and exact replay link.";}
  catch{message=c;}
  if(state===checked&&!hasDraft())$("status").textContent=message;
 });
 exportButton.addEventListener("click",()=>{
  if(!readyToShare())return;
  const receipt=caseExport(packet,state,origins);
  const url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)+"\n"],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download=receiptFilename(packet.snapshot,state);a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
  $("status").textContent="Downloaded a cited JSON replay receipt.";
 });
 draw();
 if(state.anchor)requestAnimationFrame(()=>{document.getElementById("transactions")?.scrollIntoView();$("receipt").focus({preventScroll:true});});
}
if(typeof document!=="undefined")boot().catch(()=>{document.getElementById("claim-status").textContent="The saved claim checker could not open this study.";});
