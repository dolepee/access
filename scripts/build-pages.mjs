// Static site generator. Emits real pages, not a single document:
//   index.html          research summary + panel board
//   board/index.html    full census, filterable, paginated client-side
//   c/<slug>/           one page per company
//   a/<mint>/           one page per mint, with evidence and live refresh
//   method/ evidence/   method and provenance
// Inputs: evidence/census-saturday.json, evidence/panel-saturday.json

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { oracleCard } from "./oracle-card-data.mjs";
import { buildOracleResearch } from "./build-oracle-research.mjs";
import { retainImmutableHistory, currentAssetURL } from "./immutable-assets.mjs";
import { navigationCSS, primaryNavigation, researchNavigation } from "./site-navigation.cjs";
import {activeMultiplier,displayedAmount,rawVsLaterSupply,readScaleProof,scaleConfigured,SOLANA_SCALE_GUIDE} from "./scaled-display.mjs";
const oracleShare=oracleCard();
const scaleProof=readScaleProof();

const stamp=process.env.SOURCE_DATE_EPOCH;
if(stamp!=null&&(!/^\d+$/.test(stamp)||!Number.isSafeInteger(Number(stamp))||Number(stamp)>8640000000000))throw Error("Invalid SOURCE_DATE_EPOCH");
const buildTime=stamp==null?Date.now():Number(stamp)*1000;
const BUILD = process.env.ACCESS_BUILD || buildTime;

const census = JSON.parse(readFileSync("evidence/census-saturday.json", "utf8"));
const panel = JSON.parse(readFileSync("evidence/panel-saturday.json", "utf8"));
let depth = null, capacity = null, requote = null, holders = {};
try { depth = JSON.parse(readFileSync("evidence/depth-depth.json", "utf8")); } catch {}
try { capacity = JSON.parse(readFileSync("evidence/capacity.json", "utf8")); } catch {}
try { requote = JSON.parse(readFileSync("evidence/requote.json", "utf8")); } catch {}
try { holders = JSON.parse(readFileSync("evidence/holders.json", "utf8")); } catch {}
let facts = {};
try { facts = JSON.parse(readFileSync("evidence/mint-facts.json", "utf8")); } catch {}
const observedHolderRanks = Object.values(holders).filter(x=>x.ok&&Number.isFinite(x.top10_pct)).map(x=>x.top10_pct).sort((a,b)=>a-b);
const holderMedian = observedHolderRanks.length ? (observedHolderRanks[Math.floor((observedHolderRanks.length-1)/2)] + observedHolderRanks[Math.floor(observedHolderRanks.length/2)])/2 : null;
let dupGaps = null;
try { dupGaps = JSON.parse(readFileSync("evidence/duplicate-gaps.json", "utf8")); } catch {}
const OUT = "web";

const quarantined = c => c.coingecko_id === "backed-by-belief" || c.mint === "51SfaAyrYaR8FpibXT4TXtxEpnZSNoDwYVRojtKupump";
const issuerOf = (c) => {
  if (quarantined(c)) return "other";
  const id = String(c.coingecko_id || "").toLowerCase();
  const n = String(c.name || "").toLowerCase();
  if (id.includes("ondo") || n.includes("ondo tokenized")) return "ondo";
  if (id.includes("xstock") || n.endsWith("xstock")) return "xstock";
  if (id.includes("securitize") || n.includes("securitize")) return "securitize";
  if (id.includes("dinari")) return "dinari";
  if (id.includes("backed")) return "backed";
  return "other";
};
const ISSUER_LABEL = { ondo: "Ondo", xstock: "xStocks", securitize: "Securitize", dinari: "Dinari", backed: "Backed", other: "Other" };

const companyOf = (name = "") => {
  const cleaned = name
    .replace(/\s*\(Ondo Tokenized[^)]*\)|\s*\(Ondo Tokenized\)/i, "")
    .replace(/\s*xStock$/i, "")
    .replace(/\s*\(Securitize Tokenized Stock\)/i, "")
    .replace(/\s*\((?:Tokenized|Ondo)[^)]*\)/i, "")
    .trim();
  // corporate suffixes are not part of the company's identity for grouping
  return cleaned
    .replace(/[,\s]+(?:Inc\.?|Incorporated|Corp\.?|Corporation|Company|Co\.|Ltd\.?|Limited|PLC|plc|N\.V\.|NV|SE|AG|S\.A\.|SA|Holdings|Group|Technologies|Technology)$/i, "")
    .replace(/\s+Class\s+[A-Z]$/i, "")
    .trim();
};

const assetType = (name = "") => {
  const n = name.toLowerCase();
  if (/\betf\b/.test(n)) return "etf";
  if (/\b(fund|trust|shares)\b/.test(n) && !/stock/.test(n)) {
    if (/(gold|silver|platinum|palladium|copper|oil|crude|natural gas|commodity)/.test(n)) return "commodity";
    return "etf";
  }
  if (/(gold|silver|platinum|palladium|copper|crude oil|natural gas)/.test(n) && !/stock|inc|corp|company/.test(n)) return "commodity";
  return "stock";
};

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown";

const panelOf = new Map();
for (const r of panel.rows) panelOf.set(`${r.mint}:${r.size_usdc}`, r);

const quoteDisplay=(p,f)=>{
 const buyRaw=p.buy?.out_raw ?? null;
 const config=scaleProof.rows.get(p.mint);
 const scale=buyRaw===null?null:activeMultiplier(f,p.quoted_at,config);
 return {buyRaw,scale,buyUnits:displayedAmount(buyRaw,f.decimals,scale),aboveSupply:rawVsLaterSupply(buyRaw,p.quoted_at,f,config)};
};
const slot = (c, size) => {
  const f = facts[c.mint] || {};
  const supplyUi = f.supply_ui ?? c.supply ?? null;
  if (supplyUi === 0) return { state: "ZERO_SUPPLY", back: null, ret: null, route: null, routing: null, at: c.checked_at, warning: "mint exists with zero supply" };
  const p = panelOf.get(`${c.mint}:${size}`);
  if (p) {
    const display=quoteDisplay(p,f);
    return {
      state: p.state, back: p.back_usdc, ret: p.return_pct,
      route: p.buy?.route ?? null, reverseRoute: p.reverse?.route ?? null,
      routing: p.routing_test ?? null, at: p.quoted_at,
      ...display,
      warning: display.aboveSupply===true ? "Quoted output exceeds a later raw supply snapshot; supply at quote time is unknown. Excluded from threshold counts as a conservative screen." : null,
    };
  }
  const q = size === 100 ? c.v2_100 : c.v2_1000;
  return q && q.ok
    ? { state: "BUY_ONLY", back: null, ret: null, route: q.route ?? null, routing: null, at: c.checked_at,
        warning: "buy quoted; no exit leg measured outside the panel" }
    : { state: "NO_BUY_QUOTE", back: null, ret: null, route: null, routing: null, at: c.checked_at };
};

const assets = census.map((c) => {
  const name = c.name || c.symbol || "";
  return {
    mint: c.mint, symbol: c.symbol, name,
    company: companyOf(name), issuer: issuerOf(c),
    type: quarantined(c) ? "other" : assetType(name),
    identityQuarantined: quarantined(c),
    pools: c.pools ?? null, reserve: c.reserve_usd ?? null, supply: c.supply ?? null,
    at100: slot(c, 100), at1000: slot(c, 1000),
  };
});

const bySymbol = new Map();
for (const a of assets) {
  const k = String(a.symbol || "").toLowerCase();
  if (!k) continue;
  if (!bySymbol.has(k)) bySymbol.set(k, []);
  bySymbol.get(k).push(a);
}
const duplicateTickers = [...bySymbol.entries()].filter(([, v]) => new Set(v.map((x) => x.mint)).size > 1);

const byCompany = new Map();
for (const a of assets) {
  const k = a.company.toLowerCase();
  if (!byCompany.has(k)) byCompany.set(k, { name: a.company, items: [] });
  byCompany.get(k).items.push(a);
}

const multi = [...byCompany.entries()]
  .map(([, v]) => v)
  .filter((v) => new Set(v.items.map((i) => i.mint)).size > 1)
  .sort((a, b) => b.items.length - a.items.length);

const authorityClusters = (() => {
  const m = {};
  for (const [mint, f] of Object.entries(facts)) {
    const k = f.mint_authority || "none";
    (m[k] ||= []).push(mint);
  }
  return m;
})();

const clusterOf = (mint) => {
  const a = facts[mint]?.mint_authority;
  if (!a) return null;
  const group = authorityClusters[a] || [];
  if (group.length < 3) return null;
  // name the cluster by the issuers its mints belong to
  const issuers = new Set(group.map((m) => issuerOf(census.find((c) => c.mint === m) || {})));
  return { authority: a, size: group.length, issuers: [...issuers] };
};

const controlsFor = (mint) => {
  const f = facts[mint] || {};
  const bits = [];
  if (f.freeze_authority) bits.push("freeze");
  if (f.permanent_delegate) bits.push("delegate");
  if (f.transfer_hook_program) bits.push("hook");
  if (f.paused === true) bits.push("paused");
  if (scaleConfigured(f)) bits.push("scaled");
  return bits;
};

const poolsLabel = (mint) => {
  const f = facts[mint] || {};
  if (f.pools_exact == null) return "not checked";
  if (f.pools_exact >= 200) return "200+ (pagination capped)";
  return String(f.pools_exact);
};

const panelMints = new Set(panel.rows.map((r) => r.mint));
let comparison = null;

const embed = (v) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
const usd = (n) => n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n) => n == null ? "—" : `${n.toFixed(2)}%`;

const stateText = (s) => ({
  TWO_WAY: "quoted", QUOTED: "quoted",
  UNKNOWN_MARKET_HOURS: "unknown — market hours",
  UNKNOWN_NO_MAKER: "unknown — no market maker",
  UNKNOWN_NO_QUOTE_RETURNED: "unknown — no quote returned",
  UNKNOWN_RATE_LIMIT: "unknown — rate limited",
  NO_ROUTE: "no route", ZERO_SUPPLY: "zero supply",
  NOT_IN_PANEL: "not measured",
  BUY_ONLY: "buy quoted, exit not measured",
  NO_BUY_QUOTE: "no buy quote",
}[s] || "unknown");

const head = (title, rel = "", active = "") => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(title)} · Access</title>
<meta property="og:title" content="${esc(title)} · Access"/>
<meta property="og:description" content="Follow tokenised stocks across Solana pools. Explore observed trades and compare issuer quotes. Access executes nothing."/>
<meta property="og:type" content="article"/>
<meta property="og:image" content="https://access.dolepee.com/assets/og.png"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:image" content="https://access.dolepee.com/assets/og.png"/>
<meta name="theme-color" content="#fbf9f5"/>
<meta name="description" content="Follow tokenised stocks across Solana pools. Explore observed trades and compare issuer quotes. Access executes nothing."/>
${title==='Size a position'?'<link rel="stylesheet" href="../assets/position.css"/>':''}
<link rel="icon" href="${rel}assets/favicon.svg" type="image/svg+xml"/>
<link rel="stylesheet" href="${rel}assets/style.css?v=${BUILD}"/>
<link rel="stylesheet" href="/assets/journey.css?v=${BUILD}">
<script defer src="/assets/journey.js?v=${BUILD}"></script>
${navigationCSS}${["Evidence","Oracle Quote Audit","Saturday vs Monday","Company names, multiple mints"].includes(title)?'\n<link rel="stylesheet" href="/assets/access-workflow-v1.css">':""}
</head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead access-nav-shell">
  <a class="wordmark" href="${rel}./">Access</a>
  ${primaryNavigation(active)}
</header>`;

const foot = (rel = "") => `<footer>
  <div class="foot-cols">
    <div>
      <p class="foot-brand">access.</p>
      <p class="small">Quotes from Jupiter V2. Mint candidates, pool data and grouping from CoinGecko. Onchain reads over Solana RPC. Nothing signed, nothing executed.</p>
    </div>
    <div>
      <p class="foot-head">Research</p>
      <a href="${rel}study/">Market study</a>
      <a href="${rel}runs/">Runs</a>
      <a href="${rel}duplicates/">Duplicates</a>${comparison ? `
      <a href="${rel}compare/">Saturday vs Monday</a>` : ""}
    </div>
    <div>
      <p class="foot-head">Evidence</p>
      <a href="${rel}evidence/">Provenance</a>
      <a href="${rel}method/">Method and limits</a>
      <a href="https://github.com/dolepee/access">Repository</a>
    </div>
  </div>
  <p class="small foot-fine">Data provided by <a href="https://www.coingecko.com/">CoinGecko</a> · method ${esc(panel.methodology)} · Saturday issuer panel ${esc(panel.quoted_at.slice(0, 16).replace("T", " "))} UTC</p>
  ${researchNavigation({existing:["/method/","/evidence/"]})}
</footer></body></html>`;

// ---------- data payloads ----------
const boardRows = assets
  .filter((a) => a.pools != null || a.at100.state !== "NOT_IN_PANEL")
  .map((a) => ({
    c: a.company, s: a.symbol, m: a.mint, i: a.issuer,
    p: a.pools, r: a.reserve,
    s1: a.at100.state, s2: a.at1000.state,
    r1: a.at100.ret, r2: a.at1000.ret,
    b1: a.at100.back ?? null, b2: a.at1000.back ?? null,
    pg: panelMints.has(a.mint),
    t: a.type, ...(a.identityQuarantined ? { identityQuarantined:true } : {}), ex: Boolean(a.at1000.aboveSupply), k: facts[a.mint]?.checked_at ? (controlsFor(a.mint).join(",") || "none") : "unchecked",
  }));

const firstScreen = panel.rows.map((r) => {
  const {aboveSupply}=quoteDisplay(r,facts[r.mint] || {});
  return { n: r.company, i: r.issuer, s: r.size_usdc, st: r.state, r: r.return_pct, ex: aboveSupply===true };
});

const hlDefault = (() => {
  const rows = firstScreen.filter((r) => r.s === 1000 && !r.ex);
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.n)) by.set(r.n, { quoted: false, met: 0, unknown: 0 });
    const c = by.get(r.n);
    if (r.st === "TWO_WAY" && r.r != null) { c.quoted = true; if (r.r >= 99) c.met++; }
    else c.unknown++;
  }
  let met = 0, both = 0, unknownQuotes = 0;
  for (const [, c] of by) { if (c.met >= 1) met++; if (c.met >= 2) both++; unknownQuotes += c.unknown; }
  return { total: by.size, met, both, unknownQuotes };
})();

const searchIndex = [...byCompany.entries()].map(([k, v]) => ({
  n: v.name, u: `c/${slug(v.name)}/`,
  i: [...new Set(v.items.map((x) => x.symbol))].slice(0, 6),
  x: v.items.length,
}));

// ---------- render helpers ----------
function card(a, size, level = "h3") {
  const v = size === 1000 ? a.at1000 : a.at100;
  const quoted = v.state === "TWO_WAY" && v.ret != null;
  const routing = v.routing
    ? `<p class="meta routing">Router test · JupiterZ excluded: <strong>${esc(v.routing.restricted?.quoted ? "quoted" : stateText(v.routing.restricted?.state))}</strong>
       · default retry: <strong>${esc(v.routing.default_retry?.quoted ? "quoted" : stateText(v.routing.default_retry?.state))}</strong></p>`
    : "";
  const pools = v.route && /jupiterz|rfq|dflow/i.test(v.route) && !a.pools ? " · RFQ route, no pool"
    : a.pools == null ? "" : ` · ${a.pools} pool${a.pools === 1 ? "" : "s"}`;
  return `<article class="card ${quoted ? "" : "unknown"}">
    <p class="issuer">${esc(ISSUER_LABEL[a.issuer] || a.issuer)}</p>
    <${level}>${panelMints.has(a.mint) ? `<a href="../../a/${a.mint}/">${esc(a.symbol)}</a>` : esc(a.symbol)}</${level}>
    <p class="big${quoted ? "" : " word"}">${quoted ? usd(v.back) : "Exit not measured"}${quoted ? `<small> USDC back on ${size.toLocaleString()}</small>` : ""}</p>
    ${quoted ? `<div class="lane"><div class="track"><div class="fill ${a.issuer === "ondo" ? "ondo" : ""} ${v.ret < 80 ? "low" : ""}" style="width:${Math.max(0, Math.min(100, v.ret))}%"></div></div></div>` : ""}
    <p class="meta">${quoted ? `${pct(v.ret)} of the starting amount` : esc(stateText(v.state))}</p>
    <p class="meta"><span class="chip ${quoted ? "ok" : (v.state === "NOT_IN_PANEL" || v.state === "BUY_ONLY") ? "" : "unknown"}">${quoted ? "quoted" : (v.state === "NOT_IN_PANEL" || v.state === "BUY_ONLY") ? "not measured" : "unknown"}</span>${v.route ? ` · buy ${esc(v.route)}` : ""}${v.reverseRoute ? ` · exit ${esc(v.reverseRoute)}` : ""}${pools}</p>
    ${routing}
    <p class="meta">${panelMints.has(a.mint) ? `<a href="../../a/${a.mint}/">evidence for ${esc(a.symbol)}</a> · ` : ""}<code class="mint">${esc(a.mint.slice(0, 8))}…${esc(a.mint.slice(-4))}</code></p>
  </article>`;
}


// ---------- return distribution ----------
const dist = [...byCompany.entries()]
  .map(([, v]) => {
    const x = v.items.find((i) => i.issuer === "xstock")?.at1000.ret ?? null;
    const o = v.items.find((i) => i.issuer === "ondo")?.at1000.ret ?? null;
    return { name: v.name, x, o };
  })
  .filter((r) => r.x != null || r.o != null)
  .sort((a, b) => Math.min(a.x ?? 101, a.o ?? 101) - Math.min(b.x ?? 101, b.o ?? 101));

const W = 940, LEFT = 190, ROW = 30, PAD = 8, H = dist.length * ROW + 34;
const X = (pctVal) => LEFT + (Math.max(0, Math.min(100, pctVal)) / 100) * (W - LEFT - PAD);
const band = (from, to) => `<rect x="${X(from)}" y="0" width="${Math.max(1, X(to) - X(from))}" height="${H - 30}" fill="#f2ede3"/>`;
const ticks = [0, 25, 50, 75, 100].map((t) => `
  <line x1="${X(t)}" y1="0" x2="${X(t)}" y2="${H - 30}" stroke="#e2ddd2" stroke-width="1"/>
  <text x="${X(t)}" y="${H - 12}" text-anchor="middle" class="axis">${t}%</text>`).join("");

const rows = dist.map((r, i) => {
  const y = i * ROW + 20;
  const dot = (val, shape, color, label) => {
    if (val == null) return `<text x="${LEFT + 4}" y="${y + 4}" class="axis">${label}: no quote</text>`;
    const cx = X(val);
    const mark = shape === "circle"
      ? `<circle cx="${cx}" cy="${y}" r="5" fill="${color}"/>`
      : `<rect x="${cx - 4.5}" y="${y - 4.5}" width="9" height="9" fill="${color}"/>`;
    const tag = val < 95 ? `<text x="${cx + 10}" y="${y + 4}" class="axis value">${val.toFixed(2)}%</text>` : "";
    return `<g><title>${esc(r.name)} — ${label}: ${val.toFixed(2)}% back</title>${mark}${tag}</g>`;
  };
  return `<g>
    <text x="0" y="${y + 4}" class="axis company">${esc(r.name)}</text>
    <line x1="${X(0)}" y1="${y}" x2="${X(100)}" y2="${y}" stroke="#ebe5d9" stroke-width="1"/>
    ${dot(r.o, "square", "#8a3a12", "Ondo")}
    ${dot(r.x, "circle", "#1f4d3a", "xStocks")}
  </g>`;
}).join("");

const chartSvg = `<section class="paper">
  <div class="charthead">
    <h2>What 1,000 USDC comes back as</h2>
    <div class="legend"><span>xStocks</span><span>Ondo</span></div>
  </div>
  <div class="lanes">
    ${dist.map((r) => `<div class="lrow">
      <a class="lname" href="c/${slug(r.name)}/">${esc(r.name)}</a>
      <div class="lbars">
        <div class="track" title="xStocks ${r.x == null ? "no quote" : r.x.toFixed(2) + "%"}"><div class="fill ${r.x != null && r.x < 80 ? "low" : ""}" style="width:${r.x == null ? 0 : Math.max(0, Math.min(100, r.x))}%"></div></div>
        <div class="track" title="Ondo ${r.o == null ? "no quote" : r.o.toFixed(2) + "%"}"><div class="fill ondo ${r.o != null && r.o < 80 ? "low" : ""}" style="width:${r.o == null ? 0 : Math.max(0, Math.min(100, r.o))}%"></div></div>
      </div>
      <div class="lval"><b>${r.x == null ? "—" : r.x.toFixed(2) + "%"}</b><span>${r.o == null ? "unknown" : r.o.toFixed(2) + "%"}</span></div>
    </div>`).join("")}
  </div>
  <div class="laxis"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
  <p class="chart-note">Each bar is a quoted round trip — buy, then quote the exit — not an execution. A missing quote is shown as an empty track, never as zero.</p>
</section>`;


// ---------- featured comparison ----------
const feat = (() => {
  const names = ["Abbott", "Accenture", "Oracle"];
  for (const n of names) {
    const rows = panel.rows.filter((r) => r.company === n && r.size_usdc === 1000);
    const x = rows.find((r) => r.issuer === "xstock");
    const o = rows.find((r) => r.issuer === "ondo");
    if (x?.return_pct != null && o?.return_pct != null) return { n, x, o };
  }
  return null;
})();
const featHtml = feat ? `<section class="feature">
  <div class="feature-copy">
    <p class="eyebrow">Featured observation</p>
    <h2>One company.<br>Two very different exits.</h2>
    <p class="sub">The same 1,000 USDC ticket, the same minute. ${esc(feat.n)} comes back at ${feat.o.return_pct.toFixed(2)}% on Ondo and ${feat.x.return_pct.toFixed(2)}% on xStocks. This is quoted friction, not a trade.</p>
    <a class="link" href="c/${slug(feat.n)}/">See the ${esc(feat.n)} comparison →</a>
  </div>
  <div class="feature-visual">
    <div class="fv-head"><div class="coicon">${esc(feat.x.symbol.slice(0, 3).toUpperCase())}</div><div><b>${esc(feat.n)}</b><div class="tiny">Two representations · Solana</div></div><span class="tiny">1,000 USDC</span></div>
    <div class="lane"><div class="lanehead"><b>Ondo</b><strong>${feat.o.back_usdc.toFixed(2)} <span class="tiny">USDC</span></strong></div><div class="track"><div class="fill ondo" style="width:${Math.min(100, feat.o.return_pct)}%"></div></div></div>
    <div class="lane"><div class="lanehead"><b>xStocks</b><strong>${feat.x.back_usdc.toFixed(2)} <span class="tiny">USDC</span></strong></div><div class="track"><div class="fill low" style="width:${Math.min(100, feat.x.return_pct)}%"></div></div></div>
    <p class="tiny">Quoted round trip at 1,000 USDC · 12 Dec 2026 · nothing executed</p>
  </div>
</section>` : "";

// ---------- index ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "assets"), { recursive: true });
const copyTree = (from, to) => {
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from, { withFileTypes: true })) {
    const src = join(from, f.name);
    const dst = join(to, f.name);
    if (f.isDirectory()) copyTree(src, dst);
    else writeFileSync(dst, readFileSync(src));
  }
};
copyTree("web-src/assets", join(OUT, "assets"));
copyTree("web-src/writing", join(OUT, "writing"));
retainImmutableHistory(join(OUT,"assets"));
const POSITION_JS=currentAssetURL("position.js","web-src/assets/position.js",join(OUT,"assets"));
const FLOW_JS=currentAssetURL("flow.js","web-src/assets/flow.js",join(OUT,"assets"));

const panelCompanies = [...byCompany.entries()]
  .filter(([, v]) => v.items.some((i) => i.at1000.state === "TWO_WAY"))
  .map(([, v]) => {
    const x = v.items.find((i) => i.issuer === "xstock");
    const o = v.items.find((i) => i.issuer === "ondo");
    const gap = x?.at1000.ret != null && o?.at1000.ret != null ? Math.abs(x.at1000.ret - o.at1000.ret) : null;
    return { name: v.name, x, o, gap };
  })
  .filter((r) => r.x?.at1000.ret != null || r.o?.at1000.ret != null)
  .sort((a, b) => (b.gap ?? -1) - (a.gap ?? -1));

const capLabel = (v) => v == null ? "none" : v >= 100000 ? "≥ 100,000" : v >= 10000 ? "≥ 10,000" : v.toLocaleString();
const outcomeLabel = (o, th = 95) => {
  if (!o) return "—";
  if (o.kind === "capacity") return capLabel(o.at);
  if (o.kind === "capacity_untested_above") return `${capLabel(o.at)} (nothing larger tested)`;
  if (o.kind === "collapsed") return `${capLabel(o.at)} — fails at ${capLabel(o.fails_at)} (${o.returns_at_fail.toFixed(1)}%)`;
  if (o.kind === "unknown") return `untested — ${String(o.reason).toLowerCase().replace(/_/g, " ")}`;
  return "no size qualified";
};
const capRows = (() => {
  if (!capacity) return [];
  const comps = [...new Set(capacity.rows.map((r) => r.company))].sort();
  return comps.map((c) => ({
    company: c,
    x: capacity.rows.find((r) => r.company === c && r.issuer === "xstock"),
    o: capacity.rows.find((r) => r.company === c && r.issuer === "ondo"),
  }));
})();
const capOndo = capRows.filter((r) => r.o?.capacity["95"] >= 10000).length;
const capX = capRows.filter((r) => r.x?.capacity["95"] >= 10000).length;
const capCollapsed = capRows.filter((r) => r.x?.capacity["95"] != null && r.x.capacity["95"] < 1000).map((r) => r.company);
const controlsOf = (r) => {
  const one = (mint, tag) => {
    const b = controlsFor(mint);
    return `${tag} ${b.length ? b.join(" · ") : "none"}`;
  };
  const parts = [];
  if (r.x?.mint) parts.push(one(r.x.mint, "x"));
  if (r.o?.mint) parts.push(one(r.o.mint, "o"));
  return parts.join(" / ");
};

const capBlockHtml = (prefix = "") => capRows.length ? `
  <section class="board">
    <div class="board-head">
      <h2>Where the books run out</h2>
      <p>Largest ticket at which the round trip still returned at least 95%. Tested at 10, 100, 1,000 and 10,000 USDC for every
        company, and at 30,000 and 100,000 for all twelve. At 10 USDC none of the nine issuer pairs with two recorded quotes differed by more than five points;
        the gap opens as size grows. Exit controls are read from each mint's Token-2022 extensions.</p>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Company</th><th scope="col" class="num">xStocks capacity</th><th scope="col" class="num">Ondo capacity</th><th scope="col">Exit controls</th></tr></thead>
        <tbody>${capRows.map((r) => `<tr>
          <td><a href="${prefix}c/${slug(r.company)}/">${esc(r.company)}</a></td>
          <td class="num">${outcomeLabel(r.x?.outcome["95"])}</td>
          <td class="num">${outcomeLabel(r.o?.outcome["95"])}</td>
          <td class="small">${controlsOf(r)}</td></tr>`).join("")}</tbody>
      </table>
    </div>
    <p class="legend">"Untested" means the provider gave no usable quote at that size — it is not a failure.
      ${capOndo} of ${capRows.length} Ondo books absorbed 10,000 USDC at 95%+; ${capX} of ${capRows.length} xStocks books did.
      ${capCollapsed.length ? `${capCollapsed.join(", ")} had a highest qualifying xStocks size below 1,000 USDC.` : ""}</p>
  </section>` : "";

const boardHtml = panelCompanies.map((r) => `<tr>
  <td><a href="c/${slug(r.name)}/">${esc(r.name)}</a></td>
  <td>${r.x?.at1000.ret != null ? `${usd(r.x.at1000.back)} <span class="small">(${pct(r.x.at1000.ret)})</span>` : `<span class="small">${esc(stateText(r.x?.at1000.state || "NOT_IN_PANEL"))}</span>`}</td>
  <td>${r.o?.at1000.ret != null ? `${usd(r.o.at1000.back)} <span class="small">(${pct(r.o.at1000.ret)})</span>` : `<span class="small">${esc(stateText(r.o?.at1000.state || "NOT_IN_PANEL"))}</span>`}</td>
  <td class="num">${r.gap == null ? "—" : r.gap.toFixed(2) + " pp"}</td>
</tr>`).join("");

writeFileSync(join(OUT, "index.html"), `${head("Market intelligence")}
<main id="main">
  <section class="lede">
    <p class="kicker">Solana · TSLAx / USDC · 14 Dec 2026</p>
    <h1>Buy volume rose 30×.<br><em>What went onward?</em></h1>
    <p class="standfirst">In the first hour of US trading, just 2 of 1,112 observed TSLAx buys matched a second swap in the same transaction. The confirmed share was 3.15% in an earlier hour and 0.0008% later. The recorded ranges overlap: 3.1545% to 16.0829% early and 0.0008% to 3.7814% later.</p>
    <p class="disclaimer">Confirmed matches only. 14,207.68 USDC (3.78%) of opening-hour buy volume remained unresolved, enough to outweigh the change. This cannot establish a fall in actual routing or investor demand.</p>
    <p class="lede-cta"><a class="pos-go" href="/claim/">Test the finding →</a><a class="pos-alt" href="/flow/#monday">Read the findings</a><a class="pos-alt" href="/flow/check/">Check a USDC pool</a></p>
    <p class="disclaimer">10:30–11:30 and 14:30–15:30 UTC · Data provided by <a href="https://www.coingecko.com/">CoinGecko</a> via <a href="https://www.geckoterminal.com/">GeckoTerminal</a> and Solana.</p>
    <p class="disclaimer">Sunday’s small sample of nine buys showed 99.95% routed by volume. <a href="/flow/">Across 125 buys, 15.94% matched a second swap, including 5.39% linked to HP.</a></p>
    <p class="lede-stats"><span><strong>${[...byCompany.values()].filter((v) => new Set(v.items.map((i) => i.mint)).size > 1).length}</strong> <a href="/duplicates/">company name groups mapped to more than one Solana mint</a></span><span><strong>${assets.length.toLocaleString()}</strong> mints in the census</span><span><strong>${new Set(panel.rows.map((r) => r.company)).size}</strong> companies tested across ticket sizes on both issuers</span></p>
    <form class="searchbar" id="search" role="search" action="../../board/" method="get">
      <input id="q" name="q" type="search" aria-label="Search a company, ticker or token" placeholder="Search a company, ticker or token" list="companies" autocomplete="off"/><div id="ac" class="autocomplete" hidden></div>
      <button type="submit">Explore asset →</button>
    </form>
    <datalist id="companies">${[...byCompany.values()].slice(0, 400).map((v) => `<option value="${esc(v.name)}"></option>`).join("")}</datalist>
    <div class="examples">Try <a href="/c/abbott/">Abbott</a><a href="/c/tesla/">Tesla</a><a href="/c/nvidia/">NVIDIA</a><a href="/c/oracle/">Oracle</a></div>
    <p class="disclaimer">Browse the Saturday study below to compare buying and selling across issuers.</p>
  </section>

  ${featHtml}



  <section id="result" class="result" hidden></section>

  ${chartSvg}

  <section class="headline" id="headline">
    <p class="hl-figure"><span id="hl-count">${hlDefault.met}</span> <span class="hl-of">of ${hlDefault.total} companies</span></p>
    <p class="hl-say" id="hl-say">returned at least 99% of a 1,000 USDC round trip</p>
    <p class="hl-meta" id="hl-meta">${hlDefault.both} did so on both issuers · ${hlDefault.unknownQuotes} quotes unknown · sample ${hlDefault.total} companies, ${hlDefault.total * 2} mints · observed 12 Dec 2026, 11:40 UTC</p>
    <div class="hl-controls">
      <div class="segmented" role="group" aria-label="Ticket size">
        <button type="button" data-hl-size="100" aria-pressed="false">100 USDC</button>
        <button type="button" data-hl-size="1000" class="on" aria-pressed="true">1,000 USDC</button>
      </div>
      <div class="segmented" role="group" aria-label="Return threshold">
        <button type="button" data-hl-th="95" aria-pressed="false">95%</button>
        <button type="button" data-hl-th="98" aria-pressed="false">98%</button>
        <button type="button" data-hl-th="99" class="on" aria-pressed="true">99%</button>
        <button type="button" data-hl-th="99.5" aria-pressed="false">99.5%</button>
      </div>
    </div>
  </section>
  ${capBlockHtml("")}

  <section class="board">
    <div class="board-head">
      <h2>Where the issuers disagree</h2>
      <p>At 1,000 USDC. Only companies with a quote on both issuers are ranked; everything else keeps its state in the
        <a href="board/">full board</a>.</p>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Company</th><th scope="col">xStocks</th><th scope="col">Ondo</th><th scope="col" class="num">Gap</th></tr></thead>
        <tbody>${boardHtml}</tbody>
      </table>
    </div>
    <p class="legend"><span class="chip ok">quoted</span> <span class="chip unknown">unknown</span>
      A missing quote is unknown, never zero. An unusually low return is a quote observation; the cause was not established.</p>
  </section>
</main>
<script>window.__OBS__="${esc(panel.quoted_at)}";</script>
<script src="assets/app.js?v=${BUILD}"></script>
${foot()}`);

// ---------- company pages ----------
let pageCount = 1;
for (const [k, v] of byCompany) {
  const dir = join(OUT, "c", slug(v.name));
  mkdirSync(dir, { recursive: true });
  const items = v.items.sort((a, b) => (b.at1000.ret ?? -1) - (a.at1000.ret ?? -1));
  const inArchivedDepth=depth?.rows?.some(r=>r.company.toLowerCase()===v.name.toLowerCase());
  const gapRow = (() => {
    const x = items.find((i) => i.issuer === "xstock")?.at1000.ret;
    const o = items.find((i) => i.issuer === "ondo")?.at1000.ret;
    return x != null && o != null ? Math.abs(x - o).toFixed(2) : null;
  })();

  writeFileSync(join(dir, "index.html"), `${head(v.name, "../../")}
<main id="main" class="topic-company">
  <p class="kicker"><a href="../../board/">Board</a> · company</p>
  <h1 class="page-title">${esc(v.name)}</h1>
  <p class="standfirst">${items.length} representation${items.length === 1 ? "" : "s"} on Solana · 12 Dec 2026 UTC<span id="size-gap">${gapRow ? ` · ${gapRow} percentage points between the best and worst quoted exit at 1,000 USDC` : ""}</span>.</p>
  <div class="segmented" role="group" aria-label="Ticket size" data-company>
    <button type="button" data-size="100" aria-pressed="false">100 USDC</button>
    <button type="button" data-size="1000" class="on" aria-pressed="true">1,000 USDC</button>
  </div>
  <div class="cards" id="company-cards">
    ${items.map((a) => card(a, 1000, "h2")).join("")}
  </div>
  ${gapRow ? `<div class="callout"><div><div class="tiny">Difference between the two quoted exits</div><strong id="size-difference" aria-live="polite">${gapRow} pp</strong></div><p class="tiny">Same company, same minute, same ticket. This is quoted friction, not a realised return, and nothing was executed.</p></div>` : ""}
  <p class="legend">Quotes only. Nothing executed. Each card links to the evidence for that mint. ${inArchivedDepth?'<a id="archive-company-link" href="/size/?view=archive&amp;company='+encodeURIComponent(v.name)+'&amp;size=1000#archived-quotes">Compare these archived quotes by ticket size</a>.':""}</p>
</main>
<script>
  const cards = ${embed(items.map((a) => ({ a, c100: card(a, 100, "h2"), c1000: card(a, 1000, "h2") })))};
  const box = document.getElementById("company-cards");
  const setSize = (size, push) => {
    document.querySelectorAll("[data-company] button").forEach((x) => {
      const on = Number(x.dataset.size) === size;
      x.classList.toggle("on", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    box.innerHTML = cards.map((x) => size === 100 ? x.c100 : x.c1000).join("");
    const output = document.getElementById("size-difference");
    if (output) {
      const field = size === 100 ? "at100" : "at1000";
      const returns = ["xstock", "ondo"].map(i => cards.find(x => x.a.issuer === i)?.a[field]?.ret);
      const spread = returns.every(Number.isFinite) ? Math.abs(returns[0] - returns[1]).toFixed(2) : null;
      document.getElementById("size-gap").textContent = spread == null ? "" : " · " + spread + " percentage points between the two quoted exits at " + size.toLocaleString("en-US") + " USDC";
      output.textContent = spread == null ? "Not comparable" : spread + " pp";
    }
    const p = new URLSearchParams(location.search);
    p.set("size", String(size));
    if (push) history.replaceState(null, "", "?" + p.toString());
    const archiveLink = document.getElementById("archive-company-link");
    if (archiveLink) {
      const url = new URL(archiveLink.href);
      url.searchParams.set("size", String(size));
      archiveLink.href = url.pathname + url.search + url.hash;
    }
  };
  document.querySelectorAll("[data-company] button").forEach((b) => b.addEventListener("click", () => setSize(Number(b.dataset.size), true)));
  const q = new URLSearchParams(location.search);
  if (["100", "1000"].includes(q.get("size"))) setSize(Number(q.get("size")), false);
</script>
${foot("../../")}`);
  pageCount++;
}

// ---------- asset pages ----------
const capturedPoolByMint = new Map(Object.entries(JSON.parse(readFileSync("evidence/flow/prereg-pools.json","utf8")).pools).map(([scope,pool])=>[pool.mint,scope]));
for (const a of assets.filter((x) => panelMints.has(x.mint))) {
  const claimScope = capturedPoolByMint.get(a.mint);
  const dir = join(OUT, "a", a.mint);
  mkdirSync(dir, { recursive: true });
  const f = facts[a.mint] || {};
  const scaleConfig = scaleProof.rows.get(a.mint);
  const rows = [100, 1000].map((size) => {
    const v = size === 100 ? a.at100 : a.at1000;
    const units = v.buyUnits ?? (v.buyRaw==null ? "—" : "Unknown");
    const raw = v.buyRaw==null ? "" : ("<details><summary>Raw output</summary><code>"+esc(v.buyRaw)+"</code>"+(v.scale==null?"":" · display multiplier "+esc(v.scale))+"</details>");
    return `<tr><td>${size.toLocaleString()} USDC</td><td>${esc(units)}${raw}</td><td>${usd(v.back)}</td><td>${pct(v.ret)}</td>
      <td>${esc(stateText(v.state))}</td><td>${esc(v.route || "—")}</td><td>${esc(v.reverseRoute || "—")}</td>
      <td class="small">${esc((v.at || "").slice(0, 19).replace("T", " "))}</td></tr>`;
  }).join("");

  writeFileSync(join(dir, "index.html"), `${head(a.symbol, "../../")}
<main id="main">
  <p class="kicker"><a href="../../board/">Board</a> · <a href="../../c/${slug(a.company)}/">${esc(a.company)}</a> · mint</p>
  <h1 class="page-title">${esc(a.symbol)}</h1>
  <p class="standfirst">${esc(a.name)} · ${esc(ISSUER_LABEL[a.issuer] || a.issuer)}</p>

  ${(() => { const c = clusterOf(a.mint); return c ? `<p class="legend">Issuer identity: this mint shares its mint authority with ${c.size - 1} other mints in the matched panel (${c.size} in total) (${c.issuers.map((i) => ISSUER_LABEL[i] || i).join(", ")}), ${facts[a.mint]?.checked_at ? "checked onchain at " + esc(facts[a.mint].checked_at.slice(0, 16).replace("T", " ")) + " UTC" : "check time unavailable"}.</p>` : ""; })()}
  <dl class="facts">
    <div><dt>Mint</dt><dd><code>${esc(a.mint)}</code></dd></div>
    <div><dt>Pools</dt><dd>${poolsLabel(a.mint)}${f.deepest_reserve_usd ? ` · deepest $${f.deepest_reserve_usd.toLocaleString()}` : ""}</dd></div>
    <div><dt>Archived display supply</dt><dd>${(facts[a.mint]?.supply_ui ?? a.supply) == null ? "—" : Number(facts[a.mint]?.supply_ui ?? a.supply).toLocaleString()}</dd></div>
    <div><dt>Token program</dt><dd>${facts[a.mint] ? (facts[a.mint].token_2022 ? "Token-2022" : "SPL Token") : "not checked"}</dd></div>
    <div><dt>Decimals</dt><dd>${facts[a.mint]?.decimals ?? "onchain read failed"}</dd></div>
    <div><dt>Scaled UI amount</dt><dd>${!f.checked_at?"Not checked":scaleConfigured(f)?"Configured. See each quote's display multiplier.":"None observed"}</dd></div>
    <div><dt>Paused</dt><dd>${facts[a.mint]?.paused == null ? "not checked" : facts[a.mint].paused ? "yes" : "no"}</dd></div>
    <div><dt>Mint authority</dt><dd><code class="mint">${facts[a.mint]?.mint_authority ? facts[a.mint].mint_authority.slice(0, 6) + "…" + facts[a.mint].mint_authority.slice(-4) : "—"}</code></dd></div>
    <div><dt>Top-10 holders</dt><dd>${holders[a.mint]?.ok ? `${holders[a.mint].top10_pct}% of supply` : "not available"}</dd></div>
  </dl>

  <div class="table-wrap">
    <table>
      <thead><tr><th scope="col">Size</th><th scope="col">Buy output (display units)</th><th scope="col">Back (USDC)</th><th scope="col">Return</th><th scope="col">State</th><th scope="col">Buy route</th><th scope="col">Exit route</th><th scope="col">Quoted at</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>

  <div class="actions">
    ${claimScope?'<a class="pos-alt" href="/claim/?scope='+encodeURIComponent(claimScope)+'&amp;window=B">Check captured '+esc(a.symbol.toUpperCase())+' buys</a>':""}
    <button class="refresh" type="button" data-mint="${a.mint}" data-size="100">Refresh 100 USDC</button>
    <button class="refresh" type="button" data-mint="${a.mint}" data-size="1000">Refresh 1,000 USDC</button>
    <span class="refresh-note" aria-live="polite"></span>
  </div>

  <p class="legend">Display quantities are reconstructed at the recorded quote time from archived mint facts and a later matching finalized configuration${scaleConfig?" (slot "+esc(scaleConfig.observedSlot)+")":""}. The <a href="${esc(SOLANA_SCALE_GUIDE)}">Solana display multiplier</a> changes presentation, not raw units or the recorded USDC return. Historical quote-time supply and same-time, same-unit reference prices were not verified. <a href="../../assets/scale-config-reconstruction.json">Download the reconstruction</a>.</p>
  <p class="legend">Quotes only. Nothing executed. A missing quote is unknown, never zero. Quotes decay: the refresh button above asks again and may return a different number.</p>
  <p class="small">${depth?.rows?.some(r=>r.company.toLowerCase()===a.company.toLowerCase()&&r.issuer===a.issuer)?'<span class="archive-links">Archived quotes: '+[100,1000].map(ticket=>'<a href="/size/?view=archive&amp;company='+encodeURIComponent(a.company)+'&amp;size='+ticket+'&amp;mint='+encodeURIComponent(a.mint)+'#archived-quotes">'+ticket.toLocaleString("en-US")+' USDC</a>').join(" ")+'</span> · ':""}<a href="https://solscan.io/token/${a.mint}" rel="noopener">Mint on Solscan</a> ·
     <a href="https://jup.ag/swap/USDC-${a.mint}" rel="noopener">Quote on Jupiter</a> ·
     <a href="https://github.com/dolepee/access/blob/release/route-evidence/evidence/panel-saturday.json" rel="noopener">Evidence file</a></p>
</main>
<script src="../../assets/app.js?v=${BUILD}"></script>
${foot("../../")}`);
  pageCount++;
}

// ---------- board ----------
mkdirSync(join(OUT, "board"), { recursive: true });
writeFileSync(join(OUT, "board/index.html"), `${head("Full board", "../", "/board/")}
<main id="main">
  <p class="kicker">Full census · ${assets.length.toLocaleString()} mints</p>
  <h1 class="page-title">Every mint we checked</h1>
  <p class="standfirst">Buy-side quotes at both sizes. Only the matched panel has a reverse leg, so only those rows carry a
    return; everything else shows its state and stays out of the ranking. Directory labels are not verified issuer or listing status.</p>
  <div class="controls">
    <input id="f" type="search" aria-label="Filter by company, ticker or mint" placeholder="Filter by company, ticker or mint" />
    <select id="issuer" aria-label="Filter by issuer"><option value="">All issuers</option><option value="xstock">xStocks</option><option value="ondo">Ondo</option><option value="securitize">Securitize</option></select>
    <select id="typef" aria-label="Filter by asset type"><option value="">All types</option><option value="stock">Stocks</option><option value="etf">ETFs</option><option value="commodity">Commodities</option><option value="other">Other</option></select>
    <select id="ctl" aria-label="Filter by transfer controls"><option value="">Any controls</option><option value="freeze">Freeze authority</option><option value="delegate">Permanent delegate</option><option value="scaled">Scaled UI configured</option><option value="unchecked">Not checked</option><option value="none">None observed</option></select>
    <select id="statef" aria-label="Filter by state"><option value="">All states</option><option value="TWO_WAY">Quoted both ways</option><option value="BUY_ONLY">Buy quoted, no exit</option><option value="NO_BUY_QUOTE">No buy quote</option><option value="ZERO_SUPPLY">Zero supply</option><option value="UNKNOWN">Unknown</option></select>
  </div>
  <div class="table-wrap">
    <table id="census">
      <thead><tr><th scope="col">Company</th><th scope="col">Ticker</th><th scope="col">Issuer</th><th scope="col">Controls</th><th scope="col" class="num">Pools</th><th scope="col">100</th><th scope="col">1,000</th></tr></thead>
      <tbody></tbody>
    </table>
  </div>
  <div class="pager"><button id="prev">← Previous</button><span id="count"></span><button id="next">Next →</button></div>
</main>
<script data-rows="../assets/board.json?v=${BUILD}" src="../assets/board.js?v=${BUILD}"></script>
${foot("../")}`);

// ---------- method ----------
mkdirSync(join(OUT, "method"), { recursive: true });
try { writeFileSync(join(OUT, "method/index.html"), readFileSync("docs/method.html", "utf8")
  .replace("<!-- ACCESS_NAV_CSS -->", navigationCSS)
  .replace("<!-- ACCESS_NAV_SLOT -->", primaryNavigation())
  .replace("<!-- ACCESS_RESEARCH_SLOT -->", researchNavigation({current:"/method/"}))); } catch {}

// ---------- evidence ----------
const states = {}, states100 = {}, reasons = {};
for (const a of assets) {
  states[a.at1000.state] = (states[a.at1000.state] || 0) + 1;
  states100[a.at100.state] = (states100[a.at100.state] || 0) + 1;
}
for (const r of panel.rows) {
  if (r.state && r.state !== "TWO_WAY") reasons[r.state] = (reasons[r.state] || 0) + 1;
}
const savedRouterChecks = panel.rows.filter((r) => r.issuer === "ondo" && r.routing_test);
const savedRouterUnavailable = savedRouterChecks.filter((r) => String(r.routing_test.restricted?.state ?? "").startsWith("UNKNOWN_")).length;
const savedRouterDefaultQuotes = savedRouterChecks.filter((r) => r.routing_test.default_retry?.quoted === true).length;
mkdirSync(join(OUT, "evidence"), { recursive: true });
writeFileSync(join(OUT, "evidence/index.html"), `${head("Evidence", "../")}
<main id="main">
  <p class="kicker">Provenance</p>
  <h1 class="page-title">Evidence</h1>
  <p class="standfirst">Start with the recorded evidence. See what can be independently replayed, what checks use saved labels, and where the original inputs are unavailable.</p>
  <dl class="facts">
    <div><dt>Method version</dt><dd>${esc(panel.methodology)}</dd></div>
    <div><dt>Observation</dt><dd>${esc(panel.quoted_at)}</dd></div>
    <div><dt>Mints</dt><dd>${assets.length.toLocaleString()}</dd></div>
    <div><dt>Companies</dt><dd>${byCompany.size.toLocaleString()}</dd></div>
    <div><dt>Panel</dt><dd>${new Set(panel.rows.map((r) => r.company)).size} companies · ${new Set(panel.rows.map((r) => r.mint)).size} mints · ${panel.rows.length} observations</dd></div>
  </dl>
  <h2 class="sub-title">States at 100 and 1,000 USDC</h2>
  <div class="table-wrap">
    <table>
      <thead><tr><th scope="col">State</th><th scope="col" class="num">100 USDC</th><th scope="col" class="num">1,000 USDC</th></tr></thead>
      <tbody>${[...new Set([...Object.keys(states100), ...Object.keys(states)])].map((k) => `<tr>
        <td><span class="chip ${k === "TWO_WAY" ? "ok" : "unknown"}">${esc(stateText(k))}</span></td>
        <td class="num">${(states100[k] || 0).toLocaleString()}</td>
        <td class="num">${(states[k] || 0).toLocaleString()}</td></tr>`).join("")}</tbody>
    </table>
  </div>
  <h2 class="sub-title">How issuer identity was checked</h2>
  <p>Mints were taken from CoinGecko's RWA mappings, then grouped onchain by mint authority. The panel's 24 mints fall into two clusters of twelve, matching the two issuers — evidence that the mapping and the chain agree. Pause status and scale multiplier values were read from each mint's Token-2022 extensions. Buy display units select the multiplier at recorded quote UTC using the <a href="../assets/scale-config-reconstruction.json">audited reconstruction for these two panels</a>. Supply at quote time was not recorded. Threshold counts conservatively omit rows over a later raw supply observation. The original quotes and USDC returns are unchanged. We do not show a premium against later prices whose unit basis is not established.</p>
  <ul class="states">${Object.entries(authorityClusters).map(([auth, mints]) => `<li><code class="mint">${esc(auth.slice(0, 8))}…${esc(auth.slice(-4))}</code> — ${mints.length} mints</li>`).join("")}</ul>

  <h2 class="sub-title">What the router exclusion actually said</h2>
  <p>In the saved Saturday panel, ${savedRouterUnavailable} of ${savedRouterChecks.length} restricted Ondo quote requests returned an unknown state after <code>excludeRouters=jupiterz</code>. On the separate default retry, ${savedRouterDefaultQuotes} returned a quote. These outcomes do not prove a router was the only option or explain why a quote was unavailable.</p>
  <details>
    <summary>Inspect all ${savedRouterChecks.length} saved router checks</summary>
    <p class="note">Each row shows its saved states. Error text is shortened for display. See the complete saved rows in the <a href="https://github.com/dolepee/access/blob/release/route-evidence/evidence/panel-saturday.json">Saturday panel</a>.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Company</th><th scope="col">Size</th><th scope="col">Restricted result</th><th scope="col">Default retry</th></tr></thead>
        <tbody>${savedRouterChecks.map((r) => `<tr>
          <td>${esc(r.company)}</td><td>${r.size_usdc.toLocaleString()}</td>
          <td class="small">${esc(r.routing_test.restricted?.state || "quoted")}<br><code class="mint">${esc((r.routing_test.restricted?.body || "").slice(0, 90))}</code></td>
          <td class="small">${r.routing_test.default_retry?.quoted ? "quoted" : esc(r.routing_test.default_retry?.state || "unknown")}</td></tr>`).join("")}</tbody>
      </table>
    </div>
  </details>

  <h2 class="sub-title">Share one finding</h2>
  <p>Three cards sourced from the archived panel. Use the saved files to verify what was quoted. <code>node pipeline/check.mjs &lt;company&gt; 1000</code> requests a new quote; it does not reproduce the original response.</p>
  <div class="cards">
    ${[["abbott", "Abbott on xStocks returns 12.54 USDC from a 1,000 USDC round trip; Ondo returns 982.69."],
       ["accenture", "Accenture on xStocks returns 74.97 USDC; Ondo returns 957.64."],
       ["oracle", oracleShare.alt]].map(([slug, alt]) => `<a class="card" href="../assets/cards/${slug}.png"><img src="../assets/cards/${slug}.png" alt="${esc(alt)}" loading="lazy" width="1200" height="630"><span>${esc(slug[0].toUpperCase() + slug.slice(1))} · open full size</span></a>`).join("")}
  </div>

  <h2 class="sub-title">Why a panel quote is missing</h2>
  <ul class="states">${Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<li>${esc(stateText(k))} — ${v}</li>`).join("") || "<li>None in this run.</li>"}</ul>
  <h2 class="sub-title">Files</h2>
  <ul class="files">
    <li><a href="https://github.com/dolepee/access/blob/release/route-evidence/evidence/panel-saturday.json">evidence/panel-saturday.json</a> — every panel row, both legs, timestamps, provider errors</li>
    <li><a href="https://github.com/dolepee/access/blob/release/route-evidence/evidence/census-saturday.json">evidence/census-saturday.json</a> — per-mint buy quotes, pools, supply</li>
    <li><a href="https://github.com/dolepee/access/blob/release/route-evidence/evidence/methodology.json">evidence/methodology.json</a> — thresholds and rules</li>
    <li><a href="https://github.com/dolepee/access/blob/release/route-evidence/pipeline/panel.mjs">pipeline/panel.mjs</a> — optional new quote capture, separately configured</li>
    <li><a href="../duplicates/">Company names, multiple mints</a> — ${multi.length} company name groups mapped to more than one mint${dupGaps ? `, ${dupGaps.companies_priced} priced on two or more contracts` : ""}</li>
    ${dupGaps ? `<li><a href="https://github.com/dolepee/access/blob/release/route-evidence/evidence/duplicate-gaps.json">evidence/duplicate-gaps.json</a> — spot prices per contract within the same name group, with CoinGecko ids</li>` : ""}
  </ul>
  <h2 class="sub-title">What you can verify</h2>
  <ul class="files">
    <li><strong>Replay the rule.</strong> Sunday’s 125 saved TSLAx transfer projections are sufficient to rerun the recorded classifier offline. The projections are not full node responses.</li>
    <li><strong>Recompute the saved result.</strong> Monday’s 2,557 buy rows can be counted and summed from their saved labels. The public evidence does not contain the full instruction projections needed to independently classify every row or the raw poll logs needed to verify coverage.</li>
    <li><strong>Check the selected Apple receipts.</strong> The early Apple check reconciled 38 saved swap rows within the selected pool and hour. The later check reconciled 101 swap rows, including 47 buys; none had a confirmed onward swap and one remained unresolved. The later public packet contains derived receipts, digest and arithmetic checks, not the raw scan needed to repeat the full review.</li>
  </ul>
  <p class="note">The confirmed share divides matched USDC by all observed buy input. The upper bound adds unresolved buy input to the numerator. These bounds do not account for missing records or establish intent, holding or market demand.</p>
  <p><a href="/#apple-hours">Compare the saved Apple hours</a> · <a href="../method/">Method and limits</a></p>

  <h2 class="sub-title">Rebuild</h2>
  <p>Verify the published files first, then serve the saved site. Git, Node.js 22+, a shell with <code>grep</code> and Python 3.9+ are enough. There is no install or provider key.</p>
  <pre class="code">git clone --branch release/route-evidence https://github.com/dolepee/access
cd access
node scripts/verify-offline.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory web</pre>
  <p class="note">Open <code>http://127.0.0.1:8080/</code>. The static preview does not run live quote functions. Only to regenerate the site, use a disposable checkout: <code>node scripts/build-pages.mjs</code> replaces its <code>web/</code> directory. Then run the verifier again. Fresh capture is separate and requires a new <code>RUN_LABEL</code>.</p>
</main>
${foot("../")}`);


// ---------- study ----------
mkdirSync(join(OUT, "study"), { recursive: true });
const studyRows = dist.map((r) => `<tr>
  <td><a href="../c/${slug(r.name)}/">${esc(r.name)}</a></td>
  <td>${r.x == null ? '<span class="small">no quote</span>' : `${usd(r.x ? (1000 * r.x / 100) : null)} <span class="small">(${pct(r.x)})</span>`}</td>
  <td>${r.o == null ? '<span class="small">no quote</span>' : `${usd(r.o ? (1000 * r.o / 100) : null)} <span class="small">(${pct(r.o)})</span>`}</td>
  <td class="small">${(() => {
    if (!requote) return "—";
    const q = requote.rows.find((x) => x.company === r.name && x.issuer === "xstock");
    if (!q) return "—";
    if (q.now == null) return q.state.toLowerCase().replace(/_/g, " ");
    const d = q.delta;
    return `${usd(q.now)} (${d > 0 ? "+" : ""}${d}pp)`;
  })()}</td>
</tr>`).join("");

writeFileSync(join(OUT, "study/index.html"), `${head("Saturday: what came back", "../")}
<main id="main">
  <p class="kicker">Study · Saturday 12 December 2026, 11:40 UTC · quotes only</p>
  <h1 class="page-title">Where the two issuers part company.</h1>
  <p class="standfirst">A fixed panel of companies listed by both xStocks and Ondo on Solana. We quoted a 1,000 USDC buy at
    each representation, passed the exact output into the exit quote, and recorded what came back. Nothing executed.</p>

  <div class="table-wrap">
    <table>
      <thead><tr><th scope="col">Company</th><th scope="col">xStocks — USDC back</th><th scope="col">Ondo — USDC back</th><th scope="col">xStocks re-quote, 3h later</th></tr></thead>
      <tbody>${studyRows}</tbody>
    </table>
  </div>

  ${capBlockHtml("../")}
  <p class="note"><a href="../assets/capacity-states.json" download>Download capacity observations and quote states</a> · corrected derived export; the original evidence files are unchanged.</p>

  <p class="note"><a href="/research/">Open the Oracle Quote Audit</a> to compare exact evidence and test what you can report.</p>
  <h2 class="sub-title">What the numbers show</h2>
  <ul class="files">
    <li><strong>Quote differences increased with ticket size in the measured panel.</strong> At 10 USDC none of the nine issuer pairs with two recorded quotes differs by more than five points. At 1,000 they diverge sharply. This is a quote observation, not an explanation of the difference.</li>
    <li><strong>At 10,000 USDC, the recorded round-trip quotes returned at least 95% for eleven of twelve Ondo mints and seven xStocks mints.</strong> The table shows the highest tested size meeting the threshold on Saturday, not actual fills or capacity.</li>
    <li>At 1,000 the raw figures: Abbott <strong>12.54</strong> against 982.69; Accenture <strong>74.97</strong> against 957.64; Oracle 891.82 against 995.49.</li>
    <li>At 14:32 UTC on Saturday, 22 of 23 comparable 1,000 USDC round-trip quotes were within one percentage point of the earlier observation.</li>
    <li>At 14:47 UTC on Monday, the 1,000 USDC round-trip quotes for Oracle and Abbott xStocks returned <strong>99.57%</strong> and <strong>99.40%</strong> respectively. The <a href="/compare/">full matched comparison</a> uses a separate panel from 16:55 UTC.</li>
    <li>In three further tests, the reverse quote for a 1,000 USDC Airbnb xStock purchase ranged from 0.000013 to 993.76 USDC. Quotes can change sharply even for the same mint and size. Nothing was executed.</li>
    <li>A third issuer was not priced in this comparison: eleven Securitize tokenised stocks cover Alphabet, Amazon, Apple, Circle, Meta, Microsoft, NVIDIA, Netflix, Palantir, SpaceX and Tesla. None has an indexed pool, and a live re-check of Alphabet returned no Jupiter route at 100 USDC on either V1 or V2.</li>
    <li>No indexed pool does not imply no quote. In the captured census, ${census.filter(c => !(c.pools > 0) && c.v2_1000?.ok).length} of ${census.filter(c => !(c.pools > 0)).length} mints without an indexed pool still returned a 1,000 USDC buy quote. ${census.filter(c => c.pools > 0).length} had an indexed pool in this capture. The Abbott and Accenture Ondo panel rows returned quotes for both legs. A quote is not an executed trade or proof of complete coverage.</li>
    <li>In the saved holder snapshot, the median of the top-10 holder shares is <strong>${holderMedian===null?"unknown":holderMedian.toFixed(1)+"%"}</strong> across ${observedHolderRanks.length} mints with data. Holder concentration does not identify quote providers, available inventory, or future capacity.</li>
    <li>Every Ondo buy was also requested with <code>excludeRouters=jupiterz</code>. All 24 returned no quote: 18 said "No market maker quoted this Ondo swap", 6 said trading is not available outside market hours. The saved default-router retries returned buy quotes for ${panel.rows.filter(r=>r.issuer==="ondo"&&r.routing_test?.default_retry?.quoted===true).length} of ${panel.rows.filter(r=>r.issuer==="ondo").length} requests, not every case. The provider's exact words are on the <a href="../evidence/">evidence page</a>.</li>
  </ul>

  <h2 class="sub-title">What it does not show</h2>
  <ul class="files">
    <li>It is a Saturday. Ondo instruments run a 24/5 schedule, so some absences are market hours. The same panel ran again on Monday during US hours and is published beside this one.</li>
    <li>Two sequential quotes cannot measure how a real first leg would move the market, nor network fees or eligibility.</li>
    <li>An unusually low return may reflect the route or liquidity, but these quotes do not establish the cause. Routes and observed pool depth can be inspected on the mint pages.</li>
  </ul>

  <h2 class="sub-title">Share one finding</h2>
  <div class="cards">
    ${[["abbott", "Abbott on xStocks returns 12.54 USDC from a 1,000 USDC round trip; Ondo returns 982.69."],
       ["accenture", "Accenture on xStocks returns 74.97 USDC; Ondo returns 957.64."],
       ["oracle", oracleShare.alt]].map(([slug, alt]) => `<a class="card" href="../assets/cards/${slug}.png"><img src="../assets/cards/${slug}.png" alt="${esc(alt)}" loading="lazy" width="1200" height="630"><span>${esc(slug[0].toUpperCase() + slug.slice(1))} · open full size</span></a>`).join("")}
  </div>

  <p class="legend">Permalink: <code>/study/</code> · evidence: <a href="../evidence/">provenance</a> ·
    rebuild from recorded files: <code>node scripts/build-pages.mjs</code> (no key)</p>
</main>
${foot("../")}`);


// ---------- comparison ----------
comparison = (() => {
  try { return JSON.parse(readFileSync("evidence/comparison.json", "utf8")); } catch { return null; }
})();
mkdirSync(join(OUT, "compare"), { recursive: true });
const cmpBody = comparison
  ? `<div class="table-wrap comparison-wrap"><table role="table" aria-label="Recorded Saturday and Monday quotes">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Company</th><th role="columnheader" scope="col">Ticker</th><th role="columnheader" scope="col">Size (USDC)</th><th role="columnheader" scope="col" class="num">${esc(comparison.from.label)}</th><th role="columnheader" scope="col" class="num">${esc(comparison.to.label)}</th><th role="columnheader" scope="col">Status</th></tr></thead>
      <tbody role="rowgroup">${comparison.rows.map((r) => `<tr role="row">
        <td role="cell" data-field="Company">${esc(r.company)}</td><td role="cell" data-field="Ticker">${esc(r.symbol)}</td><td role="cell" data-field="Size (USDC)">${r.size_usdc.toLocaleString()}</td>
        <td role="cell" data-field="Saturday" class="num">${r.before == null ? "—" : r.before.toFixed(2) + "%"}</td>
        <td role="cell" data-field="Monday" class="num">${r.after == null ? "—" : r.after.toFixed(2) + "%"}</td>
        <td role="cell" data-field="Status" class="small">${esc(r.status.replaceAll("_"," ").toLowerCase())}</td></tr>`).join("")}</tbody>
    </table></div>
    <h2 class="sub-title">Counts</h2>
    <ul class="states">${Object.entries(comparison.counts).map(([k, v]) => `<li>${esc(k)} — ${v}</li>`).join("")}</ul>`
  : `<p class="standfirst">The weekday comparison fills at <strong>14:45 UTC on Monday 14 December</strong>, after the US market opens.
      Until then this page says nothing rather than guessing.</p>
     <p class="legend">Rebuild an existing comparison without a key: <code>node scripts/build-pages.mjs</code>. Only an explicitly requested fresh quote capture uses the quote APIs.</p>`;

writeFileSync(join(OUT, "compare/index.html"), `${head("Saturday vs Monday", "../", "/compare/")}
<main id="main">
  <p class="kicker">Comparison${comparison ? ` · ${esc(comparison.from.label)} → ${esc(comparison.to.label)}` : " · pending"}</p>
  <h1 class="page-title">${comparison ? "What changed between Saturday and Monday" : "Same panel, market open"}</h1>
  <p class="standfirst">${comparison
    ? `The same quote requests ran again at ${esc(new Date(comparison.to.at).toISOString().slice(0,16).replace("T"," "))} UTC, the same twelve companies and the same two sizes as Saturday. A change is only claimed where both runs returned a number; anything else is listed as unresolved with its reason.`
    : "On Saturday, one Ondo representation returned nothing at either size because these instruments trade 24/5. Monday re-runs the identical panel during US hours and this page shows what moved, what did not, and what stayed unknown."}</p>
  <p class="note">These are archived unsigned quotes, not executed swaps. For the transaction evidence, <a href="/#apple-hours">inspect the Apple study</a>.</p>
  <nav class="workflow-links" aria-label="Related tools and evidence">
    <a href="/size/?view=archive#archived-quotes">Compare recorded quotes by size</a>
    <a href="/duplicates/">Verify company names and mints</a>
    <a href="/research/">Audit the Oracle quote against trades</a>
  </nav>
  ${cmpBody}
</main>
${foot("../")}`);

// ---------- identity: one company, several contracts ----------
mkdirSync(join(OUT, "duplicates"), { recursive: true });
writeFileSync(join(OUT, "duplicates/index.html"), `${head("Company names, multiple mints", "../")}
<main id="main">
  <p class="kicker">Identity check</p>
  <h1 class="page-title">Company names, multiple mints</h1>
  <p class="standfirst">The census maps ${multi.length} company name groups to multiple Solana mints. A matching name is not proof of equivalent rights, an active market or a comparable exit.</p>
  <nav class="workflow-links" aria-label="Continue from contract identity">
    <a href="/board/">Look up a company, ticker or mint</a>
    <a href="/compare/">Compare the issuer quote panel</a>
  </nav>
  ${dupGaps ? (() => {
    const rows = dupGaps.rows || [];
    const over1 = rows.filter((r) => r.gap_pct > 1).length;
    return `<section class="board"><div class="board-head"><h2>Company groups with more than one observed price</h2>
    <p>Spot prices reported by CoinGecko for contracts in a company name group, read at the same moment
    (${esc(String(dupGaps.fetched_at).slice(0, 16).replace("T", " "))} UTC). ${rows.length} of ${multi.length} company name groups had a price
    on two or more contracts; ${over1} of those differed by more than 1%. A gap is a difference in quoted price, not a tradable spread:
    each contract has its own book, its own exit, and often one side has almost no volume.</p></div>
    <div class="table-wrap"><table><thead><tr><th scope="col">Company</th><th scope="col">Contracts and price</th><th scope="col" class="num">Gap</th></tr></thead>
    <tbody>${rows.slice(0, 25).map((r) => `<tr>
      <td><a href="../c/${slug(r.company)}/">${esc(r.company)}</a></td>
      <td class="small">${r.contracts.map((c) => `${esc(ISSUER_LABEL[c.issuer] || c.issuer)} <code>${esc(c.symbol)}</code> ${c.price >= 0.01 ? "$" + usd(c.price) : "$" + c.price.toPrecision(4)}${c.vol24 ? "" : " (no 24h volume)"}`).join(" · ")}</td>
      <td class="num">${r.gap_pct.toFixed(2)}%</td></tr>`).join("")}</tbody></table></div>
    <p class="legend">All ${rows.length} priced groups, with CoinGecko ids and mints, are in <a href="https://github.com/dolepee/access/blob/release/route-evidence/evidence/duplicate-gaps.json">the saved price data</a>. The table shows the first 25 priced groups.</p></section>`;
  })() : ""}
  <div class="table-wrap">
    <table>
      <thead><tr><th scope="col">Company</th><th scope="col">Issuer</th><th scope="col">Ticker</th><th scope="col">Mint</th><th scope="col">Type</th></tr></thead>
      <tbody>${multi.slice(0, 120).map((v) => v.items.map((a) => `<tr>
        <td><a href="../c/${slug(v.name)}/">${esc(v.name)}</a></td>
        <td>${esc(ISSUER_LABEL[a.issuer] || a.issuer)}</td>
        <td>${esc(a.symbol)}</td>
        <td class="small">${panelMints.has(a.mint) ? `<a href="../a/${a.mint}/">${esc(a.mint.slice(0, 12))}…</a>` : `<code class="mint">${esc(a.mint.slice(0, 12))}…</code>`}</td>
        <td class="small">${esc(a.type)}</td></tr>`).join("")).join("")}
      </tbody>
    </table>
  </div>
  <p class="legend">The mint table shows the first 120 company name groups. Use <a href="/board/">Find a token</a> for the full census.</p>
  <p class="legend">Matching tickers are not evidence of matching instruments. Two contracts can carry the same exposure with different
    eligibility, redemption routes and exit liquidity — which is the whole point of the study.</p>
</main>
${foot("../")}`);


// ---------- size a position ----------
const sizeMap = {};
const addRow = (company, issuer, size, back, pct, state) => {
  const k = company;
  sizeMap[k] ||= { company, issuers: {} };
  sizeMap[k].issuers[issuer] ||= {};
  sizeMap[k].issuers[issuer][String(size)] = { back, pct, state };
};
for (const r of (JSON.parse(readFileSync("evidence/depth-depth.json", "utf8")).rows || [])) {
  addRow(r.company, r.issuer, r.size_usdc, r.back_usdc, r.return_pct, r.state);
}
for (const f of ["evidence/capacity-large.json", "evidence/capacity-large-2.json"]) {
  for (const r of (JSON.parse(readFileSync(f, "utf8")).rows || [])) addRow(r.c, r.i, r.size, r.back, r.pct, r.state);
}
mkdirSync(join(OUT, "size"), { recursive: true });
writeFileSync(join(OUT, "size/index.html"), `${head("Size a position", "../")}
<main id="main">

  <section id="archived-quotes" aria-labelledby="archive-title">
  <p class="kicker quote-kicker">Recorded buy and sell quotes · 12 Dec 2026</p>
  <h1 class="page-title" id="archive-title">Compare archived round trips</h1>
  <p class="standfirst">Start with the stated USDC ticket. We saved a quote to buy, then a quote to sell its exact output on the same mint. No live provider is needed to compare these records.</p>
  <p id="sz-origin" role="status"></p>
  <form class="size-form" id="size-form">
    <label>Company
      <select id="sz-co"><option value="">Choose a company</option>${Object.keys(sizeMap).sort().map((c) => `<option>${esc(c)}</option>`).join("")}</select>
    </label>
    <label>Starting ticket · USDC
      <select id="sz-size"><option value="">Choose a ticket</option><option>100</option><option selected>1000</option><option>10000</option><option>30000</option><option>100000</option></select>
    </label>
  </form>
  <div class="table-wrap"><table id="sz-out"><thead><tr><th scope="col">Representation</th><th scope="col" class="num">USDC returned</th><th scope="col" class="num">% of starting ticket</th><th scope="col">State</th></tr></thead><tbody></tbody></table></div>
  <p class="legend" id="sz-verdict" role="status"></p>
  <p class="note">Recorded quotes, not live prices and not fills. Sizes are the rungs we tested; if a rung is missing for a
    representation, it says so rather than guessing.</p>
  <p class="note">Issuer catalogue rules were not consulted, so these quotes cannot determine eligibility. Nothing on this page is
    financial advice and nothing is executed.</p>
  <a href="#sell-balance">Open the separate sell-balance tool</a>
  </section>
  ${readFileSync("web-src/position.html","utf8")}
  <script type="application/json" id="pos-data">${JSON.stringify({tokens:JSON.parse(readFileSync("functions/lib/position-tokens.json")),records:JSON.parse(readFileSync("evidence/positions-20261213.json"))}).replaceAll("<","&lt;")}</script>
  <script src="${POSITION_JS}" defer></script>
</main>
<script>const SZ = ${JSON.stringify(sizeMap)};${readFileSync("web-src/assets/size.js", "utf8")}</script>
${foot("../")}`);

// ---------- runs ----------
mkdirSync(join(OUT, "runs"), { recursive: true });
const runs = [
  { file: "evidence/panel-saturday.json", label: "Panel — Saturday", at: panel.quoted_at, note: "12 companies, 24 mints, 48 observations" },
  { file: "evidence/depth-depth.json", label: "Depth — 10 to 10,000 USDC", at: depth?.quoted_at, note: "96 round trips" },
  { file: "evidence/capacity-large.json", label: "Large tickets — 30,000 and 100,000 USDC", at: null, note: "six majors" },
  { file: "evidence/capacity-large-2.json", label: "Large tickets — second six", at: null, note: "including the collapsing books" },
  { file: "evidence/requote.json", label: "Re-quote — stability", at: requote?.at, note: "same rows, hours later" },
].filter((r) => r.at || r.note);
writeFileSync(join(OUT, "runs/index.html"), `${head("Runs", "../")}
<main id="main">
  <p class="kicker">Series · starts 12 December 2026</p>
  <h1 class="page-title">Every run we kept</h1>
  <p class="standfirst">This is the first day of a series, not a one-off study. Each run is committed as evidence and every published
    figure comes from one of them. The Monday panel is available in the weekday comparison.</p>
  <div class="table-wrap">
    <table>
      <thead><tr><th scope="col">Run</th><th scope="col">When</th><th scope="col">What</th><th scope="col">File</th></tr></thead>
      <tbody>${runs.map((r) => `<tr><td>${esc(r.label)}</td><td class="small">${esc((r.at || "").slice(0, 16).replace("T", " ")) || "—"}</td>
        <td class="small">${esc(r.note)}</td><td class="small"><a href="https://github.com/dolepee/access/blob/release/route-evidence/${esc(r.file)}">${esc(r.file.split("/")[1])}</a></td></tr>`).join("")}</tbody>
    </table>
  </div>
</main>
${foot("../")}`);

// ---------- 404 ----------
writeFileSync(join(OUT, "404.html"), `${head("Not found","/")}
<main id="main">
  <p class="kicker">404</p>
  <h1 class="page-title">That page isn't here</h1>
  <p class="standfirst">Try the board, or search a company from the home page. The directory links to available mint pages.</p>
  <p><a class="button" href="/">Back to Access</a></p>
</main>
${foot("/")}`);

// ---------- deploy surface ----------
writeFileSync(join(OUT, "assets/favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#1a1917"/>
  <path d="M18 46 L32 18 L46 46" fill="none" stroke="#fbf9f5" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="32" cy="38" r="3.4" fill="#8a3a12"/>
</svg>`);

writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: https://access.dolepee.com/sitemap.xml\n`);

const urls = ["/", "/flow/", "/flow/check/", "/size/", "/study/", "/compare/", "/board/", "/method/", "/evidence/", "/duplicates/",
  ...[...byCompany.values()].map((v) => `/c/${slug(v.name)}/`),
  ...assets.filter((a) => panelMints.has(a.mint)).map((a) => `/a/${a.mint}/`)];
writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>https://access.dolepee.com${u}</loc><lastmod>2026-12-13</lastmod></url>`).join("\n")}
  <url><loc>https://access.dolepee.com/writing/apple-token-buy/</loc><lastmod>2026-12-20</lastmod></url>
</urlset>`);

writeFileSync(join(OUT, "_headers"), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(), microphone=(), camera=()
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.geckoterminal.com https://solana-rpc.publicnode.com https://api.mainnet-beta.solana.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
# HTML must never be served stale; the checker and the story change between captures.
/*.html
  Cache-Control: public, max-age=0, must-revalidate
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/a/*
  Cache-Control: public, max-age=600
`);

// ---------- write payloads ----------
writeFileSync(join(OUT, "assets", "scale-config-reconstruction.json"), scaleProof.bytes);
writeFileSync(join(OUT, "assets", "board.json"), JSON.stringify(boardRows));
writeFileSync(join(OUT, "assets", "stats.json"), JSON.stringify({
  mints: assets.length,
  companies: byCompany.size,
  multiCompanies: multi.length,
  panel: { companies: new Set(panel.rows.map((r) => r.company)).size, observations: panel.rows.length },
  generated_at: new Date(buildTime).toISOString(),
}, null, 1));
writeFileSync(join(OUT, "assets", "search.json"), JSON.stringify(searchIndex));
writeFileSync(join(OUT, "assets", "panel.json"), JSON.stringify(firstScreen));

console.log(`pages: ${pageCount} (1 index + ${byCompany.size} companies + ${panelMints.size} panel mint pages + board/method/evidence)`);

{ const flowDir=join(OUT,'flow');
mkdirSync(flowDir,{recursive:true});
for(const f of ['routes.json','results.json','sample.json','window.json','replay.py']){
 writeFileSync(join(flowDir,f),readFileSync('evidence/flow/'+f));
}
const rows=JSON.parse(readFileSync('evidence/flow/results.json'));
const {buys}=JSON.parse(readFileSync('evidence/flow/window.json'));
const embedded=JSON.stringify({rows,buys}).replaceAll('<',String.fromCharCode(92)+'u003c');
writeFileSync(join(flowDir,'index.html'),head('Follow the stock','../').replace('</head>','<link rel="stylesheet" href="../assets/flow.css"/></head>')+
 readFileSync('web-src/flow.html','utf8')+'<script type="application/json" id="flowdata">'+embedded+'</script><script src="'+FLOW_JS+'"></script>'+foot('../'));
}

// The check page is part of the site, so building the site must produce it.
// Running it from here removes the ordering trap that silently deletes /flow/check/.
try {
  const { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, ["scripts/build-capacity-states.mjs"], { stdio: "inherit" });
  execFileSync(process.execPath, ["scripts/build-flow-check.mjs"], { stdio: "ignore" });
  execFileSync(process.execPath, ["scripts/build-claim-check.mjs"], { stdio: "inherit" });
  buildOracleResearch({out:OUT,head,foot,build:BUILD});
  const priorHome = readFileSync("web/index.html", "utf8");
  if (readFileSync("web/claim/index.html", "utf8").includes('"apple"')) {
    const explore=priorHome
      .replace(/(href|src)="([^"#]+)"/g,(m,attr,value)=>/^(?:[a-z]+:|\/)/i.test(value)?m:attr+'="/'+value.replace(/^(?:\.\.?\/)+/,"")+'"')
      .replace('<link rel="canonical" href="https://access.dolepee.com/">', '<link rel="canonical" href="https://access.dolepee.com/explore/">')
      .replace("</head>",'<meta name="robots" content="noindex"></head>');
    mkdirSync("web/explore", { recursive: true });
    writeFileSync("web/explore/index.html", explore);
    writeFileSync("web/assets/claim-home.css", readFileSync("web-src/home-concept/home.css"));
    execFileSync(process.execPath, ["web-src/home-concept/render.cjs", "web/claim/index.html", "web/index.html"], { stdio: "inherit" });
    execFileSync(process.execPath, ["scripts/apply-desktop-controls.cjs", "web"], { stdio: "inherit" });
  }
} catch (e) {
  throw e;
}
