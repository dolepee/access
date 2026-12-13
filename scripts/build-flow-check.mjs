// Builds /flow/check/ from the classified feed. Run after build-pages (which wipes web/).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const c = JSON.parse(readFileSync("evidence/flow/classification.json", "utf8"));
const rows = c.rows.filter((r) => r.side === "buy");
const HOUR_START = Date.parse("2026-12-13T10:30:00Z");
const HOUR_END = Date.parse("2026-12-13T11:30:00Z");
const HP = "CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g";

const sum = (list) => {
  const s = { buys: list.length, usdc: 0, passUsdc: 0, pass: 0, direct: 0, unresolved: 0, hpUsdc: 0 };
  for (const r of list) {
    const usdc = Number(r.fromAmount || 0);
    if (r.state.startsWith("UNRESOLVED")) { s.unresolved++; continue; }
    s.usdc += usdc;
    if (r.state === "PASS_THROUGH") {
      s.passUsdc += usdc;
      s.pass++;
      if (r.traced?.mint === HP) s.hpUsdc += usdc;
    }
    if (r.state === "DIRECT") s.direct++;
  }
  s.passShare = s.usdc ? +(100 * s.passUsdc / s.usdc).toFixed(2) : null;
  s.hpShare = s.usdc ? +(100 * s.hpUsdc / s.usdc).toFixed(2) : null;
  return s;
};

const inHour = rows.filter((r) => Date.parse(r.ts) >= HOUR_START && Date.parse(r.ts) < HOUR_END);
const data = {
  ticker: "TSLAx",
  pool: "8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF",
  windows: {
    hour: { label: "10:30–11:30 UTC, 13 Dec", ...sum(inHour) },
    full: { label: "Captured feed, 03:12–11:05 UTC", ...sum(rows) },
  },
  rows: rows.map((r) => ({ t: r.ts, sig: r.sig, usdc: +Number(r.fromAmount || 0).toFixed(6), state: r.state, mint: r.traced?.mint || null })),
};

mkdirSync("web/flow/check", { recursive: true });
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="description" content="Decompose a tokenised-equity pool's buy volume into direct purchases and pass-through routing, by window, with the transactions behind it."/>
<title>Volume check · Access</title>
<link rel="stylesheet" href="/assets/style.css"/></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead"><a class="wordmark" href="/">Access</a><nav><a href="/">Explore</a><a href="/flow/">Follow the stock</a><a href="/study/">Market study</a><a href="/board/">Asset directory</a><a href="/method/">Methodology</a></nav></header>
<main id="main">
  <p class="kicker">Volume integrity · TSLAx / USDC</p>
  <h1 class="page-title">Is the volume real?</h1>
  <p class="standfirst" id="lead"></p>
  <div class="segmented" id="win" role="group" aria-label="Window">
    <button data-w="hour" class="on" aria-pressed="true">One hour</button>
    <button data-w="full" aria-pressed="false">Captured span</button>
  </div>
  <section class="paper">
    <div class="facts" id="stats"></div>
    <p class="note" id="note"></p>
  </section>
  <h2 class="sub-title">Buys behind the number</h2>
  <div class="table-wrap"><table><thead><tr><th>Time (UTC)</th><th class="num">USDC</th><th>Class</th><th>Signature</th></tr></thead><tbody id="rows"></tbody></table></div>
  <p class="note">Pass-through means the stock was traced into a second swap in the same transaction. A retained balance or an unreadable transaction never counts as demand. Routing is not intent.</p>
  <p class="note">HP-specific share is shown separately: it counts only buys routed into the token followed in the 13 Dec story.</p>
</main>
<script>const D=${JSON.stringify(data)};
const fmt=(n)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
function draw(w){
  const s=D.windows[w];
  document.getElementById("lead").textContent = w==="hour"
    ? \`In one hour, \${s.passShare}% of \${fmt(s.usdc)} USDC of TSLAx buys left the pool in the same transaction to buy something else.\`
    : \`Across the captured span, \${s.passShare}% of \${fmt(s.usdc)} USDC was routed onward. Zoom into a single hour and the same activity can read as almost all of it.\`;
  const stats=[["Buys",s.buys],["USDC bought",fmt(s.usdc)],["Routed onward",fmt(s.passUsdc)],["Share routed",s.passShare==null?"—":s.passShare+"%"],["Into HP only",s.hpShare==null?"—":s.hpShare+"%"],["Direct",s.direct],["Unresolved",s.unresolved]];
  document.getElementById("stats").innerHTML=stats.map(([k,v])=>\`<div><dt>\${k}</dt><dd>\${v}</dd></div>\`).join("");
  document.getElementById("note").textContent = s.unresolved ? \`\${s.unresolved} transaction(s) could not be read and are excluded from the share, not counted as zero or as direct.\` : "Every buy in this view was read from a finalized transaction.";
  const from=w==="hour"?${HOUR_START}:0, to=w==="hour"?${HOUR_END}:Infinity;
  const list=D.rows.filter(r=>{const t=Date.parse(r.t);return t>=from&&t<to;}).sort((a,b)=>a.t<b.t?1:-1);
  document.getElementById("rows").innerHTML=list.map(r=>\`<tr><td>\${r.t.slice(11,19)}</td><td class="num">\${fmt(r.usdc)}</td><td><span class="chip \${r.state==="PASS_THROUGH"?"warn":r.state==="DIRECT"?"ok":"unknown"}">\${r.state.toLowerCase().replace(/_/g," ")}</span></td><td><a href="https://explorer.solana.com/tx/\${r.sig}" target="_blank" rel="noopener">\${r.sig.slice(0,10)}…</a></td></tr>\`).join("");
}
document.querySelectorAll("[data-w]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("[data-w]").forEach(x=>{x.classList.toggle("on",x===b);x.setAttribute("aria-pressed",x===b?"true":"false")});draw(b.dataset.w)}));
draw("hour");
</script></body></html>`;
writeFileSync("web/flow/check/index.html", html);
console.log("flow check built", JSON.stringify({ hour: data.windows.hour.passShare, full: data.windows.full.passShare, hp: data.windows.full.hpShare }));
