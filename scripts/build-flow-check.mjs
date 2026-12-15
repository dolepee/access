// Builds /flow/check/ from the classified feed. Run after build-pages (which wipes web/).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { navigationCSS, primaryNavigation, researchNavigation } from "./site-navigation.cjs";

const BUILD = process.env.ACCESS_BUILD || (process.env.SOURCE_DATE_EPOCH ? Number(process.env.SOURCE_DATE_EPOCH)*1000 : Date.now());

const c = JSON.parse(readFileSync("evidence/flow/classification.json", "utf8"));
const rows = c.rows.filter((r) => r.side === "buy");
const HOUR_START = Date.parse("2026-12-13T10:30:00Z");
const HOUR_END = Date.parse("2026-12-13T11:30:00Z");
const HP = "CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g";
const NAMES = { tslax: "TSLAx", nvdax: "NVDAx", aaplx: "AAPLx", orclx: "ORCLx" };

const sum = (list) => {
  const s = { buys: list.length, usdc: 0, passUsdc: 0, pass: 0, retained: 0, retainedUsdc: 0, unresolved: 0, unresolvedUsdc: 0, hpUsdc: 0, counts: {} };
  for (const r of list) {
    const usdc = Number(r.fromAmount || 0);
    s.counts[r.state] = (s.counts[r.state] || 0) + 1;
    s.usdc += usdc;
    if (r.state.startsWith("UNRESOLVED")) { s.unresolved++; s.unresolvedUsdc += usdc; continue; }
    if (r.state === "PASS_THROUGH") { s.passUsdc += usdc; s.pass++; if (r.traced?.mint === HP) s.hpUsdc += usdc; }
    if (r.state === "RETAINED") { s.retained++; s.retainedUsdc += usdc; }
  }
  s.passShare = s.usdc ? 100 * s.passUsdc / s.usdc : null;
  s.hpShare = s.usdc ? 100 * s.hpUsdc / s.usdc : null;
  s.small = (s.buys || 0) < 10;
  return s;
};

// Group by ticker, then by capture window id.
const pools = {};
for (const r of rows) {
  const t = (r.ticker || "").toLowerCase() === "tslax" ? "tslax" : (r.ticker || "").toLowerCase();
  const p = (pools[t] ||= { name: NAMES[t] || t.toUpperCase(), windows: {}, rows: [] });
  p.rows.push(r);
  const w = r.window || "FULL";
  (p.windows[w] ||= []).push(r);
}

const data = { pools: {} };
for (const [t, p] of Object.entries(pools)) {
  if (new Set(p.rows.map(r => r.pool)).size !== 1) throw Error('Each recorded option must identify exactly one pool');
  const out = { name: p.name, address: p.rows[0].pool, windows: {} };
  const full = p.windows.FULL || [];
  if (full.length) {
    const hour = full.filter((r) => Date.parse(r.ts) >= HOUR_START && Date.parse(r.ts) < HOUR_END);
    out.windows.hour = { label: "One hour · 10:30–11:30 UTC, 13 Dec", ...sum(hour) };
    out.windows.full = { label: "Wide window · 03:00–11:30 UTC, 13 Dec", ...sum(full) };
  }
  for (const id of ["A", "B"]) {
    const empty = !p.windows[id];
    out.windows[id] = {
      label: id === "A" ? "Monday 10:30–11:30 UTC" : "Monday 14:30–15:30 UTC",
      ...sum(p.windows[id] || []), empty,
    };
  }
  out.rows = p.rows.map((r) => ({ t: r.ts, sig: r.sig, usdc: +Number(r.fromAmount || 0).toFixed(6), state: r.state, w: r.window || "FULL", mint: r.traced?.mint || null }));
  data.pools[t] = out;
}

const firstPool = data.pools.tslax ? "tslax" : Object.keys(data.pools)[0];
const firstWindow = data.pools[firstPool]?.windows?.B ? "B" : "hour";

mkdirSync("web/flow/check", { recursive: true });
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="description" content="Decompose a tokenised-equity pool's buy volume into matched routes and unresolved buys, by window, with the transactions behind it."/>
<title>Volume check · Access</title>
<link rel="stylesheet" href="../../assets/style.css?v=${BUILD}"/><style>
#livestatus{overflow-wrap:anywhere}#any{align-items:end;gap:14px}#any label,#any input,#any select,#ctl select{max-width:100%;min-width:0}
#any label:first-child{flex:1 0 min(100%,380px)}#pooladdr{width:100%}
#any button{background:#3045f5;color:white;border:0;padding:10px 18px;min-height:46px;font-weight:600;border-radius:7px}
#any button:disabled{opacity:.65}#any input,#any select,#ctl select{min-height:46px}
#live .big{font-size:clamp(26px,5vw,54px);line-height:1.1;font-weight:700;letter-spacing:-.04em}
#live .verdict{padding:18px 20px;background:#eef0ff;border-radius:10px}
#live .verdict p{margin:6px 0}#main a[download]{text-decoration:underline}
@media(max-width:540px){#recorded-trades table{min-width:0;table-layout:fixed;font-size:.75rem}#recorded-trades th,#recorded-trades td{padding:6px 3px;overflow-wrap:anywhere}#recorded-trades a{display:inline-block;min-width:0}#any label{flex:1}#any select{width:100%;min-width:0}#any button{font-size:14px}}
</style><link rel="stylesheet" href="/assets/journey.css?v=journey-1">
<link rel="stylesheet" href="/assets/access-workflow-v1.css">
<script defer src="/assets/journey.js?v=journey-1"></script>
${navigationCSS}
</head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead access-nav-shell"><a class="wordmark" href="/">Access</a>${primaryNavigation()}</header>
<main id="main">
  <p class="kicker">Access · Volume integrity</p>
  <h1 class="page-title">Where did the buys go?</h1>
  <a class="recorded-jump" href="#recorded">Skip to the recorded buys</a>
  <h2 class="sub-title" id="live-title">Check a USDC pool live</h2>
  <p class="note">Current sample, not a replay. Data provided by <a href="https://www.coingecko.com/">CoinGecko</a> via <a href="https://www.geckoterminal.com/">GeckoTerminal</a> and Solana.</p>
  <form id="any" class="filters">
    <label>Pool address <input id="pooladdr" value="8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF" spellcheck="false" autocomplete="off"/></label>
    <label>Window <select id="hours"><option value="2">2 hours</option><option value="8">8 hours</option></select></label>
    <button disabled class="ghost" type="submit">Loading checker…</button>
  </form>
  <p class="note" id="livestatus">Check up to 20 recent buys from a Solana pool where buyers spend USDC. This browser reads GeckoTerminal and Solana directly. Public feeds can omit trades.</p>
  <div id="live"></div>
  <h2 class="sub-title" id="recorded">Recorded buys · 13–14 Dec</h2>
  <div class="filters" id="ctl">
    <label>Pool <select id="pool"></select></label>
    <label>Window <select id="win"></select></label>
  </div>
  <p class="kicker" id="kicker"></p>
  <p class="standfirst" id="lead"></p>
  <section class="paper">
    <div class="facts" id="stats"></div>
    <p class="note" id="note"></p>
  </section>
  <h2 class="sub-title" id="recorded-buy-title">Buys behind the number</h2>
  <div id="matched-shortcuts" class="note"></div>
  <nav class="recorded-paging" aria-label="Recorded buy pages">
    <p id="recorded-summary" role="status" aria-atomic="true"></p>
    <div>
      <button type="button" id="recorded-prev" aria-controls="recorded-trades">Previous</button>
      <button type="button" id="recorded-next" aria-controls="recorded-trades">Next</button>
      <button type="button" id="recorded-mode" aria-controls="recorded-trades">Show all buys</button>
    </div>
  </nav>
  <div class="table-wrap" id="recorded-trades">
    <table aria-labelledby="recorded-buy-title"><thead><tr><th scope="col">Time (UTC)</th><th scope="col" class="num">USDC</th><th scope="col">Class</th><th scope="col">Signature</th></tr></thead><tbody id="rows"></tbody></table>
  </div>

  <p class="note">A matched route requires exact raw amounts on the first swap, then a single receiving account forwarding its full incoming quantity in a separate instruction. More than half must enter one vault whose owner sends a different token in that instruction. This conservative screen misses mixed and split routes. Unresolved buys stay in the denominator. These transfers cannot establish investor intent.</p>
<p class="note">The HP share uses the same total as the all-destination share. <a href="../">See the eight HP matches</a> · <a href="../routes.json" download>Sunday transfer evidence</a> · <a href="https://github.com/dolepee/access/tree/release/route-evidence/evidence/flow">Monday evidence</a> · <a href="https://www.coingecko.com/">Data provided by CoinGecko</a> via GeckoTerminal.</p>
</main>
<script>const D=${JSON.stringify(data)};
const fmt=(n)=>n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:n>0&&n<0.01?6:2});
const poolSel=document.getElementById("pool"), winSel=document.getElementById("win");
Object.entries(D.pools).forEach(([k,v])=>{const o=document.createElement("option");o.value=k;o.dataset.address=v.address;o.textContent=v.name;poolSel.append(o);});
const state = new URLSearchParams(location.search);
poolSel.value=Object.hasOwn(D.pools,state.get("pool")) ? state.get("pool") : ${JSON.stringify(firstPool)};
const address = document.getElementById("pooladdr");
function alignLive(){
  address.value=D.pools[poolSel.value].address;
  address.dispatchEvent(new Event("input"));
}
function fillWindows(){const p=D.pools[poolSel.value];const previous=winSel.value;winSel.innerHTML="";Object.entries(p.windows).forEach(([k,v])=>{const o=document.createElement("option");o.value=k;o.textContent=v.label;winSel.append(o);});if(Object.hasOwn(p.windows,previous))winSel.value=previous;else if(p.windows[${JSON.stringify(firstWindow)}])winSel.value=${JSON.stringify(firstWindow)};else winSel.selectedIndex=0;}
const pageSize=25;
const prev=document.getElementById("recorded-prev"), next=document.getElementById("recorded-next");
const mode=document.getElementById("recorded-mode"), summary=document.getElementById("recorded-summary");
let recorded=[], page=0, showAll=false;
const rowHTML=r=>\`<tr><td>\${r.t.slice(11,19)}</td><td class="num">\${fmt(r.usdc)}</td><td><span class="chip \${r.state==="PASS_THROUGH"?"warn":r.state==="RETAINED"?"ok":"unknown"}">\${r.state==="RETAINED"?"no onward detected":r.state.toLowerCase().replace(/_/g," ")}</span></td><td><a href="https://explorer.solana.com/tx/\${r.sig}" target="_blank" rel="noopener">\${r.sig.slice(0,10)}…</a></td></tr>\`;
function renderRows(active){
  const total=recorded.length, start=showAll?0:page*pageSize;
  const end=showAll?total:Math.min(start+pageSize,total);
  prev.disabled=showAll||page===0;
  next.disabled=showAll||end>=total;
  mode.disabled=total<=pageSize;
  mode.textContent=showAll?"Show 25 per page":"Show all "+total.toLocaleString("en-US")+" buys";
  summary.textContent=total?"Showing "+(start+1).toLocaleString("en-US")+" to "+end.toLocaleString("en-US")+" of "+total.toLocaleString("en-US")+" recorded buys.":"No recorded buys in this window.";
  document.getElementById("rows").innerHTML=recorded.slice(start,end).map(rowHTML).join("")||'<tr><td colspan="4" class="empty">No captures for this window yet.</td></tr>';
  // If a keyboard action just disabled its control, keep focus inside the pager.
  if(active?.disabled)(active===next?prev:next).focus();
}
prev.addEventListener("click",()=>{if(page>0){page--;renderRows(prev);}});
next.addEventListener("click",()=>{if((page+1)*pageSize<recorded.length){page++;renderRows(next);}});
mode.addEventListener("click",()=>{showAll=!showAll;page=0;renderRows(mode);});
function draw(){
  const p=D.pools[poolSel.value]; const k=winSel.value; const s=p.windows[k]||Object.values(p.windows)[0]; const key=p.windows[k]?k:Object.keys(p.windows)[0];
  state.set("pool",poolSel.value);state.set("window",key);
  history.replaceState(null,"","?"+state.toString()+location.hash);
  document.getElementById("kicker").textContent="Recorded · "+p.name+" · "+s.label;
  document.getElementById("lead").textContent = s.pass ? (s.passShare<0.01?s.passShare.toFixed(4):fmt(s.passShare))+"%"+(s.small?" (small)":"")+" of observed "+p.name+" buy volume matched a second swap. "+s.pass+" of "+s.buys+" buys met the test." : s.buys ? "No matching routes confirmed." : "No observed buys in this captured feed window.";
  const stats=[["Buys",s.buys],["Total USDC",fmt(s.usdc)],["Routed USDC",fmt(s.passUsdc)],["No onward detected (USDC)",fmt(s.retainedUsdc)],["Unresolved USDC",fmt(s.unresolvedUsdc)],["HP share",s.hpShare==null?"—":fmt(s.hpShare)+"%"],["Routed",s.pass],["No onward detected",s.retained],["Unresolved",s.unresolved]];
  document.getElementById("stats").innerHTML=stats.map(([a,b])=>\`<div><dt>\${a}</dt><dd>\${b}</dd></div>\`).join("");
  document.getElementById("note").textContent=(s.small?"Small sample: under ten buys. ":"")+"The saved classification marked these buys when it detected no onward transfer in the inner instructions checked. This does not verify retention; top-level transfers may be missed. Every observed buy remains in the denominator.";
  const list=p.rows.filter(r=>r.w===(key==="hour"||key==="full"?"FULL":key) && (key!=="hour" || (Date.parse(r.t)>=${HOUR_START}&&Date.parse(r.t)<${HOUR_END}))).sort((a,b)=>a.t<b.t?1:-1);
  const matches=list.filter(r=>r.state==="PASS_THROUGH").sort((a,b)=>b.usdc-a.usdc).slice(0,4);
  const quick=matches.map(r=>'<a href="https://explorer.solana.com/tx/'+r.sig+'">'+fmt(r.usdc)+' USDC · '+r.t.slice(11,19)+' UTC</a>').join(" · ");
  document.getElementById("matched-shortcuts").innerHTML=(quick?"<strong>Largest matched receipts:</strong> "+quick+". ":"")+(key==="A"||key==="B"?'<a href="/claim/?scope='+poolSel.value+'&amp;window='+key+'">Test this claim and inspect receipts</a>':"");
  recorded=list;page=0;showAll=false;renderRows();
}
poolSel.addEventListener("change",()=>{alignLive();fillWindows();draw();});
winSel.addEventListener("change",draw);
fillWindows();
if(Object.hasOwn(D.pools[poolSel.value].windows,state.get("window")))winSel.value=state.get("window");
alignLive();draw();
</script><script src="../../assets/trace.js?v=r3-${BUILD}"></script><script src="../../assets/check.js?v=${BUILD}"></script><footer>${researchNavigation({current:"/flow/check/"})}</footer></body></html>`;
writeFileSync("web/flow/check/index.html", html);
console.log("built", JSON.stringify(Object.fromEntries(Object.entries(data.pools).map(([k,v]) => [k, Object.fromEntries(Object.entries(v.windows).map(([w,s]) => [w, s.passShare]))]))));
