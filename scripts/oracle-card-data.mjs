import { readFileSync } from "node:fs";
const json=p=>JSON.parse(readFileSync(p,"utf8"));
export function oracleCard(){
 const panel=json("evidence/panel-saturday.json"), repeat=json("evidence/requote.json");
 const x=panel.rows.find(r=>r.company==="Oracle"&&r.issuer==="xstock"&&r.size_usdc===1000&&r.state==="TWO_WAY");
 const y=repeat.rows.find(r=>r.company==="Oracle"&&r.issuer==="xstock"&&r.state==="TWO_WAY");
 if(!x||!y||y.recorded!==x.return_pct||y.now!==0.17||x.back_usdc!==891.82||!x.quoted_at||!repeat.at)throw Error("Oracle card evidence differs from the recorded pair");
 const label=iso=>iso.slice(11,16)+" UTC";
 const a=x.return_pct.toFixed(3)+"%";
 const b=y.now.toFixed(2)+"%";
 return {slug:"oracle",name:"Oracle · xStocks",big:b,unit:"back on a 1,000 USDC repeat quote",
   sub:"Same 1,000 USDC ticket: "+a+" in the panel ("+label(x.quoted_at)+"), "+b+" in the repeat run ("+label(repeat.at)+").",
   foot:"12 December 2026 · observed quotes only · neither trade executed",
   alt:"Oracle xStocks, 12 December 2026. Same 1,000 USDC ticket: "+a+" in the panel at "+label(x.quoted_at)+" and "+b+" in the repeat run at "+label(repeat.at)+". Quotes only, not trades."};
}
if(import.meta.url===new URL(process.argv[1]??"", "file://").href)console.log(JSON.stringify(oracleCard()));
