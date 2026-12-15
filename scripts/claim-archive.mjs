import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";

export const safeSnapshotID = value => typeof value==="string"&&(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/).test(value)&&value.length<=100;
const approveFile = new Set(["packet.json","apple-proof.json","monday-coverage.json","apple-one-hour-denominator.json","tsla-definition-proof.json","apple-late-evidence.json","apple-late-snapshot.json"]);
const dir = "web-src/claim-snapshots";
const sha = data => createHash("sha256").update(data).digest("hex");
export function copyClaimArchives(destination="web/claim/snapshots") {
 const configured=JSON.parse(fs.readFileSync(path.join(dir,"index.json"),"utf8"));
 if(configured.version!==1 || !Array.isArray(configured.archives) || !configured.archives.length)throw Error("No reviewed claim archives");
 const seen=new Set(), entries=[];
 for(const entry of configured.archives){
  if(!safeSnapshotID(entry.id)||seen.has(entry.id)||typeof entry.label!=="string"||entry.label.length>60||!Object.hasOwn(entry.files,"packet.json"))throw Error("Wrong archive index entry");
  seen.add(entry.id);
  const archive=path.join(dir,entry.id);
  const out=path.join(destination,entry.id);
  fs.mkdirSync(out,{recursive:true});
  for(const [name,value] of Object.entries(entry.files)){
   if(!approveFile.has(name)||!/^[a-f0-9]{64}$/.test(value))throw Error("Invalid reviewed archive descriptor");
   const file=path.join(archive,name);
   if(!fs.lstatSync(file).isFile())throw Error("Archive must be a regular file");
   const data=fs.readFileSync(file);
   if(data.length>512000||sha(data)!==value)throw Error("Archived bytes changed: "+entry.id+"/"+name);
   const packet=JSON.parse(data);
   if(name==="packet.json" && (packet.schemaVersion!==1||packet.snapshot!==entry.id))throw Error("Archive ID or schema mismatch");
   fs.writeFileSync(path.join(out,name),data);
  }
  entries.push({id:entry.id,label:entry.label,sha256:entry.files["packet.json"],files:Object.keys(entry.files)});
 }
 return entries;
}
