// Index search with keyboard navigation, plus the live-refresh handler
// shared by asset pages. No keys, no direct provider calls from the browser.

const input = document.getElementById("q");
const box = document.getElementById("ac");
let INDEX = window.__INDEX__ || [];
let loading = null;
let active = -1;

async function ensureIndex() {
  if (INDEX.length) return INDEX;
  loading = loading || fetch("/assets/search.json").then((r) => r.json()).then((d) => (INDEX = d));
  await loading;
  return INDEX;
}

function render(matches) {
  if (!matches.length) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  box.innerHTML = matches.map((m, i) => `
    <a href="${m.u}" ${i === active ? 'aria-selected="true"' : ""}>
      <span>${m.n}</span><span class="hint">${m.i.join(" · ")} — ${m.x} representation${m.x === 1 ? "" : "s"}</span>
    </a>`).join("");
}

function search(q) {
  const t = q.trim().toLowerCase();
  if (t.length < 2) { box.hidden = true; return []; }
  const starts = [], contains = [];
  for (const m of INDEX) {
    const n = m.n.toLowerCase();
    if (n.startsWith(t)) starts.push(m);
    else if (n.includes(t) || m.i.some((s) => s.toLowerCase() === t)) contains.push(m);
    if (starts.length >= 8) break;
  }
  return [...starts, ...contains].slice(0, 8);
}

if (input) {
  input.addEventListener("input", async () => { await ensureIndex(); active = -1; render(search(input.value)); });
  input.addEventListener("focus", () => { ensureIndex(); });
  input.addEventListener("keydown", (e) => {
    const links = [...box.querySelectorAll("a")];
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(active + 1, links.length - 1); render(search(input.value)); }
    if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(active - 1, 0); render(search(input.value)); }
    if (e.key === "Enter" && links.length) { e.preventDefault(); (links[Math.max(active, 0)]).click(); }
    if (e.key === "Escape") { box.hidden = true; }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) box.hidden = true; });
}

// live refresh (asset pages, and any card that includes the button)
document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".refresh");
  if (!btn) return;
  const note = btn.parentElement.querySelector(".refresh-note");
  btn.disabled = true;
  if (note) note.textContent = "asking Jupiter…";
  try {
    const res = await fetch(`/api/asset?mint=${btn.dataset.mint}&size=${btn.dataset.size}`);
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json();
    if (note) {
      note.textContent = j.state === "TWO_WAY"
        ? `live: ${j.back_usdc.toFixed(2)} USDC back (${j.return_pct.toFixed(2)}%) at ${new Date(j.quoted_at).toISOString().slice(0,19).replace("T"," ")} UTC.${j.supply_checked === true ? "" : " Supply not verified for this quote."}`
        : `live: ${j.state.toLowerCase().replace(/_/g, " ")}`;
    }
  } catch {
    if (note) note.textContent = "Live quote unavailable. Try again shortly.";
  } finally {
    btn.disabled = false;
  }
});

// ---- first-screen headline: reader-selected size and threshold ----
(() => {
  if (!document.getElementById("hl-count")) return;
  let ROWS = window.__PANEL__ || [];
  const ready = ROWS.length
    ? Promise.resolve(ROWS)
    : fetch("/assets/panel.json").then((r) => r.json()).then((d) => (ROWS = d));
  const st = { size: 1000, th: 99 };

  // The static panel uses a conservative comparison with later raw supply, not historical verification.
  function calc() {
    const byCompany = new Map();
    let met = 0, both = 0, unknownCompanies = 0, unknownQuotes = 0;
    for (const r of ROWS) {
      if (r.s !== st.size) continue;
      if (r.ex) continue; // quote output exceeds later raw supply; quote-time supply is unknown
      if (!byCompany.has(r.n)) byCompany.set(r.n, { quoted: false, unknown: 0, met: 0 });
      const c = byCompany.get(r.n);
      if (r.st === "TWO_WAY" && r.r != null) {
        c.quoted = true;
        if (r.r >= st.th) c.met++;
      } else {
        c.unknown++; unknownQuotes++;
      }
    }
    for (const [, c] of byCompany) {
      if (c.met >= 1) met++;
      if (c.met >= 2) both++;
      if (!c.quoted) unknownCompanies++;
    }
    return { total: byCompany.size, met, both, unknownCompanies, unknownQuotes };
  }

  function draw() {
    const c = calc();
    document.getElementById("hl-count").textContent = `${c.met}`;
    document.querySelector(".hl-of").textContent = `of ${c.total} companies`;
    document.getElementById("hl-say").textContent =
      `returned at least ${st.th}% of a ${st.size.toLocaleString()} USDC round trip`;
    document.getElementById("hl-meta").textContent =
      `${c.both} did so on both issuers · ${c.unknownQuotes} quotes unknown · sample ${c.total} companies, ${c.total * 2} mints · observed 12 Dec 2026, 11:40 UTC`;
    const p = new URLSearchParams(location.search);
    p.set("size", String(st.size)); p.set("th", String(st.th));
    history.replaceState(null, "", `${location.pathname}?${p}`);
  }

  document.querySelectorAll("[data-hl-size]").forEach((b) => b.addEventListener("click", () => {
    st.size = Number(b.dataset.hlSize);
    document.querySelectorAll("[data-hl-size]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    draw();
  }));
  document.querySelectorAll("[data-hl-th]").forEach((b) => b.addEventListener("click", () => {
    st.th = Number(b.dataset.hlTh);
    document.querySelectorAll("[data-hl-th]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    draw();
  }));

  const p = new URLSearchParams(location.search);
  if (["100","1000"].includes(p.get("size"))) st.size = Number(p.get("size"));
  if (["95","98","99","99.5"].includes(p.get("th"))) st.th = Number(p.get("th"));
  document.querySelectorAll("[data-hl-size]").forEach((x) => {
    const on = Number(x.dataset.hlSize) === st.size;
    x.classList.toggle("on", on); x.setAttribute("aria-pressed", on ? "true" : "false");
  });
  document.querySelectorAll("[data-hl-th]").forEach((x) => {
    const on = Number(x.dataset.hlTh) === st.th;
    x.classList.toggle("on", on); x.setAttribute("aria-pressed", on ? "true" : "false");
  });
  ready.then(() => draw());
})();
