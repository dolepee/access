import fs from "node:fs";
const read=f=>JSON.parse(fs.readFileSync(f,"utf8"));
const original=read("evidence/capacity.json");
const later=[...read("evidence/capacity-large.json").rows,...read("evidence/capacity-large-2.json").rows];
const source=new Map(later.filter(x=>x.c).map(x=>[x.c+"|"+x.i+"|"+x.size,x]));
const corrected=structuredClone(original);
const fixes=[];
for(const r of corrected.rows){
 for(const size of Object.keys(r.states)){
  const k=r.company+"|"+r.issuer+"|"+size;
  const x=source.get(k);
  if(!x?.state||x.state===r.states[size])continue;
  if(r.returns[size]!==null&&x.state!=="TWO_WAY"&&x.state!=="TWO_WAY_REROUTED")throw Error("Unexpected incompatible recorded return state "+k);
  fixes.push(k);r.states[size]=x.state;
 }
}
const keys=["Netflix|ondo|100000","Netflix|ondo|30000","Netflix|xstock|100000"];
if(JSON.stringify(fixes.sort())!==JSON.stringify(keys))throw Error("Capacity corrections diverge from controlled three-row case");
const dest=process.argv[2]??"web/assets/capacity-states.json";
if(!dest.startsWith("web/"))throw Error("Never overwrite original evidence for the derived view");
fs.mkdirSync("web/assets",{recursive:true});
fs.writeFileSync(dest,JSON.stringify(corrected,null,1)+"\n");
console.log("Capacity: corrected three observed NO_BUY_QUOTE states; all source amounts and other states preserved.");
