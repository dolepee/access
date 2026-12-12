import {readFileSync, writeFileSync, appendFileSync, existsSync} from "node:fs";
const USDC="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const by=JSON.parse(readFileSync("rwa.json","utf8"));
const norm=n=>n.replace(/\s*\(Ondo Tokenized[^)]*\)|\s*\(Ondo Tokenized\)|\s*xStock$/i,"").trim().toLowerCase();
const map=new Map();
for(const fam of ["xstock","ondo"]) for(const c of by[fam]||[]){
  const k=norm(c.name); if(!map.has(k)) map.set(k,{}); map.get(k)[fam]=c;
}
const matched=[...map.entries()].filter(([,v])=>v.xstock&&v.ondo).sort((a,b)=>a[0].localeCompare(b[0]));
console.log("matched companies:",matched.length);
const panel=matched.slice(0,12).map(([k,v])=>({company:v.xstock.name.replace(/\s*xStock$/i,""),xstock:v.xstock,ondo:v.ondo}));
writeFileSync("panel.json",JSON.stringify(panel,null,1));

const q=async(params)=>{
  const u="https://lite-api.jup.ag/swap/v2/order?"+new URLSearchParams({swapMode:"ExactIn",...params}).toString();
  let r,txt,ms;
  for(let attempt=0;attempt<7;attempt++){
    const t0=Date.now(); r=await fetch(u); txt=await r.text(); ms=Date.now()-t0;
    if(r.status!==429) break;
    await new Promise(s=>setTimeout(s,2500+attempt*1500));
  }
  try{const j=JSON.parse(txt);
    if(!r.ok||j.error) return {ok:false,status:r.status,error:j.error||txt.slice(0,80),ms,at:new Date().toISOString()};
    return {ok:true,out:j.outAmount,impact:j.priceImpact,route:(j.routePlan||[]).map(x=>x.swapInfo?.label).join("+").slice(0,40),ms,at:new Date().toISOString()};
  }catch(e){return {ok:false,status:r.status,error:txt.slice(0,80),ms,at:new Date().toISOString()};}
};
const out=[];
for(const p of panel){
  for(const [fam,c] of [["xstock",p.xstock],["ondo",p.ondo]]){
    for(const size of [100,1000]){
      const amt=size*1e6;
      const buy=await q({inputMint:USDC,outputMint:c.mint,amount:amt});
      let rev=null, revMs=null;
      if(buy.ok){const t0=Date.now();
        rev=await q({inputMint:c.mint,outputMint:USDC,amount:buy.out}); revMs=Date.now()-t0;}
      let restricted=null;
      if(fam==="ondo") restricted=await q({inputMint:USDC,outputMint:c.mint,amount:amt,excludeRouters:"jupiterz"});
      const back = rev?.ok ? +( (+rev.out)/1e6 ).toFixed(2) : null;
      out.push({company:p.company,sym:c.symbol,issuer:fam,mint:c.mint,size,buy,rev,back,restricted,
        ret: back!=null? +(100*back/size).toFixed(2):null});
      console.log(`${p.company.slice(0,18).padEnd(18)} ${fam.padEnd(6)} $${size} buy ${buy.ok?buy.out:"FAIL"} back ${back??"-"} (${rev?.ok?100*back/size+"%":rev?.error||"n/a"})${restricted?` z-excl ${restricted.ok?"quoted":"err:"+restricted.error}`:""}`);
      await new Promise(s=>setTimeout(s,1400));
    }
  }
}
writeFileSync("panel_sat.json",JSON.stringify(out,null,1));
