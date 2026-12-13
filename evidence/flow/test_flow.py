import copy,unittest
from replay import *
d=json.loads((root/'sample.json').read_text())
class Checks(unittest.TestCase):
 def test_tampering(self):
  for row in d['observations']:
   if not row['paired'] or row['event']['kind']!='buy':continue
   for field in ['qty','slot','hp','account']:
    r=copy.deepcopy(row)
    if field=='qty':r['legs'][1][2]=str(int(r['legs'][1][2])+1)
    if field=='slot':r['paired']['block_number']+=1
    if field=='hp':r['paired']['to_token_amount']='0'
    if field=='account':r['legs'][1][0]=r['legs'][0][0]
    with self.assertRaises(AssertionError):investigate(r,d['pools']['tslax'])
 def test_totals(self):
  rows=replay()
  self.assertEqual(collections.Counter(r['state'] for r in rows),{'Matched':60,'Mixed':1,'One way':39,'Unresolved':24})
  self.assertEqual(sum(r['usdc']for r in rows if r.get('proof')),1229491229)
if __name__=='__main__':unittest.main()
