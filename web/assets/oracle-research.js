(()=>{
 const p=JSON.parse(document.getElementById("oracle-research-data").textContent);
 const form=document.getElementById("oracle-floor-form"),input=document.getElementById("oracle-floor");
 const output=document.getElementById("oracle-verdict"),status=document.getElementById("oracle-copy-status"),copy=document.getElementById("oracle-copy");
 function refresh() {
  const value=input.value.trim();
  if(!/^(?:\d{1,2}(?:\.\d{1,2})?|100(?:\.0{1,2})?)$/.test(value)||Number(value)>100){
   output.textContent="Enter a reporting threshold from 0 to 100%, with up to two decimal places.";
   input.setAttribute("aria-invalid","true");copy.disabled=true;return null;
  }
  const t=+value;
  input.removeAttribute("aria-invalid");copy.disabled=false;
  const pass=p.timeline.filter(x=>x.returnedPct>=t);
  const finding=pass.length+" of "+p.timeline.length+" archived 1,000 USDC round-trip quotes were at or above "+t+"%. The Saturday repeat quoted 0.17% back. These are quotes, not fills. Neither cause nor a durable recovery was established.";
  output.textContent=finding;
  const pinned=new URL(location.href);
  pinned.searchParams.set("floor",String(t));history.replaceState(null,"",pinned);
  return [finding,pinned.toString(),...p.timeline.map(x=>x.title+": "+x.returnedPct+"% · "+x.source),"Execution eligibility: "+p.coverage.fullyMatched+" matching pairs in the reviewed archive. "+new URL("oracle-quote-coverage.json",location.href).href].join("\n");
 }
 const fromUrl=new URLSearchParams(location.search).get("floor");
 if(fromUrl!==null)input.value=fromUrl;
 form.addEventListener("submit",e=>{e.preventDefault();status.textContent="";refresh();});
 input.addEventListener("input",()=>{status.textContent="";refresh();});
 copy.addEventListener("click",async()=>{
  const f=refresh();if(f===null)return;
  try{await navigator.clipboard.writeText(f);status.textContent="Copied verdict, replay link and sources."}
  catch{status.textContent="Clipboard unavailable. You can copy the finding above and this page’s URL."}
 });
 refresh();
})();
