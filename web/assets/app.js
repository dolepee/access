// Access — client. Reads a static dataset produced by the pipeline.
// Live refresh is handled by the Pages Function at /api/asset when deployed.

const state = { size: 1000, threshold: 99, query: "" };
let DATA = null;

const $ = (s, r = document) => r.querySelector(s);
const fmtUsd = (n) => n == null ? "—" : n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = (n) => n == null ? "—" : `${n.toFixed(2)}%`;

function stateLabel(s) {
  if (!s) return "unknown";
  if (s === "TWO_WAY" || s === "QUOTED") return "quoted";
  if (s === "UNKNOWN_MARKET_HOURS") return "unknown · market hours";
  if (s === "UNKNOWN_NO_QUOTE_RETURNED") return "unknown · no quote returned";
  if (s === "UNKNOWN_NO_MAKER") return "unknown · no market maker";
  if (s === "UNKNOWN_RATE_LIMIT") return "unknown · rate limited";
  if (s === "ZERO_SUPPLY") return "zero supply";
  if (s === "NO_ROUTE") return "no route";
  if (s === "NOT_IN_PANEL") return "not measured in this panel";
  return "unknown";
}

function poolLabel(row, v) {
  const rfq = v && v.route && /jupiterz|rfq|dflow/i.test(v.route);
  if (rfq && !row.pools) return " · RFQ route, no pool";
  if (row.pools == null) return "";
  return ` · ${row.pools} pool${row.pools === 1 ? "" : "s"}`;
}

function routingLine(v) {
  const t = v && v.routing_test;
  if (!t) return "";
  const r = t.restricted || {};
  const d = t.default_retry || {};
  const rl = r.quoted ? "quoted" : stateLabel(r.state);
  const dl = d.quoted ? "quoted" : stateLabel(d.state);
  return `<p class="meta routing">Router test · JupiterZ excluded: <strong>${rl}</strong> · default retry: <strong>${dl}</strong></p>`;
}

function pick(row) {
  return state.size === 1000 ? row.at1000 : row.at100;
}

function matches(asset, q) {
  const t = q.trim().toLowerCase();
  if (!t) return false;
  return asset.company.toLowerCase().includes(t) || asset.symbol.toLowerCase().includes(t) || asset.name.toLowerCase().includes(t);
}

function renderResult() {
  const box = $("#result");
  if (!state.query.trim()) { box.hidden = true; return; }

  const hits = DATA.assets.filter((a) => matches(a, state.query));
  const companies = [...new Set(hits.map((h) => h.company))].slice(0, 3);

  if (!companies.length) {
    box.hidden = false;
    box.innerHTML = `<h2>No representation found</h2><p class="sub">Nothing in the census matches “${state.query}”. That is a coverage gap, not a statement about the market.</p>`;
    return;
  }

  box.hidden = false;
  box.innerHTML = companies.map((company) => {
    const rows = hits.filter((h) => h.company === company);
    const cards = rows.map((r) => {
      const v = pick(r);
      const quoted = v && v.state === "TWO_WAY" && v.return_pct != null;
      const meets = quoted && v.return_pct != null && v.return_pct >= state.threshold;
      return `
        <article class="card ${quoted ? "" : "unknown"}">
          <p class="issuer">${r.issuer === "xstock" ? "xStocks" : r.issuer === "ondo" ? "Ondo" : r.issuer}</p>
          <h3>${r.symbol}</h3>
          <p class="big">${quoted ? fmtUsd(v.back_usdc) : "Unknown"}<small>${quoted ? ` USDC back on ${state.size.toLocaleString()}` : ""}</small></p>
          <p class="meta">${quoted ? `${fmtPct(v.return_pct)} of the starting amount · ${meets ? "above" : "below"} the ${state.threshold}% filter` : stateLabel(v && v.state)}</p>
          <p class="meta"><span class="chip ${quoted ? "ok" : (v && v.state === "NOT_IN_PANEL" ? "" : "unknown")}">${quoted ? "quoted" : (v && v.state === "NOT_IN_PANEL" ? "not measured" : "unknown")}</span>
            ${v && v.route ? ` · ${v.route}` : ""}${v && v.state === "NOT_IN_PANEL" ? "" : poolLabel(r, v)}</p>
          ${routingLine(v)}
          <button class="refresh" type="button" data-mint="${r.mint}" data-size="${state.size}">Refresh live quote</button>
          <span class="refresh-note" aria-live="polite"></span>
        </article>`;
    }).join("");

    const qualifying = rows.filter((r) => {
      const v = pick(r); return v && v.return_pct != null && v.return_pct >= state.threshold;
    }).length;

    return `
      <div class="company-block">
        <h2>${company}</h2>
        <p class="sub">${rows.length} representation${rows.length === 1 ? "" : "s"} · ${qualifying} meet${qualifying === 1 ? "s" : ""} the ${state.threshold}% filter at ${state.size.toLocaleString()} USDC</p>
        <div class="cards">${cards}</div>
      </div>`;
  }).join("");
}

function renderBoard() {
  const byCompany = new Map();
  for (const a of DATA.assets) {
    const v = pick(a);
    if (!v || v.return_pct == null) continue;
    if (!byCompany.has(a.company)) byCompany.set(a.company, {});
    byCompany.get(a.company)[a.issuer] = v.return_pct;
  }

  const rows = [...byCompany.entries()]
    .filter(([, v]) => v.xstock != null && v.ondo != null)
    .map(([company, v]) => ({ company, x: v.xstock, o: v.ondo, gap: Math.abs(v.xstock - v.ondo) }))
    .sort((a, b) => b.gap - a.gap);

  const tbody = $("#board-table tbody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4">No matched pairs at this size. Every company that quoted did so on one issuer only.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map((r) => `
    <tr>
      <td>${r.company}</td>
      <td>${fmtUsd(r.x)} USDC <span class="small">(${fmtPct(r.x)})</span></td>
      <td>${fmtUsd(r.o)} USDC <span class="small">(${fmtPct(r.o)})</span></td>
      <td class="num">${r.gap.toFixed(2)} pp</td>
    </tr>`).join("");
}

function renderCoverage() {
  const total = DATA.assets.length;
  const companies = new Set(DATA.assets.map((a) => a.company)).size;
  const quoted = DATA.assets.filter((a) => { const v = pick(a); return v && v.return_pct != null; }).length;
  const unknown = DATA.assets.filter((a) => { const v = pick(a); return !v || v.return_pct == null; }).length;
  $("#coverage-line").textContent =
    `${total.toLocaleString()} mints across ${companies.toLocaleString()} companies in the census. ` +
    `In the matched panel, ${quoted} of ${(quoted + unknown)} quoted both directions at ${state.size.toLocaleString()} USDC; ` +
    `${unknown} are unknown and shown as unknown.`;
}

function syncUrl() {
  const p = new URLSearchParams();
  if (state.query) p.set("q", state.query);
  p.set("size", String(state.size));
  p.set("th", String(state.threshold));
  history.replaceState(null, "", `?${p}`);
}

function renderAll() {
  renderResult();
  renderBoard();
  renderCoverage();
}

async function refresh(mint, size, btn) {
  const note = btn.nextElementSibling;
  btn.disabled = true;
  note.textContent = "asking Jupiter…";
  try {
    const res = await fetch(`/api/asset?mint=${mint}&size=${size}`);
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json();
    if (j.state === "TWO_WAY") {
      note.textContent = `live: ${j.back_usdc.toFixed(2)} USDC back (${j.return_pct.toFixed(2)}%) at ${new Date().toLocaleTimeString()}`;
    } else {
      note.textContent = `live: ${stateLabel(j.state)}`;
    }
  } catch {
    note.textContent = "live quotes need the deployed endpoint";
  } finally {
    btn.disabled = false;
  }
}

function wire() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".refresh");
    if (b) refresh(b.dataset.mint, Number(b.dataset.size), b);
  });
  document.querySelectorAll('[data-size]').forEach((b) => b.addEventListener("click", () => {
    state.size = +b.dataset.size;
    document.querySelectorAll('[data-size]').forEach((x) => x.classList.toggle("on", x === b));
    syncUrl(); renderAll();
  }));
  document.querySelectorAll('[data-th]').forEach((b) => b.addEventListener("click", () => {
    state.threshold = +b.dataset.th;
    document.querySelectorAll('[data-th]').forEach((x) => x.classList.toggle("on", x === b));
    syncUrl(); renderAll();
  }));
  $("#q").addEventListener("input", (e) => {
    state.query = e.target.value;
    syncUrl(); renderResult();
  });
}

async function boot() {
  DATA = await (await fetch("app-data.json")).json();
  $("#disclaimer").textContent = `${DATA.disclaimer} Observation ${DATA.quoted_at.slice(0, 16).replace("T", " ")} UTC.`;
  const p = new URLSearchParams(location.search);
  if (p.get("q")) { state.query = p.get("q"); $("#q").value = state.query; }
  if (p.get("size")) state.size = +p.get("size");
  if (p.get("th")) state.threshold = +p.get("th");
  document.querySelectorAll("[data-size]").forEach((b) => b.classList.toggle("on", +b.dataset.size === state.size));
  document.querySelectorAll("[data-th]").forEach((b) => b.classList.toggle("on", +b.dataset.th === state.threshold));
  wire();
  renderAll();
}

boot();
