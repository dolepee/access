"""Replay from projected GeckoTerminal and finalized Solana data. Python 3.9+."""
from pathlib import Path
import json, datetime, collections
from decimal import Decimal
root=Path(__file__).parent
USD='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
def trace(row,pools):
 a=row['event'];m=a['mint'];p=a['pool'];buy=a['kind']=='buy'
 b=row['balances'];legs=row['legs'];sign=1 if buy else -1
 assert a['kind'] in ['buy','sell']
 assert [a['from_token_address'],a['to_token_address']]==([USD,m] if buy else [m,USD])
 def units(field,dec):
  n=Decimal(a[field+'_token_amount'])*10**dec
  assert int(n)==n and n>0
  return int(n)
 n=units('to' if buy else 'from',8);u=units('from' if buy else 'to',6)
 e=dict(ticker=pools[p].split(' / ')[0],time=a['block_timestamp'],sig=a['tx_hash'],pool=p,side=a['kind'],raw=n,usdc=u,state='Unresolved')
 def vault(mint,d,diff):
  return [k for k,v in b.items()if v['owner']==p and v['mint']==mint and v['decimals']==d and 'pre'in v and 'post'in v and int(v['post'])-int(v['pre'])==diff]
 stock=vault(m,8,-sign*n)
 if len(stock)!=1 or len(vault(USD,6,sign*u))!=1:return e
 if datetime.datetime.fromisoformat(e['time'].replace('Z','+00:00')).timestamp()!=row['blockTime']:return e
 adjacent=[l[1 if buy else 0]for l in legs if l[0 if buy else 1]==stock[0] and int(l[2])==n]
 if len(adjacent)!=1:return e
 k=adjacent[0];v=b.get(k,{})
 if 'pre' not in v or 'post' not in v or v['mint']!=m or v['decimals']!=8:return e
 before=int(v['pre']);after=int(v['post'])
 moves=[dict(incoming=t==k,qty=int(q),address=c,name=pools.get(b.get(c,{}).get('owner')))for f,t,q in legs if k in (f,t) for c in [f if t==k else t]]
 i=sum(l['qty']for l in moves if l['incoming']);o=sum(l['qty']for l in moves if not l['incoming'])
 if i-o!=after-before:return e
 e.update(account=k,before=before,after=after,moves=moves)
 if i==o==n and moves[0]['incoming'] and not moves[-1]['incoming']:
  e['state']='Matched'
  e['otherPool']=sum(l['qty'] for l in moves if l['incoming']!=buy and l['name'] and b[l['address']]['owner']!=p)
 elif i-o==sign*n and min(i,o)==0:e['state']='One way'
 else:e['state']='Mixed'
 return e
HP_POOL='DgwetEa55SfzBBeLHEgZ6ZyQf8srshFL7GF7jbBuJAzA'
HP='CHtVHoDYkU7Tn1DQTzdqKCBys8XBzJGrsJy3SyTSRt3g'
def investigate(row,pools):
 e=trace(row,pools)
 a=row['event'];m=a['mint'];b=row['balances'];legs=row['legs'];pair=row['paired']
 if e['ticker']!='TSLAx' or e['side']!='buy':return e
 e['proof']=False
 if not pair:return e
 assert pools[HP_POOL]=='HP / TSLAx'
 assert pair['tx_hash']==e['sig'] and pair['block_number']==a['block_number']
 assert pair['from_token_address']==m and pair['to_token_address']==HP
 assert len(legs)==3
 (vault,k,n),(src,hp,q),(other,dst,left)=legs
 assert b[vault]['owner']==a['pool'] and b[vault]['mint']==m and k==src==other
 assert int(n)==e['raw']==int(q)+int(left) and int(q)>0 and hp!=dst
 def delta(v):return int(v['post'])-int(v['pre'])
 assert delta(b[vault])==-int(n) and delta(b[dst])==int(left)
 assert b[hp]['owner']==HP_POOL and b[hp]['mint']==m and delta(b[hp])==int(q)
 out,=[v for v in b.values() if v['mint']==HP and v['owner']==HP_POOL]
 assert out['decimals']==6 and -delta(out)==Decimal(pair['to_token_amount'])*10**6>0
 assert any(v['owner']==a['pool'] and v['mint']==USD and delta(v)==e['usdc'] for v in b.values())
 assert datetime.datetime.fromisoformat(e['time'].replace('Z','+00:00')).timestamp()==row['blockTime']
 if k in b:
  assert b[k]['pre']==b[k]['post']=='0'
 else:
  init,close=[v for v in row['life']if v[1]==k]
  assert init[0]=='initializeAccount3' and init[3]==m and close[0]=='closeAccount' and init[2]==close[2]
 e.update(proof=True,account=k,temporary=k not in b,hpRaw=int(q),residual=int(left),hpOut=pair['to_token_amount'],dest=hp,other=dst)
 return e

def replay():
 d=json.loads((root/'sample.json').read_text())
 rows=[investigate(q,d['pools'][q['event']['sym']])for q in d['observations']]
 assert len(set(e['sig']for e in rows))==len(rows)
 return sorted(rows,key=lambda e:-e['usdc'])
if __name__=='__main__':
 rows=replay()
 for s in ['all','buy','sell']+sorted(set(r['ticker']for r in rows)):
  z=[r for r in rows if s in ['all',r['ticker'],r['side']]]
  print(s,len(z),collections.Counter(r['state']for r in z),sum(bool(r.get('otherPool'))for r in z),sum(r['usdc']for r in z)/1e6)
 if not __debug__:raise RuntimeError("Run without -O")
 w=json.loads((root/'window.json').read_text())
 buys=w['buys'];hp=set(w['hpSignatures'])
 assert len(hp)==300 and len({a['sig'] for a in buys})==len(buys)==125
 short={a['sig']:a['usdc'] for a in rows if 'proof'in a}
 assert short=={v['sig']:int(Decimal(v['amount'])*10**6) for v in buys if v['time']>='2026-12-13T10:30:00Z'}
 assert hp.intersection(v['sig'] for v in buys)=={a['sig'] for a in rows if a.get('proof')}
 for cutoff in ['03:00','10:30']:
  f=[v for v in buys if v['time'][11:16]>=cutoff]
  total=sum(Decimal(v['amount'])for v in f)
  matched=sum(Decimal(v['amount']) for v in f if v['sig'] in hp)
  print(cutoff,len(f),matched,total,round(matched/total*100,2))

  assert (len(f),matched,total)==(125 if cutoff=='03:00' else 9,Decimal('1229.491229'),Decimal('22830.608038' if cutoff=='03:00' else '1230.066601'))
 assert len(rows)==124 and len(short)==9 and sum(bool(r.get('temporary')) for r in rows)==6
 assert all('2026-12-13T10:30:00Z'<=r['time']<'2026-12-13T11:30:00Z' for r in rows)
 assert all('2026-12-13T03:00:00Z'<=r['time']<'2026-12-13T11:30:00Z' for r in buys)
 (root/'results.json').write_text(json.dumps(rows,separators=(',',':'))+'\n')
