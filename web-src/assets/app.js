// Index search with keyboard navigation, plus the live-refresh handler
// shared by asset pages. No keys, no direct provider calls from the browser.

const input = document.getElementById("q");
const box = document.getElementById("ac");
const INDEX = window.__INDEX__ || [];
let active = -1;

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
  input.addEventListener("input", () => { active = -1; render(search(input.value)); });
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
        ? `live: ${j.back_usdc.toFixed(2)} USDC back (${j.return_pct.toFixed(2)}%) at ${new Date().toLocaleTimeString()}`
        : `live: ${j.state.toLowerCase().replace(/_/g, " ")}`;
    }
  } catch {
    if (note) note.textContent = "live quotes need the deployed endpoint";
  } finally {
    btn.disabled = false;
  }
});
