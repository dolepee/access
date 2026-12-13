// Client-side pool check: trades from GeckoTerminal, verification from a public Solana RPC.
// No key, no server. Everything shown is derived in the browser and can be re-run.
(() => {
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const GT = "https://api.geckoterminal.com/api/v2";
  const RPC = "https://solana-rpc.publicnode.com";
  const form = document.getElementById("any");
  if (!form) return;
  const input = document.getElementById("pooladdr");
  const out = document.getElementById("live");
  const status = document.getElementById("livestatus");
  const MAX_TX = 40;

  const fmt = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
  let rpcId = 0;
  let lastError = "";

  async function tx(sig) {
    const r = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: ++rpcId, method: "getTransaction",
        params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" }],
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (j.error) lastError = j.error.message || String(j.error.code);
    return j.result || null;
  }

  function owners(t) {
    const pre = t.meta?.preTokenBalances || [], post = t.meta?.postTokenBalances || [];
    const m = new Map();
    for (const b of pre) m.set(`${b.accountIndex}:${b.mint}`, { mint: b.mint, owner: b.owner, amt: Number(b.uiTokenAmount?.uiAmountString || 0) });
    for (const b of post) {
      const k = `${b.accountIndex}:${b.mint}`;
      const e = m.get(k) || { mint: b.mint, owner: b.owner, amt: 0 };
      e.delta = Number(b.uiTokenAmount?.uiAmountString || 0) - e.amt;
      m.set(k, e);
    }
    const o = new Map();
    for (const x of m.values()) {
      if (!x.delta) continue;
      const owner = x.owner || "?";
      const d = o.get(owner) || {};
      d[x.mint] = (d[x.mint] || 0) + x.delta;
      o.set(owner, d);
    }
    return o;
  }

  async function run(pool, hours) {
    out.innerHTML = "";
    status.textContent = "Fetching trades…";
    const res = await fetch(`${GT}/networks/solana/pools/${pool}/trades?trade_volume_in_usd_greater_than=0`);
    if (!res.ok) { status.textContent = `The feed returned ${res.status}. Try again, or use the recorded example below.`; return; }
    const j = await res.json();
    const trades = (j?.data || []).map((t) => t.attributes || {});
    if (!trades.length) { status.textContent = "No trades returned for that pool."; return; }
    const cutoff = Date.now() - hours * 3600_000;
    const allBuys = trades.filter((t) => t.kind === "buy" && Date.parse(t.block_timestamp) >= cutoff);
    const buys = allBuys.slice(0, MAX_TX);
    const capped = allBuys.length > buys.length;
    if (!buys.length) { status.textContent = "No buys in that window. Try a longer window."; return; }
    const times = allBuys.map((t) => Date.parse(t.block_timestamp)).filter(Boolean).sort((a, b) => a - b);
    const span = times.length ? `${new Date(times[0]).toISOString().slice(11, 16)}–${new Date(times[times.length - 1]).toISOString().slice(11, 16)} UTC` : "unknown";
    const stock = buys.map((b) => (b.to_token_address === USDC ? b.from_token_address : b.to_token_address)).find(Boolean);
    if (!stock) { status.textContent = "Could not identify the stock side of this pool."; return; }

    let usdc = 0, pass = 0, direct = 0, unresolved = 0, passUsdc = 0;
    const rows = [];
    for (let i = 0; i < buys.length; i++) {
      const b = buys[i];
      status.textContent = `Reading transaction ${i + 1} of ${buys.length}…`;
      const amount = Number(b.from_token_amount || 0);
      const t = await tx(b.tx_hash);
      if (!t) { unresolved++; rows.push({ sig: b.tx_hash, amount, state: "UNREADABLE", why: lastError }); continue; }
      let traced = null;
      for (const [, m] of owners(t)) {
        const inStock = m[stock] || 0;
        if (inStock <= 0) continue;
        for (const [mint, d] of Object.entries(m)) if (mint !== stock && mint !== USDC && d < 0) traced = mint;
      }
      usdc += amount;
      if (traced) { pass++; passUsdc += amount; rows.push({ sig: b.tx_hash, amount, state: "PASS_THROUGH", mint: traced }); }
      else { direct++; rows.push({ sig: b.tx_hash, amount, state: "DIRECT" }); }
      await new Promise((r) => setTimeout(r, 120));
    }
    const share = usdc ? (100 * passUsdc / usdc).toFixed(2) : null;
    status.textContent = capped
      ? `Sampled the most recent ${buys.length} of ${allBuys.length} buys · ${unresolved} unreadable · feed covers ${span}`
      : `${buys.length} buys read · ${unresolved} unreadable · feed covers ${span}`;
    out.innerHTML = `
      <div class="verdict">
        <p class="big">${share == null ? "—" : share + "%"}</p>
        <p class="note">of ${fmt(usdc)} USDC of buying left this pool in the same transaction to buy something else.</p>
        <p class="note">${buys.length < 10 ? `${buys.length} buys — treat this as a signal, not a rate. ` : ""}${capped ? "Sampled share — the feed returns a limited number of recent trades, so this is not the full window. " : ""}${pass} routed · ${direct} direct · ${unresolved} unreadable${unresolved && rows.find((r) => r.why) ? ` (reason: ${rows.find((r) => r.why).why})` : ""}. Routing is not intent; an unreadable transaction is not zero.</p>
      </div>
      <div class="table-wrap"><table><thead><tr><th>USDC</th><th>Class</th><th>Signature</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="num">${fmt(r.amount)}</td><td><span class="chip ${r.state === "PASS_THROUGH" ? "warn" : r.state === "DIRECT" ? "ok" : "unknown"}">${r.state.toLowerCase().replace(/_/g, " ")}</span></td><td><a href="https://explorer.solana.com/tx/${r.sig}" target="_blank" rel="noopener">${r.sig.slice(0, 10)}…</a></td></tr>`).join("")}
      </tbody></table></div>`;
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const pool = input.value.trim();
    const hours = Number(document.getElementById("hours").value || 2);
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool)) { status.textContent = "That does not look like a Solana pool address."; return; }
    run(pool, hours).catch((err) => { status.textContent = "The check stopped: " + String(err.message || err).slice(0, 120) + ". Nothing was written."; });
  });
})();
