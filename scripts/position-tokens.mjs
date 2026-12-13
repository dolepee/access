import {readFileSync,writeFileSync} from 'node:fs';
const read=file=>JSON.parse(readFileSync('evidence/'+file+'.json'));
const tokens=read('panel-saturday').rows.filter(r=>r.size_usdc===1000).map(({mint,symbol,company,issuer})=>{
 const rows=read('census-saturday').filter(x=>x.mint===mint);
 if(rows.length!==1||rows[0].symbol!==symbol||!rows[0].coingecko_id)throw Error('Ambiguous token '+mint);
 return {mint,symbol,company,issuer,coinId:rows[0].coingecko_id};
});
if(new Set(tokens.map(t=>t.mint)).size!==24)throw Error('Check panel membership');
writeFileSync('functions/lib/position-tokens.json',JSON.stringify(tokens,null,2));
