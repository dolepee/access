import assert from "node:assert/strict";
import { readFileSync as read, existsSync } from "node:fs";
import { runInNewContext as run } from "node:vm";
import { APPLE_STUDY, verifyAppleEarlyBytes, verifyAppleOwners, verifyAppleLater } from "../claim-evidence/apple-walkthrough.mjs";

const txt = file => read(file, "utf8");
const md = txt("README.md");
for (const header of ["How Coingecko API is used","How Solana is used","Run it without a key"]) assert(md.includes("## "+header));
const n = [...md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].length;
assert(n >= 2 && n <= 4);
assert(md.includes(".env.example"));
for (const [,path] of md.matchAll(/\]\((?!http)([^)]+)\)/g)) assert(existsSync(path), path);
const b = JSON.parse(txt("web/assets/board.json")), facts = JSON.parse(txt("evidence/mint-facts.json"));
assert.equal(b.length,1338);
assert.equal(b.filter(x => x.k==="unchecked").length,1314);
for (const {m,k} of b) {
  assert.equal(k==="unchecked", !facts[m]?.checked_at);
  if(facts[m]?.checked_at) assert(txt("web/a/"+m+"/index.html").includes(facts[m].checked_at.slice(0,16).replace("T"," ")));
}
assert(txt("web/board/index.html").includes("Not checked"));
const code = file => txt(file).match(/<script>\s*(const (?:cards\s|D=)[\s\S]*?)<\/script>/)[1];
class Field {
  value=""; textContent=""; dataset={}; events={}; options=[]; disabled=false;
  set innerHTML(html) { this.html=html; if(!html)this.options=[]; }
  get innerHTML() {return this.html;}
  append(a){this.options.push(a);}
  set selectedIndex(i){this.value=this.options[i].value;}
  addEventListener(event,cb){this.events[event]=cb;}
  dispatchEvent(e){this.events[e.type]?.(e);}
  setAttribute(){}
  focus(){this.focused=true;}
  replaceChildren(){this.innerHTML="";}
  querySelector(){return field("button");}
}
let els={};
const field=id=>els[id]??=new Field();
const ctx=search=>({location:new URL(search,"https://localhost/c/oracle/"),document:{getElementById(id){
 const el=field(id);
 if(id==="archive-company-link"&&!el.href){
  let href="https://localhost/size/?view=archive&company=Oracle&size=1000#archived-quotes";
  Object.defineProperty(el,"href",{get:()=>href,set:v=>{href=new URL(v,"https://localhost/").href;}});
 }
 return el;
 },createElement:()=>new Field(),querySelectorAll:()=>[]},history:{replaceState(a,b,v){this.url=v}},URL,URLSearchParams,Event});
for(const [ticket,gap] of [[100,"0.18 pp"],[1000,"10.37 pp"]]){
  const env=ctx("?size="+ticket);
  run(code("web/c/oracle/index.html"),env);
  assert.equal(field("size-difference").textContent,gap);
  assert.equal(new URL(field("archive-company-link").href,"https://localhost").searchParams.get("size"),String(ticket));
}
const check=code("web/flow/check/index.html");
let env=ctx("?pool=tslax&window=B");
run(check,env);
assert.match(field("lead").textContent,/0\.0008%/);
const countRecorded=()=>[...field("rows").innerHTML.matchAll(/https:\/\/explorer\.solana\.com\/tx\//g)].length;
const originalSummary=field("stats").innerHTML;
assert.equal(countRecorded(),25);
assert.match(field("recorded-summary").textContent,/Showing 1 to 25 of 1,112/);
field("recorded-next").events.click();
assert.match(field("recorded-summary").textContent,/Showing 26 to 50 of 1,112/);
field("recorded-prev").events.click();
assert(field("recorded-next").focused);
assert.match(field("recorded-summary").textContent,/Showing 1 to 25 of 1,112/);
field("recorded-mode").events.click();
assert.equal(countRecorded(),1112);
assert.equal(field("stats").innerHTML,originalSummary);
assert.equal(env.history.url,"?pool=tslax&window=B");
field("recorded-mode").events.click();
assert.equal(countRecorded(),25);
const rows=JSON.parse(txt("evidence/flow/classification.json")).rows;
for(const [w,count,matches,amt,total,unknown,unread] of [["A",85,4,389669407,12352943728,15,1597044733],["B",1112,2,3015145,375801271481,56,14207680112]]){
  const items=rows.filter(r=>r.side==="buy"&&r.ticker==="tslax"&&r.window===w);
  const sum=list=>list.reduce((a,r)=>a+Math.round(+r.fromAmount*1e6),0);
  const routed=items.filter(r=>r.state==="PASS_THROUGH"), un=items.filter(r=>r.state.startsWith("UNRESOLVED"));
  assert.deepEqual([items.length,routed.length,sum(routed),sum(items),un.length,sum(un)],[count,matches,amt,total,unknown,unread]);
}
field("win").value="full";field("win").events.change();
assert.equal(countRecorded(),25);
field("recorded-mode").events.click();
assert.equal(countRecorded(),125);
assert(field("rows").innerHTML.includes("0.001853"));
field("pool").value="nvdax";field("pool").events.change();
field("win").value="A";field("win").events.change();
assert.equal(env.history.url,"?pool=nvdax&window=A");
els={};env=ctx(env.history.url);run(check,env);
const target=rows.find(r=>r.ticker==="nvdax");
assert.equal(field("pooladdr").value,target.pool);
assert.match(field("kicker").textContent,/NVDAx · Monday 10:30/);
field("any").elements=[field("button"),field("pooladdr"),field("hours")];field("hours").value="2";
let requested;
Object.assign(env,{
  AbortSignal, setTimeout:cb=>cb(), accessTrace:{USDC:target.from,project:t=>t,classify:()=>({state:"UNRESOLVED"})},
  fetch:async (url,opts)=>{
    if(opts.method==="POST")return {ok:true,json:async()=>({result:{}})};
    requested=url;return {ok:true,json:async()=>({data:[{attributes:{kind:"buy",block_timestamp:new Date(Date.now()-1000).toISOString(),tx_hash:target.sig,from_token_address:target.from,to_token_address:target.to,from_token_amount:"0.001853"}}]})};
  }
});
run(txt("web/assets/check.js"),env);
await field("any").events.submit({preventDefault(){}});
assert(requested.includes(target.pool));
assert(field("livestatus").textContent.includes(target.pool));
assert.match(field("livestatus").textContent,/NVDAx.*1 unresolved \(0 unread or ambiguous\)/);
assert(field("live").innerHTML.includes("0.001853 USDC unresolved"));
field("pool").value="tslax";field("pool").events.change();
assert.equal(field("live").innerHTML,"");
console.log("Access checks passed: README, 1,338 status rows, 24 timestamps, Oracle sizes, both Monday sums, NVDAx link replay, live checker (mock feed and RPC).");

const home=txt("web/explore/index.html"), story=txt("web/flow/index.html"), compare=txt("web/compare/index.html");
assert.match(home,/14,207\.68 USDC \(3\.78%\)/);
assert.match(home,/companies tested across ticket sizes/);
assert.match(story,/Copy Monday finding and link/);
assert.match(story,/check\/\?pool=tslax&amp;window=B/);
assert.match(story,/complete instruction projections for the Monday feed are not included/);
assert.match(compare,/data-field="Monday"/);
assert.match(compare,/data-field="Status"/);
assert.match(txt("web/assets/app.js"),/Supply not verified for this quote/);
console.log("Access evidence text, Monday sharing, quote caveats and mobile comparison labels verified.");

assert.match(home,/company name groups mapped to more than one Solana mint/);
assert.match(txt("web/duplicates/index.html"),/matching name is not proof/);
field("pool").value="nvdax";field("pool").events.change();
for(const [body,re] of [[{data:[]},/No buys returned/],[null,/Trade data unavailable/]]){
 env.fetch=async()=>body?{ok:true,json:async()=>body}:{ok:false};
 await field("any").events.submit({preventDefault(){}});
 const note=field("livestatus").textContent;
 assert(note.includes(target.pool));
 assert.match(note,/last 2 hours.*to.*UTC/);
 assert.match(note,re);
}

// The desktop-control helper may not attach an action wrapper to a different section.
const signalHome=txt("web/index.html");
const emittedSection=id=>{
 const found=signalHome.match(new RegExp('<section\\b[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?</section>'));
 assert(found, "Missing emitted homepage section "+id);
 const html=found[0];
 assert.equal([...html.matchAll(/<div\b/g)].length,[...html.matchAll(/<\/div>/g)].length,"Unbalanced div in homepage section "+id);
 return html;
};
const appleHours=emittedSection("apple-hours"), appleRoutes=emittedSection("route");
assert(!appleHours.includes('class="receipt-actions"'),"Apple hour action moved into the specimen wrapper");
for(const cl of ["apple-receipts","apple-sources"]){
 const disclosure=appleHours.indexOf('<details class="'+cl+'"');
 assert(disclosure>0&&appleHours.lastIndexOf("</div>",disclosure)>appleHours.indexOf('class="apple-pair"'),"Misplaced disclosure "+cl);
}
const holder=appleRoutes.match(/<aside class="specimen"[^>]*>([\s\S]*?)<\/aside>/);
assert(holder,"Specimen missing");
const actions=holder[1].match(/<div class="receipt-actions">([\s\S]*?)<\/div>\s*$/);
assert(actions,"Expected a balanced receipt action group inside the specimen");
assert.equal([...signalHome.matchAll(/class="receipt-actions"/g)].length,1);
const findLink=(html,text)=>{
 const link=[...html.matchAll(/<a\b[^>]* href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].find(a=>a[2].startsWith(text));
 assert(link,"Missing homepage action: "+text);
 return new URL(link[1].replaceAll("&amp;","&"),"https://access.dolepee.com/");
};
const exactReceipt=findLink(actions[1],"Open exact receipt");
assert.equal(exactReceipt.pathname,"/claim/");
assert.equal(exactReceipt.searchParams.get("snapshot"),APPLE_STUDY);
assert.equal(exactReceipt.searchParams.get("receipt"),"aaplx-A-372");
assert.equal(exactReceipt.hash,"#transactions");
assert.equal(findLink(actions[1],"Compare both Apple hours").hash,"#apple-hours");
const threshold=findLink(appleHours,"Check a 2% claim");
assert.equal(threshold.pathname,"/claim/");
assert.equal(threshold.searchParams.get("snapshot"),APPLE_STUDY);
for(const [k,v] of Object.entries({scope:"aaplx",window:"B",receipt:"aaplx-B-1509",threshold:"2"}))assert.equal(threshold.searchParams.get(k),v);
const heroBlock=signalHome.match(/<figure class="hero-receipt[^"]*"[^>]*>[\s\S]*?<\/figure>/)?.[0];
assert(heroBlock,"Missing homepage receipt figure");
assert.equal(findLink(heroBlock,"Open the exact receipt").href,exactReceipt.href);
for(const m of appleRoutes.matchAll(/href="(\/claim\/\?[^"]+)" aria-label="Open a recorded buy/g)){
  const link=new URL(m[1].replaceAll("&amp;","&"),exactReceipt.origin);
  assert.equal(link.searchParams.get("snapshot"),APPLE_STUDY);
  assert.equal(link.searchParams.get("window"),"A");
}
assert.equal([...appleRoutes.matchAll(/aria-label="Open a recorded buy/g)].length,5);
assert.match(appleRoutes,/In each of those 12 saved transactions/);
assert.match(appleHours,/they omit the raw inputs needed to repeat that scan/);

const appleArchive="web/claim/snapshots/"+APPLE_STUDY+"/";
const packet=JSON.parse(txt(appleArchive+"packet.json"));
const rawEarly=read(appleArchive+"apple-proof.json");
const early=verifyAppleEarlyBytes(rawEarly);
const earlyScope=JSON.parse(txt(appleArchive+"apple-one-hour-denominator.json")).scope;
assert.deepEqual(verifyAppleOwners(early,packet,earlyScope),{count:12,namedMints:5});
const changed=new Uint8Array(rawEarly);changed[0]=0;
assert.throws(()=>verifyAppleEarlyBytes(changed),/digest/);
for(const mutate of [
  t=>{t[0].proof.destinationPayout.destinationOwner=t[1].proof.deposit.sourceOwner;},
  t=>{t[0].proof.destinationRecipientPostRaw="1";},
  t=>{t[0].proof.receivingStockPostRaw="1";},
  t=>{t[0].proof.stockTransfersOut[1].amountRaw="1";},
  t=>{t.pop();}
]){
  const e=structuredClone(early);mutate(e.apple.transactions);
  assert.throws(()=>verifyAppleOwners(e,packet,earlyScope));
}
const late=JSON.parse(txt(appleArchive+"apple-late-evidence.json"));
const pinnedFeed=read("evidence/flow/raw/index.jsonl");
assert.deepEqual(verifyAppleLater(late,pinnedFeed,packet),{trades:101,buys:47});
for(const mutate of [
  l=>{l.buyControls.shift();},
  l=>{l.rows.find(x=>x.legs?.length).slot++;},
  l=>{l.rows.find(x=>x.legs?.length).legs[0].outputRaw="1";},
  l=>{l.buyControls[0].receivingPrePost[0][1][1]="1";}
]){
  const e=structuredClone(late);mutate(e);
  assert.throws(()=>verifyAppleLater(e,pinnedFeed,packet));
}
console.log("Apple walkthrough: balanced sections, flagship and five receipts use the same saved study, later 2% link exact, 12 owner and balance checks, 101 later trades and all 47 buy controls reconciled from public saved evidence.");
