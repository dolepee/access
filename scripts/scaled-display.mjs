// Exact presentation only. Recorded quote requests and USDC outcomes are unchanged.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
export const SOLANA_SCALE_GUIDE="https://solana.com/developers/docs/tokens/extensions/scaled-ui-amount/integration-guide";
export const SCALE_PROOF="claim-evidence/scale-config-reconstruction.json";
const SHA="cdbb18dfda27f184437d4e44d3ad872d24bf99512e2b794409db141397c86430";
const BASE="f7d645b86785cb84a8fd38a8510360fb8e7b087f";
const programs=new Set(["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb","TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"]);
const isRaw=x=>typeof x==="string"&&/^(?:0|[1-9]\d{0,39})$/.test(x);
export const scaleConfigured=(f)=>Boolean(f?.extensions?.includes("scaledUiAmountConfig")||f?.multiplier!=null||f?.new_multiplier!=null);
const actualTime=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x))?Date.parse(x):null;
export function effectiveTimestamp(value){
 if(typeof value!=="number"&&(typeof value!=="string"||!isRaw(value)))return null;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>=0&&n<=8_640_000_000_000?n:null;
}
function scalar(v){
 if(typeof v!=="string"&&typeof v!=="number")return null;
 const str=String(v);
 if(!/^\d{1,32}(?:\.\d{1,32})?$/.test(str)||!/[1-9]/.test(str))return null;
 const [i,f=""]=str.split(".");
 return BigInt(i).toString()+(f.replace(/0+$/,"")?"."+f.replace(/0+$/,""):"");
}
function matching(f,t,row){
 const from=actualTime(row?.evidenceValidFrom), through=actualTime(row?.evidenceValidThrough), observed=actualTime(row?.observedAt);
 return f?.checked_at===row?.archivedMintFactsAt && row?.archivedFieldsMatch===true &&
   row.program===f.program && row.decimals===f.decimals && Number.isSafeInteger(row.observedSlot) && row.observedSlot>0 &&
   from!==null && through!==null && observed!==null && from<=t && t<=through && through<=observed;
}
export function activeMultiplier(f,iso,row){
 const t=actualTime(iso);
 if(t===null||!programs.has(f?.program)||!Array.isArray(f.extensions))return null;
 if(!scaleConfigured(f))return "1";
 const a=scalar(f.multiplier),b=scalar(f.new_multiplier);
 if(a===null||b===null)return null;
 if(a===b)return a;
 if(!matching(f,t,row)||scalar(row.multiplier)!==a||scalar(row.newMultiplier)!==b)return null;
 const when=effectiveTimestamp(row.newMultiplierEffectiveTimestamp);
 return when===null?null:t>=when*1000?b:a;
}
export function displayedAmount(raw,decimals,multiplier){
 const s=scalar(multiplier);
 if(!isRaw(raw)||!Number.isInteger(decimals)||decimals<0||decimals>18||s===null)return null;
 const [i,f=""]=s.split("."), value=String(BigInt(raw)*BigInt(i+f)), places=decimals+f.length;
 if(!places)return value;
 const x=value.padStart(places+1,"0");
 const tail=x.slice(-places).replace(/0+$/,"");
 return x.slice(0,-places)+(tail?"."+tail:"");
}
export function rawVsLaterSupply(raw,quoteAt,f,row){
 const t=actualTime(quoteAt);
 if(t===null||!isRaw(raw)||!matching(f,t,row)||!isRaw(row.supplyRawAtObservedSlot))return null;
 return BigInt(raw)>BigInt(row.supplyRawAtObservedSlot);
}
export function readScaleProof(){
 const bytes=readFileSync(SCALE_PROOF);
 if(createHash("sha256").update(bytes).digest("hex")!==SHA)throw Error("Scale reconstruction checksum mismatch");
 const packet=JSON.parse(bytes);
 if(packet.sourceBaseline!==BASE)throw Error("Scale reconstruction baseline mismatch");
 for(const [p,{gitBlob}] of Object.entries(packet.sourceBlobs)){
  const source=readFileSync(p);
  const oid=createHash("sha1").update("blob "+source.length+"\0").update(source).digest("hex");
  if(oid!==gitBlob)throw Error("Scale reconstruction source mismatch: "+p);
 }
 const rows=new Map(packet.rows.map(x=>[x.mint,x]));
 if(rows.size!==24||packet.rows.length!==24)throw Error("Scale reconstruction has duplicate/missing rows");
 return {bytes,rows,packet};
}
