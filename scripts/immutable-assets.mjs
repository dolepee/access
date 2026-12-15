import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";

const root="web-src/asset-history";
const allowed=new Set(["claim.mjs","claim.css","position.js","flow.js"]);
const validHash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export const shaAsset=bytes=>createHash("sha256").update(bytes).digest("hex");
export function assetName(name,hash){
 if(!allowed.has(name)||!validHash(hash))throw Error("Unexpected immutable asset identity");
 const ext=path.extname(name);
 return name.slice(0,-ext.length)+"."+hash+ext;
}
function dependencyGate(name,bytes){
 const source=bytes.toString("utf8");
 if(name.endsWith(".css")){
  if(/@import\s/i.test(source)||[...source.matchAll(/\burl\(\s*['"]?([^"'()\s]+)/gi)].some(x=>!/^(data:|#)/i.test(x[1])))throw Error("Fingerprint external dependencies before publishing "+name);
 }else if(/^\s*import\s/m.test(source)||/\bimport\s*\(/m.test(source)||/^\s*export\s+.*\s+from\s+["']/m.test(source)){
  throw Error("Fingerprint module dependencies before publishing "+name);
 }
}
export function retainImmutableHistory(out="web/assets"){
 const manifest=JSON.parse(fs.readFileSync(path.join(root,"manifest.json"),"utf8"));
 if(manifest.version!==1||!Array.isArray(manifest.legacy)||!Array.isArray(manifest.content))throw Error("Invalid immutable asset manifest");
 const {legacy,content}=manifest, seen=new Set();
 fs.mkdirSync(out,{recursive:true});
 for(const item of [...legacy,...content]){
  if(!allowed.has(item.name)||!validHash(item.sha256))throw Error("Invalid immutable history entry");
  const original=legacy.includes(item);
  const name=original?item.name:assetName(item.name,item.sha256);
  if(seen.has(name))throw Error("Duplicate immutable path");
  seen.add(name);
  const src=path.join(root,original?"legacy-04007a4":"content",name);
  if(!fs.lstatSync(src).isFile())throw Error("Invalid immutable asset archive");
  const bytes=fs.readFileSync(src);
  if(shaAsset(bytes)!==item.sha256)throw Error("Immutable asset history changed: "+name);
  fs.writeFileSync(path.join(out,name),bytes);
 }
 if(legacy.length!==allowed.size)throw Error("Missing prior immutable URL");
 return manifest;
}
export function currentAssetURL(name,source,out="web/assets"){
 const bytes=fs.readFileSync(source);
 dependencyGate(name,bytes);
 const hash=shaAsset(bytes);
 const file=assetName(name,hash);
 const content=JSON.parse(fs.readFileSync(path.join(root,"manifest.json"),"utf8")).content;
 if(!content.some(i=>i.name===name&&i.sha256===hash))throw Error("Seal the new small immutable asset before releasing "+name);
 const emitted=fs.readFileSync(path.join(out,file));
 if(shaAsset(emitted)!==hash||!emitted.equals(bytes))throw Error("Immutable output does not match current source bytes");
 return "/assets/"+file;
}
