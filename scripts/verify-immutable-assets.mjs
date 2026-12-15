import a from "node:assert/strict";
import fs from "node:fs";
import {assetName,shaAsset} from "./immutable-assets.mjs";

const path="web-src/asset-history";
const read=name=>fs.readFileSync(name);
const history=JSON.parse(read(path+"/manifest.json"));
const html=read("web/claim/index.html").toString();
const size=read("web/size/index.html").toString();
const flow=read("web/flow/index.html").toString();
const assets={"claim.mjs":"web-src/assets/claim.mjs","claim.css":"web-src/claim-ui/claim.css","position.js":"web-src/assets/position.js","flow.js":"web-src/assets/flow.js"};
const known={"claim.css":"4d4bd385186d6d6c190e7d1138662ecedeac6e2d7b3fd7e3969049c179c8af27","claim.mjs":"a5ee5c3d66537e0fc155cbf1800dfbae03b910806d2f923e241ee2e8893d8002","position.js":"8bb49ee3b13949b057f6413e9ac6e4bd6675b6238fb80ad90ef597f636e04bf5","flow.js":"46585e3ac101c10ce7ec67808adaa6e35c922c1d3efe5fd6fd1f152e8c684dcc"};
for(const [name,source] of Object.entries(assets)){
 const document=name==="position.js"?size:name==="flow.js"?flow:html;
 const hash=shaAsset(read(source));
 const current=assetName(name,hash);
 a.equal(shaAsset(read("web/assets/"+name)),known[name]);
 a.equal(history.legacy.find(i=>i.name===name).sha256,known[name]);
 a.ok(read("web/assets/"+current).equals(read(source)));
 a.ok(document.includes('/assets/'+current+'"'));
 a.ok(!document.includes('/assets/'+name+'?'),'forbidden mutable query-string identity for '+name);
}
for(const item of history.content){
 const name=assetName(item.name,item.sha256);
 a.equal(shaAsset(read("web/assets/"+name)),item.sha256);
}
a.ok(html.includes("/assets/journey.css?v=journey-1"));
a.ok(read("web/_headers").toString().includes("max-age=31536000, immutable"));
a.match(read("README.md").toString(),/does not include the raw scan inputs/);
a.match(read("web/method/index.html").toString(),/raw scan inputs needed to rebuild.*not included/);
a.match(read("web-src/assets/claim.mjs").toString(),/raw scan inputs needed to rebuild.*not included/);
console.log("Immutable assets PASS: content identity, retained historical URLs, unchanged independent assets, and bounded Apple replay claims.");
