const { navigationCSS, primaryNavigation } = require('../../scripts/site-navigation.cjs');
// Render the Access homepage from the already generated, pinned claim packet.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const claim = fs.readFileSync(path.resolve(process.argv[2]),'utf8');
const p = JSON.parse(claim.match(/<script type="application\/json" id="claim-data">([\s\S]+?)<\/script>/)[1]);
async function render() {
const {appleHours} = await import('./apple-hours.mjs');
const apple = appleHours(path.dirname(path.resolve(process.argv[2])), claim, p);
const f = p.scopes.aaplx.windows.A;
const h = p.scopes.tslax.windows;
assert(f.buyCount === 12 && f.matchedCount === 12 && f.receiptIds.length === 12);
assert(p.apple.destinations.length === 5 && new Set(p.apple.destinations.map(x=>x.mint)).size === 5);
assert(p.apple.destinations.every(x=>x.name==='Hotd0g' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x.mint)));
assert(p.windows.A.start.startsWith('2026-12-14T10:30') && p.windows.A.end.startsWith('2026-12-14T11:30'));
const pin=(scope,window,receipt,snapshot=p.snapshot)=>'/claim/?'+new URLSearchParams({snapshot,scope,window,...(receipt?{receipt}:{})}).toString().replaceAll('&','&amp;');
const link=(receipt)=>pin('aaplx','A',receipt,apple.APPLE_SNAPSHOT)+'#transactions';
let i=0, routes='', mints='';
for(const [j,d] of p.apple.destinations.entries()) {
 const ids=f.receiptIds.filter(id=>p.receipts[id].trace?.destinationMint===d.mint);
 assert.equal(ids.length,d.matchedBuyCount);
 assert.equal(ids.reduce((sum,id)=>sum+BigInt(p.receipts[id].inputMicroUsdc),0n),BigInt(d.matchedMicroUsdc));
 const to=37+74*j;
 routes+='<g>';
 for (const id of ids) {
  const from=20+i++*30;
  routes+='<circle cx="10" cy="'+from+'" r="3.6"/><path d="M10 '+from+'H33 C150 '+from+' 145 '+to+' 276 '+to+'H288"/>';
 }
 routes+='<circle cx="288" cy="'+to+'" r="5"/></g>';
 const short=d.mint.slice(0,6)+'…'+d.mint.slice(-4);
 mints+='<li><a href="'+link(ids[0])+'" aria-label="Open a recorded buy for Hotd0g mint '+short+'"><span>Hotd0g<small>'+short+'</small></span><b>'+ids.length+' '+(ids.length===1?'buy':'buys')+'</b></a></li>';
}
assert.equal(i,12);
const R=Object.values(h).map(x=>[+x.matchedMicroUsdc*100/+x.totalMicroUsdc,(+x.matchedMicroUsdc + +x.unresolvedMicroUsdc)*100/+x.totalMicroUsdc]);
assert(R[0][0] > R[1][0] && R[1][1] > R[0][0] && R.every(([lo,hi])=>lo>0 && hi<=20));
const bands=R.map(([lo,hi],i)=>{
  const t=i?'14:30 to 15:30':'10:30 to 11:30';
  return '<div class="range-label"><span>'+t+' UTC</span><strong>'+lo.toFixed(4)+'% to '+hi.toFixed(4)+'%</strong></div><div aria-hidden="true" class="range"><span style="left:'+lo*5+'%;width:'+(hi-lo)*5+'%"></span></div>'
}).join('');
const strongest=p.receipts[p.apple.strongest];
const dest=p.apple.destinations.find(x=>x.mint===strongest.trace.destinationMint);
assert.equal(strongest.inputMicroUsdc,'514524615');
assert(dest && /^\d+(\.\d+)?$/.test(strongest.stockAmount) && strongest.ts.startsWith('2026-12-14'));
const short=dest.mint.slice(0,6)+'…'+dest.mint.slice(-4);
const appleReceived=BigInt(strongest.trace.receivedRaw);
const appleVault=BigInt(strongest.trace.vaultRaw);
const appleOther=BigInt(strongest.verifiedApple.otherRaw);
assert(appleReceived>0n&&appleVault>0n&&appleOther>0n&&appleVault+appleOther===appleReceived);
const rawLabel=value=>new Intl.NumberFormat('en-US').format(value);
const inDecimal=(BigInt(strongest.inputMicroUsdc)/1000000n).toString()+'.'+(BigInt(strongest.inputMicroUsdc)%1000000n).toString().padStart(6,'0');
const route='<ol><li><span>Buy input</span><strong>'+inDecimal+' USDC</strong></li><li><span>Stock credited</span><strong>'+strongest.stockAmount+' AAPLx</strong></li><li><span>Next swap</span><strong>Hotd0g<code>'+short+'</code></strong></li></ol>';
const fields = {
  ...apple,
  RECEIPT_TIME:strongest.ts, RECEIPT_CLOCK:strongest.ts.slice(11,19),
  ROUTE_DETAIL:route, RECEIPT:link(p.apple.strongest), RECEIPT_INPUT:inDecimal,
  RECEIPT_CREDIT:rawLabel(appleReceived), RECEIPT_VAULT:rawLabel(appleVault), RECEIPT_OTHER:rawLabel(appleOther), RECEIPT_DESTINATION:short,
  SHEET:claim.match(/<link rel="stylesheet" href="([^"]+)"/)[1],
  SITE_NAV_CSS:navigationCSS,
  SITE_NAV:primaryNavigation(),
  ROUTES:'<svg aria-hidden="true" viewBox="0 0 300 370" preserveAspectRatio="none">'+routes+'</svg>',
  MINTS:mints,
  ARROW:'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><path d="M2 10H18m-6-6 6 6-6 6"/></svg>',
  TESLA:pin('tslax','B'),
  BOUNDS:bands,
  FOOT:claim.match(/<footer[\s\S]*?<\/footer>/)[0],
};
const version=process.env.ACCESS_BUILD||"claim-"+p.snapshot;
assert.match(version,/^[a-zA-Z0-9-]+$/);
fields.BUILD=version;
  const output=fs.readFileSync(path.join(__dirname,'source.html'),'utf8').replace(/\{\{([A-Z_]+)\}\}/g,(_,key)=>{assert(fields[key]);return fields[key]});
  if(/\{\{[A-Z_]+\}\}/.test(output))throw Error('Unresolved Signal template field');
  fs.writeFileSync(path.resolve(process.argv[3]||'web/index.html'),output);
  console.log('Home Apple receipts pinned to',apple.APPLE_SNAPSHOT,'|',i,'verified buy links in 5 groups');
}
render().catch(error => { console.error(error); process.exitCode = 1; });
