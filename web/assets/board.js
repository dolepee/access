// Full-board renderer: filter, sort and paginate in the browser.
// Data is a compact array from window.__BOARD__ (see scripts/build-pages.mjs).

const PAGE = 50;
let ROWS = [];
let page = 0;
let view = [];

const $ = (s) => document.querySelector(s);
const usd = (n) => n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const label = (s) => ({
  TWO_WAY: "quoted", QUOTED: "quoted",
  UNKNOWN_MARKET_HOURS: "unknown — market hours",
  UNKNOWN_NO_MAKER: "unknown — no maker",
  UNKNOWN_NO_QUOTE_RETURNED: "unknown — no quote",
  UNKNOWN_RATE_LIMIT: "unknown — rate limit",
  NO_ROUTE: "no route", ZERO_SUPPLY: "zero supply",
  NOT_IN_PANEL: "not measured",
  BUY_ONLY: "buy quoted, exit not measured",
  NO_BUY_QUOTE: "no buy quote",
}[s] || "unknown");

function cell(r) {
  const one = r.b1 != null ? `${usd(r.b1)} <span class="small">(${r.r1.toFixed(2)}%)</span>` : `<span class="small">${label(r.s1)}</span>`;
  const detail = r.b2 != null ? `${usd(r.b2)} <span class="small">(${r.r2.toFixed(2)}%)</span>` : `<span class="small">${label(r.s2)}</span>`;
  return `<tr>
    <td><a href="../c/${r.c.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}/">${r.c}</a></td>
    <td>${r.pg ? `<a href="../a/${r.m}/">${r.s}</a>` : `<a href="https://explorer.solana.com/address/${r.m}" aria-label="${r.s} on Solana Explorer">${r.s} ↗</a>`}</td>
    <td>${r.identityQuarantined ? "Other · not a verified stock/issuer entry" : (({xstock:"xStocks",ondo:"Ondo",securitize:"Securitize",dinari:"Dinari",backed:"Backed",other:"Other"}[r.i] || r.i))}</td>
    <td class="small">${String(r.k === "unchecked" || !r.k ? "Not checked" : r.k).replace(/,/g, " · ")}</td>
    <td class="num">${r.p ?? "—"}</td>
    <td>${one}</td>
    <td>${detail}</td>
  </tr>`;
}

function apply() {
  const qp = new URLSearchParams(location.search);
  
  const q = ($("#f")?.value || "").trim().toLowerCase();
  const iss = $("#issuer")?.value || "";
  const st = $("#statef")?.value || "";
  const ty = $("#typef")?.value || "";
  const ct = $("#ctl")?.value || "";
  view = ROWS.filter((r) => {
    if (iss && r.i !== iss) return false;
    if (ty && r.t !== ty) return false;
    if (ct) {
      const controls = String(r.k || "unchecked").split(",");
      if (ct === "none" ? controls[0] !== "none" : !controls.includes(ct)) return false;
    }
    if (st === "UNKNOWN" && !String(r.s2).startsWith("UNKNOWN")) return false;
    if (st && st !== "UNKNOWN" && r.s2 !== st) return false;
    if (!q) return true;
    return r.c.toLowerCase().includes(q) || r.s.toLowerCase().includes(q) || r.m.toLowerCase().includes(q);
  });
  view.sort((a, b) => (b.r2 ?? -1) - (a.r2 ?? -1));
  page = 0;
  draw();
}

function draw() {
  const start = page * PAGE;
  const slice = view.slice(start, start + PAGE);
  $("#census tbody").innerHTML = slice.map(cell).join("") ||
    `<tr><td colspan="7">Nothing matches that filter.</td></tr>`;
  $("#count").textContent = view.length === 0 ? "0 results" : `${start + 1}–${Math.min(start + PAGE, view.length)} of ${view.length.toLocaleString()}`;
  $("#prev").disabled = page === 0;
  $("#next").disabled = start + PAGE >= view.length;
}

$("#f")?.addEventListener("input", apply);
$("#issuer")?.addEventListener("change", apply);
$("#statef")?.addEventListener("change", apply);
$("#typef")?.addEventListener("change", apply);
$("#ctl")?.addEventListener("change", apply);
$("#prev")?.addEventListener("click", () => { page = Math.max(0, page - 1); draw(); });
$("#next")?.addEventListener("click", () => { page++; draw(); });

if ($("#f")) $("#f").value = new URLSearchParams(location.search).get("q") || "";
fetch(document.currentScript.dataset.rows).then((r) => r.json()).then((rows) => { ROWS = rows; apply(); })
  .catch(() => { document.querySelector("#census tbody").innerHTML = '<tr><td colspan="7">Board data failed to load.</td></tr>'; });
