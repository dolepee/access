// Builds /flow/check/ from the classified feed. Run after build-pages (which wipes web/).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const BUILD = Date.now();

const c = JSON.parse(readFileSync("evidence/flow/classification.json", "utf8"));
const rows = c.rows.filter((r) => r.side === "buy");
const HOUR_START = Date.parse("2026-12-13T10:30:00Z");
const HOUR_END = Date.parse("2026-12-13T11:30:00Z");
const HP = "CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g";
const NAMES = { tslax: "TSLAx", nvdax: "NVDAx", aaplx: "AAPLx", orclx: "ORCLx" };

const sum = (list) => {
  const s = { buys: list.length, usdc: 0, passUsdc: 0, pass: 0, direct: 0, unresolved: 0, hpUsdc: 0, counts: {} };
  for (const r of list) {
    const usdc = Number(r.fromAmount || 0);
    s.counts[r.state] = (s.counts[r.state] || 0) + 1;
    if (r.state.startsWith("UNRESOLVED")) { s.unresolved++; continue; }
    s.usdc += usdc;
    if (r.state === "PASS_THROUGH") { s.passUsdc += usdc; s.pass++; if (r.traced?.mint === HP) s.hpUsdc += usdc; }
    if (r.state === "DIRECT") s.direct++;
  }
  s.passShare = s.usdc ? +(100 * s.passUsdc / s.usdc).toFixed(2) : null;
  s.hpShare = s.usdc ? +(100 * s.hpUsdc / s.usdc).toFixed(2) : null;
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
  const out = { name: p.name, windows: {} };
  const full = p.windows.FULL || [];
  if (full.length) {
    const hour = full.filter((r) => Date.parse(r.ts) >= HOUR_START && Date.parse(r.ts) < HOUR_END);
    out.windows.hour = { label: "One hour · 10:30–11:30 UTC, 13 Dec", ...sum(hour) };
    out.windows.full = { label: "Captured span · 03:12–11:05 UTC, 13 Dec", ...sum(full) };
  }
  for (const id of ["A", "B"]) {
    if (!p.windows[id]) continue;
    out.windows[id] = {
      label: id === "A" ? "Monday 10:30–11:30 UTC" : "Monday 14:30–15:30 UTC",
      ...sum(p.windows[id]),
    };
  }
  out.rows = p.rows.map((r) => ({ t: r.ts, sig: r.sig, usdc: +Number(r.fromAmount || 0).toFixed(6), state: r.state, w: r.window || "FULL", mint: r.traced?.mint || null }));
  data.pools[t] = out;
}

const firstPool = Object.keys(data.pools)[0] || "tslax";
const firstWindow = data.pools[firstPool]?.windows?.hour ? "hour" : "A";

mkdirSync("web/flow/check", { recursive: true });
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="description" content="Decompose a tokenised-equity pool's buy volume into direct purchases and pass-through routing, by window, with the transactions behind it."/>
<title>Volume check · Access</title>
<link rel="stylesheet" href="../../assets/style.css?v=${BUILD}"/></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead"><a class="wordmark" href="/">Access</a><nav><a href="../../">Explore</a><a href="../">Volume story</a><a href="../../study/">Market study</a><a href="../../board/">Asset directory</a><a href="./" aria-current="page">Check a pool</a><a href="../../method/">Methodology</a></nav></header>
<main id="main">
  <p class="kicker" id="kicker">Volume integrity</p>
  <h1 class="page-title">Is the volume real?</h1>
  <p class="standfirst" id="lead"></p>
  <h2 class="sub-title">Check any pool yourself</h2>
  <form id="any" class="filters">
    <label>Pool address <input id="pooladdr" value="8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF" spellcheck="false" autocomplete="off"/></label>
    <label>Window <select id="hours"><option value="2">2 hours</option><option value="8">8 hours</option></select></label>
    <button class="ghost" type="submit">Check this pool</button>
  </form>
  <p class="note" id="livestatus">Runs in this browser against public endpoints. No key, no server, nothing stored. An unreadable transaction is reported, never counted as zero.</p>
  <div id="live"></div>
  <h2 class="sub-title">Recorded example · TSLAx, 13 Dec</h2>
  <div class="filters" id="ctl">
    <label>Pool <select id="pool"></select></label>
    <label>Window <select id="win"></select></label>
  </div>
  <section class="paper">
    <div class="facts" id="stats"></div>
    <p class="note" id="note"></p>
  </section>
  <h2 class="sub-title">Buys behind the number</h2>
  <div class="table-wrap"><table><thead><tr><th>Time (UTC)</th><th class="num">USDC</th><th>Class</th><th>Signature</th></tr></thead><tbody id="rows"></tbody></table></div>

  <p class="note">Pass-through means the stock was traced into a second swap in the same transaction. A retained balance or an unreadable transaction never counts as demand. Routing is not intent.</p>
  <p class="note">The HP-only share is shown separately: it counts only buys routed into the token followed in the 13 Dec story. Monday's windows appear here once captured.</p>
</main>
<script>const D=${JSON.stringify(data)};
const fmt=(n)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
const poolSel=document.getElementById("pool"), winSel=document.getElementById("win");
Object.entries(D.pools).forEach(([k,v])=>{const o=document.createElement("option");o.value=k;o.textContent=v.name;poolSel.append(o);});
poolSel.value=${JSON.stringify(firstPool)};
function fillWindows(){const p=D.pools[poolSel.value];winSel.innerHTML="";Object.entries(p.windows).forEach(([k,v])=>{const o=document.createElement("option");o.value=k;o.textContent=v.label;winSel.append(o);});if(!p.windows[${JSON.stringify(firstWindow)}])winSel.selectedIndex=0;}
function draw(){
  const p=D.pools[poolSel.value]; const k=winSel.value; const s=p.windows[k]||Object.values(p.windows)[0]; const key=p.windows[k]?k:Object.keys(p.windows)[0];
  document.getElementById("kicker").textContent="Volume integrity · "+p.name;
  document.getElementById("lead").textContent = key==="hour"
    ? \`In one hour, \${s.passShare}% of \${fmt(s.usdc)} USDC of \${p.name} buys left the pool in the same transaction to buy something else.\${s.small?\` \${s.buys} buys, every one read — a signal, not a rate.\`:""}\`
    : key==="full" ? \`Across the captured span, \${s.passShare}% of \${fmt(s.usdc)} USDC was routed onward. Zoom into a single hour and the same activity can read as almost all of it.\`
    : \`\${s.label}: \${s.passShare==null?"no usable buys":s.passShare+"% of "+fmt(s.usdc)+" USDC routed onward"}\${s.small?\` — \${s.buys} buys, small sample\`:""}.\`;
  const stats=[["Buys",s.buys],["USDC bought",fmt(s.usdc)],["Routed onward",fmt(s.passUsdc)],["Share routed", s.passShare==null?"—":s.passShare+"%"+(s.small?" (small)":"")],["Into HP only", s.hpShare==null?"—":s.hpShare+"%"],["Direct",s.direct],["Unresolved",s.unresolved]];
  document.getElementById("stats").innerHTML=stats.map(([a,b])=>\`<div><dt>\${a}</dt><dd>\${b}</dd></div>\`).join("");
  document.getElementById("note").textContent = s.small ? \`\${s.buys} buy\${s.buys===1?"":"s"} — treat the share as a signal, not a rate. Every row is real and readable.\` : s.unresolved ? \`\${s.unresolved} transaction(s) could not be read and are excluded from the share, not counted as zero or as direct.\` : "Every buy in this view was read from a finalized transaction.";
  const list=p.rows.filter(r=>r.w===(key==="hour"||key==="full"?"FULL":key) && (key!=="hour" || (Date.parse(r.t)>=${HOUR_START}&&Date.parse(r.t)<${HOUR_END}))).sort((a,b)=>a.t<b.t?1:-1);
  document.getElementById("rows").innerHTML=list.map(r=>\`<tr><td>\${r.t.slice(11,19)}</td><td class="num">\${fmt(r.usdc)}</td><td><span class="chip \${r.state==="PASS_THROUGH"?"warn":r.state==="DIRECT"?"ok":"unknown"}">\${r.state.toLowerCase().replace(/_/g," ")}</span></td><td><a href="https://explorer.solana.com/tx/\${r.sig}" target="_blank" rel="noopener">\${r.sig.slice(0,10)}…</a></td></tr>\`).join("")||'<tr><td colspan="4" class="empty">No captures for this window yet.</td></tr>';
}
poolSel.addEventListener("change",()=>{fillWindows();draw();});
winSel.addEventListener("change",draw);
fillWindows();draw();
</script><script src="../../assets/check.js?v=${Date.now()}"></script></body></html>`;
writeFileSync("web/flow/check/index.html", html);
console.log("built", JSON.stringify(Object.fromEntries(Object.entries(data.pools).map(([k,v]) => [k, Object.fromEntries(Object.entries(v.windows).map(([w,s]) => [w, s.passShare]))]))));
