import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {onRequestGet as position} from '../functions/api/position.js';
import {onRequestGet as asset} from '../functions/api/asset.js';
const root=resolve('web')+'/', host='127.0.0.1:8794';
const types={'.py':'text/plain','.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
let busy=false;
createServer(async(req,res)=>{
 try{
  if(req.headers.host!==host||req.method!=='GET'||req.headers['sec-fetch-site']==='cross-site'&&req.url.startsWith('/api/')){res.writeHead(403);return res.end()}
  const url=new URL(req.url,'http://'+host);
  const api={'/api/position':position,'/api/asset':asset}[url.pathname];
  if(api){
   if(busy){res.writeHead(429);return res.end('{"reason":"RATE_LIMIT"}')}
   busy=true;
   try{
    const response=await api({request:new Request(url),env:{SOLANA_RPC:process.env.SOLANA_RPC}});
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
   } finally{busy=false}
   return;
  }
  let file=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root)||!types[extname(file)])throw Error();
  const data=await readFile(file);
  res.writeHead(200,{'content-type':types[extname(file)]+';charset=utf-8','cache-control':'no-store'});res.end(data);
 }catch{res.writeHead(404);res.end('Unavailable')}
}).listen(8794,'127.0.0.1',()=>console.log('http://'+host+'/flow/'));
