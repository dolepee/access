import collections as C
import datetime as D
import hashlib,json,pathlib,re,sys
from urllib.parse import urlparse,parse_qs

source=pathlib.Path(sys.argv[1])
out=pathlib.Path(sys.argv[2])
position=source/'position-test'
book=source/'access-audit-20261212'
field=source/'field'
groups={'position':position,'panel':book/'panel','repeat':book/'repeat','probe':book/'probe'}
fixed='f7d645b86785cb84a8fd38a8510360fb8e7b087f'
oracle='XsjFwUPiLofddX5cWFHW35GCbXcSu1BCUGfxoQAQjeL'
usdc='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
key=re.compile(r'^[1-9A-HJ-NP-Za-km-z]{32,44}$')
rawpat=re.compile(r'^(?:0|[1-9]\d*)$')
def get(p):return json.loads(p.read_bytes())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def time(s):return D.datetime.fromisoformat(s.replace('Z','+00:00'))
def iso(s):return time(s).astimezone(D.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def msec(s):return int(round(time(s).timestamp()*1000))
def size(s,n):
 a,sep,b=s.partition('.')
 if not a.isdigit() or (sep and not b.isdigit()) or len(b.rstrip('0'))>n:return None
 return str(int(a+b[:n].ljust(n,'0')))
seen=C.Counter(); raw_quotes=[]; last_path={}
for label,d in groups.items():
 for p in sorted(d.rglob('*.json')):
  x=get(p)
  if not isinstance(x,dict): continue
  url=urlparse(x.get('url') or '')
  if url.hostname not in {'api.jup.ag','lite-api.jup.ag'} or url.path!='/swap/v2/order':continue
  seen['attempted']+=1
  dta=x.get('data')
  if not isinstance(dta,dict) or not dta.get('routePlan') or x.get('http')!=200:continue
  sides=parse_qs(url.query,keep_blank_values=True)
  im,om,qty,ret=[dta.get(k) for k in ['inputMint','outputMint','inAmount','outAmount']]
  if not all(isinstance(s,str) for s in (im,om,qty,ret)) or not (key.fullmatch(im) and key.fullmatch(om) and rawpat.fullmatch(qty) and rawpat.fullmatch(ret) and int(qty)>0 and int(ret)>0): continue
  if dta.get('taker') or dta.get('transaction') or 'taker' in sides or dta.get('swapMode')!='ExactIn':continue
  if (sides.get('inputMint'),sides.get('outputMint'),sides.get('amount'))!=([im],[om],[qty]):continue
  seen['unsignedExactIn']+=1
  parts=dta['routePlan']
  if len(parts)!=1:continue
  p0=parts[0];z=p0.get('swapInfo') or {}
  pool=z.get('ammKey')
  if not (isinstance(pool,str) and key.fullmatch(pool)) or p0.get('bps')!=10000 and p0.get('percent')!=100:continue
  if (z.get('inputMint'),z.get('outputMint'),z.get('inAmount'))!=(im,om,qty):continue
  seen['addressedSingleLeg']+=1
  rp=f'{label}/{p.relative_to(d).as_posix()}'
  last_path[rp]=p
  raw_quotes.append(dict(id=rp,pool=pool,inputMint=im,outputMint=om,inputRaw=qty,outputRaw=ret,timeUtc=iso(x['end']),kind='UNSIGNED_QUOTE',routeLabel=z.get('label'),sourceSha256=digest(p)))
markets={q['pool'] for q in raw_quotes}
records=C.defaultdict(dict)
traded_sources={}
def record(src,pool,r,sig,ts,im,om,amt,ret,slot):
 if pool in markets:
  records[pool][(sig,im,om,amt,ret,iso(ts))]={'sig':sig,'pool':pool,'slot':slot,'timeUtc':iso(ts),'inputMint':im,'outputMint':om,'inputDisplay':amt,'outputDisplay':ret}
  traded_sources[src.name]=digest(src)
pos={x['symbol'] for x in get(pathlib.Path('functions/lib/position-tokens.json'))}
for p in sorted(field.glob('*.json')):
 name=p.stem
 if name.startswith('cross'):pool=name[5:]
 elif name in pos and p.with_stem(name+'p').exists():pool=get(p.with_stem(name+'p'))['data'][0]['attributes']['address']
 else:continue
 if pool not in markets:continue
 for row in get(p).get('data',[]):
  a=row['attributes'];record(p,pool,row,a['tx_hash'],a['block_timestamp'],a['from_token_address'],a['to_token_address'],str(a['from_token_amount']),str(a['to_token_amount']),a['block_number'])
for sz in ['raw','raw-rpc']:
 p=pathlib.Path('evidence/flow')/sz/'index.jsonl'
 for line in p.read_text().splitlines():
  a=json.loads(line)
  if a['pool'] in markets:
   record(p,a['pool'],a,a['sig'],a['ts'],a['from'],a['to'],a['fromAmount'],a['toAmount'],a['slot'])
seen['samePoolAndDirection']=0;seen['inside60Seconds']=0;seen['exactRawSize']=0;seen['fullyMatched']=0
facts=get(pathlib.Path('evidence/mint-facts.json')); n={k:v['decimals'] for k,v in facts.items()};n[usdc]=6
near=[]
for q in raw_quotes:
 case=[t for t in records[q['pool']].values() if (q['inputMint'],q['outputMint'])==(t['inputMint'],t['outputMint'])]
 if not case:continue
 seen['samePoolAndDirection']+=1
 def diff(t):return msec(t['timeUtc'])-msec(q['timeUtc'])
 within=[t for t in case if 0<=diff(t)<=60000]
 sizes=[t for t in case if q['inputMint'] in n and size(t['inputDisplay'],n[q['inputMint']])==q['inputRaw']]
 seen['inside60Seconds']+=bool(within)
 seen['exactRawSize']+=bool(sizes)
 seen['fullyMatched']+=any(t in within for t in sizes)
 t=min(case,key=lambda t:abs(diff(t)))
 near.append({'quote':q,'trade':t,'nearestOffsetMs':diff(t),'sameMarketRecords':len(case),'withinWindowRecords':len(within),'exactSizeRecords':len(sizes)})
assert seen['fullyMatched']==0,'A potential pair exists; require finalized pool transfer verification before classifying it.'
sample=min(near,key=lambda x:abs(x['nearestOffsetMs']))
q,t=sample['quote'],sample['trade']
f=field/(t['sig']+'.json');complete=get(f)['result']
assert msec(t['timeUtc'])==complete['blockTime']*1000 and complete['meta']['err'] is None and complete['slot']==t['slot']
assert t['sig'] in complete['transaction']['signatures']
acc=complete['transaction']['message']['accountKeys']; ai=next(i for i,v in enumerate(acc) if v['pubkey']==q['pool'])
assert any(ai==i and v['writable'] for i,v in enumerate(acc))
pre={x['accountIndex']:x for x in complete['meta']['preTokenBalances']}
post={x['accountIndex']:x for x in complete['meta']['postTokenBalances']}
amounts={q['inputMint']:size(t['inputDisplay'],n[q['inputMint']]),q['outputMint']:size(t['outputDisplay'],n[q['outputMint']])}
vaults=[]
for mint,sign in [(q['inputMint'],1),(q['outputMint'],-1)]:
 cand=[(i,a) for i,a in pre.items() if a['mint']==mint and i in post and post[i]['mint']==mint and int(post[i]['uiTokenAmount']['amount'])-int(a['uiTokenAmount']['amount'])==sign*int(amounts[mint])]
 assert len(cand)==1,cand
 i,a=cand[0]
 vaults.append({'account':acc[i]['pubkey'],'accountIndex':i,'mint':mint,'beforeRaw':a['uiTokenAmount']['amount'],'afterRaw':post[i]['uiTokenAmount']['amount'],'deltaRaw':str(sign*int(amounts[mint]))})
pool_and_vaults={q['pool'],*[v['account'] for v in vaults]}
program='CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK'
frames=[x for v in complete['meta']['innerInstructions'] for x in v['instructions'] if x.get('programId')==program and pool_and_vaults <= set(x.get('accounts',[]))]
assert len(frames)==1, 'The Raydium pool and both token vaults must be used by one executed instruction.'
sample['trade'].update(poolProgram=program,kind='OBSERVED_FINALIZED_TRADE',inputRaw=amounts[q['inputMint']],outputRaw=amounts[q['outputMint']],sourceSha256=digest(f),poolVaultBalanceChanges=vaults,explorerUrl='https://explorer.solana.com/tx/'+t['sig'])
assert q['inputMint']==oracle and q['outputMint']==usdc
out.write_text(json.dumps({'version':'access-quote-comparability-v1','baseline':fixed,'matchPolicy':{'maxMillisecondsAfterQuote':60000,'clock':'response received UTC; finalized Solana blockTime','amount':'exact raw input amount in base units','side':'same ordered input/output mints','pool':'one explicit route address equal to observed pool','status':'unsigned exact-input quote versus finalized public transaction; no presumed link to taker'},'coverage':dict(seen),'samePoolAndDirectionCases':near,'nearestVerified':sample,'archive':{'quoteScope':'four saved local archive folders, Dec 12–13 UTC; original request and response bodies not served','tradeScope':'saved public trade projections relevant to recovered route addresses; not exhaustive history','tradeFiles':traded_sources,'dataBasis':'archived original Jupiter captures, saved trade feed and finalized public Solana receipt'},'sources':{'jupiter':'https://developers.jup.ag/docs/api-reference/swap/order','solana':'https://solana.com/developers/docs/rpc/http/gettransaction','coingecko':'https://docs.coingecko.com/reference/pool-trades-contract-address'},'scopeNote':'No order was signed or submitted. Without an eligible match, report no execution gap, not zero slippage.'},indent=2,sort_keys=True)+'\n')
print(dict(seen),q['timeUtc'],t['timeUtc'],q['inputRaw'],sample['trade']['inputRaw'])
