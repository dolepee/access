# Access

**Where did the buys go?** In a Solana TSLAx pool, observed buy volume rose 30× between two hours on 14 December. The share matching a second swap to a third mint in the same transaction fell from 3.15% to 0.0008%. Another 3.78% of opening-hour volume remained unresolved, enough to outweigh that change. [Inspect the two hours](https://access.dolepee.com/flow/#monday) or [compare the issuer quotes](https://access.dolepee.com/compare/).

On Sunday, 13 December, a small TSLAx sample linked 8 of 9 buys to a second swap over an hour and 27 of 125 in the 03:00 to 11:30 UTC window (observed buys from 03:12:21 to 11:05:28). Those buys accounted for 99.95% and 15.94% of sampled USDC input. The HP subset alone represents 5.39% across the wider window. Unresolved trades stay in the denominator.

[Check a pool](https://access.dolepee.com/flow/check/) · [Inspect the eight HP matches](https://access.dolepee.com/flow/) · [Method](FLOW.md) · [Pre-registered definitions](docs/PREREGISTRATION-AMENDMENT-2.md)

Access also compares round-trip quotes by issuer. We observe public transactions and request quotes. Access signs and executes nothing.

## Run it without a key

Use a clean folder with Git, Node.js 22 or newer and Python 3. No package install is required.

```bash
git clone -b release/route-evidence https://github.com/dolepee/access && cd access
node scripts/build-pages.mjs   # writes the static site to web/
node scripts/verify-routes.mjs  # replay 125 buys and reject mismatched evidence
node scripts/audit.mjs         # structural and selected consistency checks
node scripts/verify-access.mjs # verify the Monday totals, screen states and README
node scripts/verify-claim-check.mjs
node scripts/verify-claim-workbench.mjs
node scripts/verify-immutable-assets.mjs
node scripts/verify-provider-safety.mjs
node scripts/verify-scaled-display.mjs
node scripts/verify-oracle-research.mjs
node claim-evidence/verify-monday-coverage.mjs .
node claim-evidence/verify-apple-one-hour.mjs .
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

Open [the local site](http://127.0.0.1:8080/), then [Claim Checker](http://127.0.0.1:8080/claim/) or [recorded buys](http://127.0.0.1:8080/flow/check/). The recorded examples work without API keys. Checking a pool live requires internet access to GeckoTerminal and Solana RPC. For live issuer refreshes use [the hosted app](https://access.dolepee.com/): a static Python server does not run Cloudflare Pages Functions. The [environment template](.env.example) is for **new** pipeline captures only. Do not put secrets in the site or commit a populated environment file.

The study picker includes the exact Monday record, the saved Sunday Tesla instructions, and a separate retrospective check of two Apple pool-hours. Enter a minimum percentage of observed buy input and the checker reports whether the scoped evidence supports the claim. A copied link pins the study, window, threshold and optional receipt. An unverified snapshot does not silently fall back to new data. These are bounded saved studies, not arbitrary mint history or full market coverage. The later Apple packet can be inspected and checked against its digest and arithmetic; it does not include the raw scan inputs to rebuild the complete review.

## How Coingecko API is used

[Data provided by CoinGecko](https://www.coingecko.com/). The [census](pipeline/census.mjs) uses `/coins/list?include_platform=true` to identify tokenised products and their Solana mint addresses. CoinGecko onchain token pools establish the candidate markets. [Enrichment](scripts/enrich.mjs) records pool reserves and a separate token price snapshot. We don’t show a quote premium against that later price, whose unit basis is not established. For a pool, [GeckoTerminal](https://www.geckoterminal.com/) trade records define the observed buys, including their time, amounts and signature. Those records supply the denominator, not a claim of complete coverage. Jupiter supplies the separate issuer quotes.

## How Solana is used

[The classifier](web-src/assets/trace.js) compares a buy with finalized Solana instructions. It checks exact pool transfers and a later instruction in the same transaction. A match describes movement of the token, not the buyer's intent. [Mint facts](evidence/mint-facts.json) include authorities and Token 2022 extensions for the 24 panel mints. Nonpanel mints do not have the same control checks. The [display-unit reconstruction](claim-evidence/scale-config-reconstruction.json) uses archive-matching multiplier settings from a later finalized read for the two recorded quote panels. Quote-time supply is unknown. Raw quantities and recorded USDC returns are unchanged. No wallet or signature is required.

## Reproduce the headline

On the [recorded checker](https://access.dolepee.com/flow/check/?pool=tslax&window=B), compare the Monday windows. Divide USDC input in matches by input in **all** recorded buys. The opening hour is 3.015145 of 375,801.271481 USDC. Another 14,207.680112 USDC is unresolved. The matched share fell, but unresolved volume alone could outweigh the difference. This cannot establish a fall in actual routing or investor demand.

Use the classified rows rather than the old summary’s rounded percentage. The [feed extract](evidence/flow/raw/index.jsonl) and [classified rows](evidence/flow/classification.json) support independent arithmetic. A [separate RPC count](evidence/flow/raw-rpc/index.jsonl) found nine additional TSLAx buys. The headline is for the feed only. The [saved index cross-check](claim-evidence/monday-coverage.json) joins all 2,557 feed buys to 2,566 saved Solana RPC buys, 99.65% by count and 99.56% by input volume relative to that index only. An independent scan of the [one early Apple pool-hour](claim-evidence/apple-one-hour-denominator.json) read 94 successful finalized transactions and reconciled all 38 saved pair trades, including 12 buys. Neither result establishes complete four-pool coverage. The Sunday command replays 125 saved transfer projections. Monday totals are recalculated from recorded labels, **not** an offline verification of every Monday instruction. The strict match rule requires a later swap to a third mint, not a return to USDC. The legacy projector checked inner transfers only. Negative labels mean no onward transfer detected in the instructions checked. The sensitivity ranges are conditional on the labels, not bounds on all routes or trading activity. [Route definitions](FLOW.md) and [recorded issuer comparisons](evidence/comparison.json) are separate.

## Screenshots

The Access homepage on desktop and the AAPLx case in Claim Checker at 375 px. The case replays selected finalized receipts, not live trading or a simulated transaction.

![Desktop Access homepage with links to the recorded Apple study and Claim Checker](docs/img/access-current-desktop.jpg)

![Phone view of the AAPLx case showing the saved time window and matched inputs](docs/img/access-current-mobile.jpg)

## How the quotes changed over the weekend

A 1,000 USDC round trip through Oracle xStock quoted **891.82 USDC back on Saturday morning and 995.73 USDC on Monday afternoon**. Between those observations, Saturday’s repeat quote fell to 0.17% of the starting amount. Both legs still quoted. The later quotes show why no durable recovery or actual proceeds can be inferred from one observation. Open the [local Oracle Quote Audit](http://127.0.0.1:8080/research/) to verify the reported observations, try a reporting threshold, and inspect why the saved trade is not comparable.

The released Saturday roster was subsequently pinned and matched on Monday. The two earlier exploratory Saturday quote runs had a different roster, so this is not a claim that the paired roster was locked before those runs. Access requests a buy quote from Jupiter, then uses the exact token amount quoted as input for a sale of **the same mint** back to USDC. We repeat the test independently for each issuer. The percentages below show the quoted USDC back as a share of the starting 1,000 USDC. All times are UTC in December 2026.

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

