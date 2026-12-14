(() => {
  const co = document.getElementById("sz-co");
  const size = document.getElementById("sz-size");
  const body = document.querySelector("#sz-out tbody");
  const verdict = document.getElementById("sz-verdict");
  const source = document.getElementById("sz-origin");
  const label = { xstock: "xStocks", ondo: "Ondo", securitize: "Securitize", dinari: "Dinari", backed: "Backed", other: "Other" };
  const quotes = JSON.parse(document.getElementById("pos-data").textContent).tokens;
  const wanted = new URLSearchParams(location.search);
  const allowedSizes = new Set([...size.options].map(o=>o.value));
  let requestedMint = wanted.get("mint");
  const requestedCompany = wanted.get("company");
  const requestedSize = wanted.get("size");
  co.value = requestedCompany && Object.hasOwn(SZ, requestedCompany) ? requestedCompany : "";
  if (requestedSize && allowedSizes.has(requestedSize)) size.value=requestedSize;
  else if(requestedSize) size.value="";
  const origin = () => co.value && requestedMint ? quotes.find(t=>t.mint===requestedMint && t.company===co.value && Object.hasOwn(SZ[co.value].issuers,t.issuer)) : null;
  const number = new Intl.NumberFormat("en-US");
  const value = n => new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
  const help = () => {
    const o=origin();
    source.textContent = o
      ? "Opened from "+o.symbol.toUpperCase()+" ("+(label[o.issuer]||o.issuer)+"). This archive compares both issuers at the same ticket."
      : requestedMint
        ? "No archive match for that source mint. Select a company to compare its issuer quotes without the mint filter."
        : "";
  };
  const render = () => {
    const c = co.value && Object.hasOwn(SZ,co.value) ? SZ[co.value] : null;
    const s = size.value;
    body.replaceChildren();
    document.getElementById("sz-out").hidden = !c || !s || !!requestedMint&&!origin();
    help();
    if (!c || !s || (requestedMint&&!origin())) {
      verdict.textContent = !c ? (requestedCompany?"No archived company matches that link. Choose a company below.":"Choose a company to compare its archived quotes.")
        : !s?"No archived ticket matches that link. Choose one of the measured sizes."
        : "No archived comparison for that mint. Choose a company to continue.";
      return;
    }
    let best = null, worst = null;
    for (const [issuer, sizes] of Object.entries(c.issuers)) {
      const row = sizes[s];
      const tr = document.createElement("tr");
      const pct = row && row.pct != null ? row.pct : null;
      const back = row && row.back != null ? row.back : null;
      if(origin()?.issuer===issuer)tr.classList.add("archive-origin");
      if (pct != null && (best == null || pct > best.pct)) best = { issuer, pct, back };
      if (pct != null && (worst == null || pct < worst.pct)) worst = { issuer, pct, back };
      const result = !row ? "Not measured at this ticket" : back==null&&pct==null
        ? "Measured, no usable round-trip quote"+(row.state ? " ("+String(row.state).toLowerCase().replace(/_/g," ")+")" : "") : row.state === "TWO_WAY" ? "Quoted" : String(row.state || "unknown").toLowerCase().replace(/_/g, " ");
      const cells=[(label[issuer] || issuer)+(origin()?.issuer===issuer?" (source mint)":""),back != null ? value(back) : "—",pct != null ? value(pct)+"%" : "—",result];
      cells.forEach((text,i)=>{const td=document.createElement("td");if(i===1||i===2)td.className="num";td.textContent=text;tr.appendChild(td)});
      body.appendChild(tr);
    }
    const ticket=co.value+" at "+number.format(Number(s))+" USDC";
    if (best && worst && best.issuer !== worst.issuer) {
      const gap = value(best.back - worst.back);
      verdict.textContent = ticket + ": "+(label[best.issuer] || best.issuer)+" quoted "+value(best.back)+" USDC back, "+gap+" USDC more than "+(label[worst.issuer] || worst.issuer)+". These are sequential quotes. Nothing was executed.";
    } else if (best) {
      verdict.textContent = ticket+" · "+(Object.values(c.issuers).filter(sizes=>sizes[s]?.pct!=null).length>1?"Both issuers quoted the same percentage.":"Only "+(label[best.issuer]||best.issuer)+" returned a usable two-way quote. See each issuer's state before comparing.");
    } else {
      verdict.textContent = ticket+": Grounded comparison unavailable. A missing or unmeasured quote is not zero.";
    }
  };
  const persist=()=>{
    if(location.protocol==="file:")return;
    const u=new URL(location.href);
    u.searchParams.set("view","archive");
    co.value?u.searchParams.set("company",co.value):u.searchParams.delete("company");
    size.value?u.searchParams.set("size",size.value):u.searchParams.delete("size");
    origin()?u.searchParams.set("mint",origin().mint):u.searchParams.delete("mint");
    u.hash="archived-quotes";
    history.replaceState(null,"",u);
  };
  co.addEventListener("change",()=>{if(!origin())requestedMint=null;render();persist()});
  size.addEventListener("change",()=>{render();persist()});
  render();
  // Reloading from the top must not hide a query-pinned archived result below the sell form.
  if(location.hash==="#archived-quotes"){
    const reveal=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const section=document.getElementById("archived-quotes"), nav=document.querySelector("header.masthead");
      if(section&&nav) section.style.setProperty("--archive-top",Math.ceil(nav.getBoundingClientRect().height+12)+"px");
      section?.scrollIntoView({block:"start",behavior:"instant"});
    }));
    if(document.readyState==="complete")reveal();else addEventListener("load",reveal,{once:true});
  }
})();
