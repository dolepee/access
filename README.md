# Access

**Where did the buys go?** In a Solana TSLAx pool, observed buy volume rose 30× between two hours on 14 December. The share matching a second swap in the same transaction fell from 3.15% to 0.0008%. [Inspect the two hours](https://access.dolepee.com/flow/#monday) or [compare the issuer quotes](https://access.dolepee.com/compare/).

On Sunday, 13 December, a small TSLAx sample linked 8 of 9 buys to a second swap over an hour and 27 of 125 over 8½ hours. Those buys accounted for 99.95% and 15.94% of sampled USDC input. The HP subset alone represents 5.39% across the wider window. Unresolved trades stay in the denominator.

[Check a pool](https://access.dolepee.com/flow/check/) · [Inspect the eight HP matches](https://access.dolepee.com/flow/) · [Method](FLOW.md) · [Pre-registered definitions](docs/PREREGISTRATION-AMENDMENT-2.md)

Access also compares round-trip quotes by issuer. We observe public transactions and request quotes. Access signs and executes nothing.

## Run it without a key

```bash
git clone -b release/route-evidence https://github.com/dolepee/access && cd access
node scripts/build-pages.mjs   # writes the static site to web/
node scripts/verify-routes.mjs  # replay 125 buys and reject mismatched evidence
node scripts/audit.mjs         # checks the published numbers against the evidence
```

No API key is needed for that: every number the site shows comes from evidence committed alongside it, and the audit fails if a page and its evidence disagree. The interactive check at `/flow/check/` runs in the browser against public endpoints, so it needs no key either.

## How the quotes changed over the weekend

A 1,000 USDC round trip through Oracle xStock quoted **891.82 USDC back on Saturday morning and 995.73 USDC on Monday afternoon**. Between those observations, Saturday’s repeat quote fell to 0.17% of the starting amount. Both legs still quoted. The later recovery shows why a single observation cannot tell us what a holder will get on another day.

Access requests a buy quote from Jupiter, then uses the exact token amount quoted as input for a sale of **the same mint** back to USDC. We repeat the test independently for each issuer. The percentages below show the quoted USDC back as a share of the starting 1,000 USDC. All times are UTC in December 2026.

| xStock | [Sat 12, 11:40](evidence/panel-saturday.json) | [Sat 12, 14:32](evidence/requote.json) | [Mon 14, 14:47](evidence/requote-monday.json) | [Mon 14, 16:55](evidence/panel-monday.json) |
|---|---:|---:|---:|---:|
| Oracle | 89.182% | 0.17% | 99.57% | 99.573% |
| Abbott | 1.254% | 1.25% | 99.40% | 99.394% |
| Accenture | 7.497% | 7.50% | 7.41% | 99.416% |

Accenture also changed sharply **within Monday**. Its 14:47 repeat quote returned 7.41%, while the 16:55 panel quoted 99.416%. These observations alone cannot isolate the effects of market hours, available liquidity or the route selected.

[Compare all 48 observations](https://access.dolepee.com/compare/) across 12 companies, two issuers and two sizes. The comparison uses the first and last columns above for the 1,000 USDC xStocks rows. Across the full panel, 37 comparisons changed, nine were classified as unchanged, and both Netflix Ondo sizes gained two-way quotes.

### Quoted USDC back from 1,000 USDC

These six examples use the full panels from Saturday at 11:40 UTC and Monday at 16:55 UTC.

| Company | Saturday xStocks | Saturday Ondo | Monday xStocks | Monday Ondo |
|---|---:|---:|---:|---:|
| Tesla | 998.27 | 995.48 | 998.01 | 996.53 |
| Amazon | 997.16 | 995.49 | 996.39 | 996.41 |
| AMD | 982.93 | 995.49 | 996.39 | 996.72 |
| Oracle | 891.82 | 995.49 | 995.73 | 996.41 |
| Accenture | 74.97 | 957.64 | 994.16 | 996.41 |
| Abbott | 12.54 | 982.69 | 993.94 | 996.41 |

### How much did size matter?

In [Saturday’s capacity test](evidence/capacity.json), 11 of 12 Ondo mints and 7 of 12 xStocks mints met the 95% threshold at 10,000 USDC. Monday’s matched panel tested 100 and 1,000 USDC. It does not establish whether the 10,000 USDC quotes recovered.

