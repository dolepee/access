// Use the configured Cloudflare Access team's keys, not a URL supplied by the assertion.
const bounded=/^[A-Za-z0-9_-]{1,8192}$/;
function bytes(s){return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));}
function json(s){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes(s)));}
const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
export async function verifyPreviewAccess(request,env,at=Date.now(),fetcher=fetch,ownerEmail){
 const issuer=env.ACCESS_PREVIEW_ISSUER,aud=env.ACCESS_PREVIEW_AUD,token=request.headers.get('Cf-Access-Jwt-Assertion');
 if(typeof issuer!=='string'||!/^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.cloudflareaccess\.com$/.test(issuer)||
    typeof aud!=='string'||!/^[a-f0-9]{64}$/.test(aud)||!token||token.length>12288||!Number.isFinite(at))return false;
 try{
  const part=token.split('.');
  if(part.length!==3||!part.every(s=>bounded.test(s)))return false;
  const [h,p,s]=part, header=json(h), claims=json(p), now=Math.floor(at/1000);
  if(header.alg!=='RS256'||typeof header.kid!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(header.kid)||
     claims.iss!==issuer||!Array.isArray(claims.aud)||!claims.aud.includes(aud)||!Number.isSafeInteger(claims.exp)||claims.exp<=now||
     (ownerEmail!==undefined&&(typeof claims.email!=="string"||claims.email.toLowerCase()!==ownerEmail))||
     (claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>now+30))||
     (claims.iat!==undefined&&(!Number.isSafeInteger(claims.iat)||claims.iat>now+30)))return false;
  // Workers versions before fetch_redirect_error reject that option before any request.
  // Manual never follows Location; a redirect also fails the existing response.ok check.
  const res=await fetcher(issuer+'/cdn-cgi/access/certs',{headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(3500)});
  if(!res.ok||Number(res.headers.get('Content-Length'))>100000)return false;
  const serialized=await res.text();
  if(serialized.length>100000)return false;
  const keyset=JSON.parse(serialized);
  if(!Array.isArray(keyset.keys)||keyset.keys.length>12)return false;
  const jwk=keyset.keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&k.alg==='RS256'&&k.use==='sig'&&
    typeof k.n==='string'&&/^[A-Za-z0-9_-]{300,1200}$/.test(k.n)&&typeof k.e==='string'&&/^[A-Za-z0-9_-]{2,8}$/.test(k.e));
  if(!jwk)return false;
  const key=await crypto.subtle.importKey('jwk',jwk,alg,false,['verify']);
  return await crypto.subtle.verify(alg,key,bytes(s),new TextEncoder().encode(h+'.'+p));
 }catch{return false;}
}
