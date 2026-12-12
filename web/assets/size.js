(() => {
  const co = document.getElementById("sz-co");
  const size = document.getElementById("sz-size");
  const body = document.querySelector("#sz-out tbody");
  const verdict = document.getElementById("sz-verdict");
  const label = { xstock: "xStocks", ondo: "Ondo", securitize: "Securitize", dinari: "Dinari", backed: "Backed", other: "Other" };
  const render = () => {
    const c = SZ[co.value];
    const s = size.value;
    body.innerHTML = "";
    let best = null, worst = null;
    for (const [issuer, sizes] of Object.entries(c.issuers)) {
      const row = sizes[s];
      const tr = document.createElement("tr");
      const pct = row && row.pct != null ? row.pct : null;
      const back = row && row.back != null ? row.back : null;
      if (pct != null && (best == null || pct > best.pct)) best = { issuer, pct, back };
      if (pct != null && (worst == null || pct < worst.pct)) worst = { issuer, pct, back };
      tr.innerHTML = `<td>${label[issuer] || issuer}</td>
        <td class="num">${back != null ? back.toFixed(2) + " USDC" : "—"}</td>
        <td class="num">${pct != null ? pct.toFixed(2) + "%" : "—"}</td>
        <td>${row ? (row.state === "TWO_WAY" ? "quoted" : String(row.state || "unknown").toLowerCase().replace(/_/g, " ")) : "not tested at this size"}</td>`;
      body.appendChild(tr);
    }
    if (best && worst && best.issuer !== worst.issuer) {
      const gap = (best.back - worst.back).toFixed(2);
      verdict.textContent = `${co.value} at ${Number(s).toLocaleString()} USDC comes back best on ${label[best.issuer] || best.issuer} (${best.pct.toFixed(2)}%), ${gap} USDC more than ${label[worst.issuer] || worst.issuer}. If you hold the weaker mint, that gap is what your mark is missing.`;
    } else if (best) {
      verdict.textContent = `${co.value} at ${Number(s).toLocaleString()} USDC quotes within a fraction of a point on both issuers; at this size the issuer choice does not change the mark.`;
    } else {
      verdict.textContent = `No usable quote for ${co.value} at ${Number(s).toLocaleString()} USDC. Unknown, not zero.`;
    }
  };
  co.addEventListener("change", render);
  size.addEventListener("change", render);
  render();
})();
