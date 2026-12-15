# Access

**Long Tail: Analytics, Data & Media** · [Open Access](https://access.dolepee.com/)

**Does a buy in a tokenised stock pool mean someone kept the token?** Access helps a market writer check that claim on Solana, inspect the transaction and share a finding a reader can reproduce.

In one AAPLx / USDC pool on 14 December 2026, **all 12 buys recorded in the 10:30 to 11:30 UTC study window** matched a second swap in the same transaction. The next swaps paid out five distinct mints, all named *Hotd0g*. The feed recorded 1,532.382620 USDC of buy input. Reporting that figure as new demand for Apple would confuse a trading route with a buyer’s intent. This was an exploratory case, not a market estimate.

[Inspect the largest buy](https://access.dolepee.com/claim/?snapshot=apple-v1-9703618e7cd1349ca891c8b9&scope=aaplx&window=A&receipt=aaplx-A-372#transactions) · [Test the later hour](https://access.dolepee.com/claim/?snapshot=apple-v1-9703618e7cd1349ca891c8b9&scope=aaplx&window=B&receipt=aaplx-B-1509&threshold=2) · [Compare issuer quotes](https://access.dolepee.com/compare/)

Data provided by [CoinGecko](https://www.coingecko.com/). Pool trades: [GeckoTerminal](https://www.geckoterminal.com/). Transfer evidence: finalized Solana transactions. Quotes: Jupiter. Access never signs or executes a trade.

**Built from 1 December 2026 for Long Tail:** the Solana mint and pool survey, transaction tracing, Claim Checker with linked receipts, and issuer quote comparisons.

## Run it without a key

Use Git, Node.js 22.13 or newer and a shell with `grep` (macOS, Linux or WSL). Python 3.9 or newer serves the site. No package install, wallet, account or `.env` is needed.

```bash
git clone --branch release/route-evidence https://github.com/dolepee/access
cd access
node scripts/verify-offline.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

The verifier checks the committed site and saved evidence. It prints each command and stops on failure. It does not regenerate `web/`, request new data or write to the archive. Only serve the site after the checks pass.

1. Open [Access locally](http://127.0.0.1:8080/) and choose **Open the exact receipt** on [the 514.524615 USDC buy](http://127.0.0.1:8080/claim/?snapshot=apple-v1-9703618e7cd1349ca891c8b9&scope=aaplx&window=A&receipt=aaplx-A-372#transactions). Of 150,470,708 raw AAPLx units received, 149,764,796 entered the next vault and 705,912 went elsewhere.
2. From the receipt, choose **Continue to the later Apple hour and check 2%** to open [the same saved study](http://127.0.0.1:8080/claim/?snapshot=apple-v1-9703618e7cd1349ca891c8b9&scope=aaplx&window=B&receipt=aaplx-B-1509&threshold=2). None of the 47 recorded later buys had a confirmed onward swap; one remained unresolved. It accounts for 269.053411 of 6,793.459768 USDC. The evidence leaves 2% open. Change the threshold to 5% and check again. Even counting the unresolved buy as a match gives only **3.9605%**.
3. Copy the finding or download the JSON. Reopen the link to restore the study, pool selection, window, threshold and receipt. A local link works on your machine. Use the [hosted checker](https://access.dolepee.com/claim/) to share outside it.

The three saved studies work offline after cloning. External explorers and live pool checks need internet access. The static server does not run the hosted quote functions. [The environment template](.env.example) is for new captures only. Keep credentials outside the site and never commit a populated file.

<details>
<summary>Individual checks and optional rebuild</summary>

The wrapper runs these checks from the repository root. The provider safety check uses temporary files and mock responses.

```bash
node scripts/verify-routes.mjs
node claim-evidence/verify-monday-coverage.mjs .
node claim-evidence/verify-apple-one-hour.mjs .
node scripts/verify-claim-check.mjs
node scripts/verify-claim-workbench.mjs
node scripts/verify-access.mjs
node scripts/verify-oracle-research.mjs
node scripts/verify-position.mjs
node scripts/verify-provider-safety.mjs
node claim-evidence/verify-scale-config.mjs .
node scripts/verify-scaled-display.mjs
node scripts/verify-existing-accuracy.mjs
node scripts/verify-immutable-assets.mjs
node scripts/crosscheck.mjs
node scripts/audit.mjs
node scripts/verify-quote-repeats.mjs
```

The audit also runs `node scripts/verify.mjs`, `node scripts/adversarial.mjs`, `node scripts/htmlcheck.mjs` and `node scripts/linkcheck.mjs`. Older checkouts without the repeat study omit its verifier. A partial study fails the wrapper.

For a fresh build, use a disposable checkout. `node scripts/build-pages.mjs` **replaces the entire web directory**. Then run `node scripts/verify-offline.mjs` again. For the separate Python tests of the Sunday sample, run `python3 -B evidence/flow/test_flow.py`.

</details>

## How Coingecko API is used

Data provided by [CoinGecko](https://www.coingecko.com/). The [Pro client](pipeline/lib.mjs) uses `https://pro-api.coingecko.com/api/v3`. The offline site reads saved results.

* **Identify the assets.** The [census](pipeline/census.mjs) filters `/coins/list?include_platform=true` by product family and Solana mint. It checks page one of `/onchain/networks/solana/tokens/{mint}/pools` for pool records and reserves. Of [1,338 candidate mints](evidence/census-saturday.json), 953 had no recorded pool. Of those, 58 still received a Jupiter buy quote for 1,000 USDC. An empty pool result cannot establish that a token is untradeable.
* **Choose what to measure.** The [Monday roster](evidence/flow/prereg-pools.json) pins one pool per mint using the saved reserve ranking. [Panel enrichment](scripts/enrich.mjs) checks up to ten pool pages and records a separate price snapshot from `/simple/token_price/solana`. The reserve and price snapshots are not measurements of liquidity or price at the time of a studied trade.
* **Check what a name hides.** [CoinGecko Pro prices](evidence/duplicate-gaps.json) from `/simple/price` power the [contract comparison](https://access.dolepee.com/duplicates/): 72 of 193 company name groups returned prices for more than one mint in the saved 14 December batch. A shared name does not establish equivalent rights, and those prices do not establish a tradable spread. [Saved holder figures](evidence/holders.json) from the [Analyst tier and higher holder endpoint](https://docs.coingecko.com/reference/top-token-holders-token-address) show address concentration for all 24 panel mints. An address is not necessarily an individual owner.
* **Define the sample.** Source: [GeckoTerminal](https://www.geckoterminal.com/). The [Sunday study](FLOW.md) used its public v2 feed. The [Monday collector](scripts/flow-capture.mjs) supports either public v2 or CoinGecko Pro `/onchain` for `/networks/solana/pools/{pool}/trades`. The [saved feed](evidence/flow/raw/index.jsonl) preserves times, amounts, signatures and pools, not the original requests. It cannot prove which host served each poll or that every trade was captured. The [standard recent trades endpoint](https://docs.coingecko.com/reference/pool-trades-contract-address) is limited to the latest 300 trades in 24 hours without the higher tier options. The [Analyst tier and higher range endpoint](https://docs.coingecko.com/reference/pool-trades-contract-address-range) retrieves an exact period with pagination. A later query would be a separate check, not proof of the original request history.

## How Solana is used

The [classifier](web-src/assets/trace.js) checks raw token amounts against finalized [Solana instructions](scripts/flow-classify.mjs). The USDC payment and stock transfer must match in one instruction frame. The full amount received must leave in a later frame of the same transaction, with a majority going to a vault whose owner pays out a third mint. A return to USDC does not count. The original projector inspected inner transfers only. No onward transfer detected does not prove retention or intent.

[Mint checks](evidence/mint-facts.json) cover the 24 panel mints, not all 1,338 candidates. A [later finalized read](claim-evidence/scale-config-reconstruction.json) reconstructs displayed token quantities for the two panels. It does not establish supply at quote time or change the raw amounts and USDC returns.

## Reproduce the headline

Divide matched USDC input by **all** observed buy input, including unresolved buys. For the upper bound, add unresolved input to the numerator. These ranges test the saved labels, not missing trades or statistical confidence. Source: [GeckoTerminal](https://www.geckoterminal.com/) and [classified Solana rows](evidence/flow/classification.json). Both windows are on 14 December 2026, with end times excluded.

| Pool and UTC window | Buys | All input (USDC) | Matched | Unresolved | Possible matched share |
|---|---:|---:|---:|---:|---:|
| AAPLx 10:30 to 11:30 | 12 | 1,532.382620 | 1,532.382620 | 0 | 100% |
| AAPLx 14:30 to 15:30 | 47 | 6,793.459768 | 0 | 269.053411 | 0% to 3.9605% |
| TSLAx 10:30 to 11:30 | 85 | 12,352.943728 | 389.669407 | 1,597.044733 | 3.1545% to 16.0829% |
| TSLAx 14:30 to 15:30 | 1,112 | 375,801.271481 | 3.015145 | 14,207.680112 | 0.0008% to 3.7814% |

**The Tesla ranges overlap.** The recorded matched share was lower in the later hour. The original labels alone cannot establish that actual routing fell. [Test the two windows](https://access.dolepee.com/claim/?snapshot=monday-v1-175db1fb63ea-5434a2-5be6744c-f332315b&scope=tslax&window=B). A [separate review of eight later buys](claim-evidence/tsla-definition-proof.json) tests other assumptions without rewriting those labels.

* **Monday scope.** TSLAx and NVDAx were primary. AAPLx and ORCLx were exploratory. The [method and amendment timeline](FLOW.md) explains why the original coverage rule cannot be independently verified. Offline checks sum amounts by saved label rather than reclassifying all 2,557 buys. A [separate Solana index](claim-evidence/monday-coverage.json) contained all 2,557 and nine more later TSLAx buys. The feed covers 99.65% by count and 99.56% by input **relative to that saved index only**.
* **Apple checks.** The [early hour review](claim-evidence/apple-one-hour-denominator.json) matched all 38 recorded swaps, including all 12 recorded buys, against the two selected vaults in 94 successfully read finalized transactions. The [later review](web/claim/snapshots/apple-v1-9703618e7cd1349ca891c8b9/apple-late-snapshot.json) reconciled 101 swaps to the saved feed, including 47 buys. These checks cover the selected pool and hours. The later Apple packet supports digest and arithmetic checks but does not include the raw scan inputs needed to rebuild the full review.
* **Sunday replay.** The [125 saved TSLAx projections](evidence/flow/routes.json) from 13 December support a full replay of the recorded rule. From 03:00 to 11:30 UTC, 27 buys matched, representing 15.94% of input. The [HP subset](https://access.dolepee.com/flow/) alone represented 5.39%. The smaller 10:30 to 11:30 sample had eight matches in nine buys, or 99.95% by input.

## Two examples, not a market estimate

Apple and Tesla each show that a recorded stock token buy can be one leg of another swap. In one Sunday TSLAx pool-hour, eight of nine recorded buys matched a subsequent swap into HP, representing 99.95% of the observed USDC input. That hour’s eight matches run from 10:57:54 to 11:05:28 UTC. In the earlier Monday AAPLx window, seven of 12 matched buys paid out the same Hotd0g mint from 11:18:13 to 11:18:21 UTC. These are examples from two pools and two dates. They do not establish a common actor, why a trade occurred, or market prevalence.

The [saved Apple instructions](claim-evidence/apple-proof.json) record 12 distinct payer owner addresses across the 12 earlier transactions, including seven distinct addresses in the cluster. Within each transaction, the USDC payer and Hotd0g recipient token accounts had the same recorded owner address. These are token account owner addresses, not counts of signers or people, and do not establish automation, motive or continued holding. The first and last observed AAPLx buys are 10:57:38 and 11:18:21 UTC in the earlier window, and 14:38:32 and 14:55:54 UTC in the later window. Those endpoints do not describe polling coverage.

## Screenshots

The desktop Apple comparison and the AAPLx case in Claim Checker at 375 px. Data provided by [CoinGecko](https://www.coingecko.com/) via [GeckoTerminal](https://www.geckoterminal.com/).

![Desktop Access homepage comparing the two fixed Apple study hours, observed time spans and matched buy input](docs/img/access-apple-windows-desktop-v2.png)

![Phone view of the AAPLx case showing the saved time window and matched inputs](docs/img/access-current-mobile.jpg)

## How the quotes changed over the weekend

At a starting amount of 1,000 USDC, Oracle xStock quoted **891.82 USDC back on Saturday morning and 995.73 USDC on Monday afternoon**. Saturday’s repeat quoted only 0.17% back. Both legs still quoted. [Audit Oracle](http://127.0.0.1:8080/research/) to change the reporting threshold and inspect why a real trade in the same pool cannot verify execution at the quoted terms.

Access asks Jupiter for a buy quote and quotes the exact resulting token quantity back to USDC through the same mint. These are unsigned quotes, not proceeds. The two full panels use the same 12 companies. The released Saturday roster was pinned afterwards, not before the earlier exploratory runs. In the table, the middle columns are separate checks at 1,000 USDC only.

The percentages below are quoted USDC back as a share of the starting 1,000 USDC. Times identify the runs in UTC in December 2026, not simultaneous requests for every mint.

| xStock | [Sat 12, 11:40](evidence/panel-saturday.json) | [Sat 12, 14:32](evidence/requote.json) | [Mon 14, 14:47](evidence/requote-monday.json) | [Mon 14, 16:55](evidence/panel-monday.json) |
|---|---:|---:|---:|---:|
| Oracle | 89.182% | 0.17% | 99.57% | 99.573% |
| Abbott | 1.254% | 1.25% | 99.40% | 99.394% |
| Accenture | 7.497% | 7.50% | 7.41% | 99.416% |

Accenture also changed sharply **within Monday**. Its repeat quoted 7.41% and the later panel quoted 99.416%. These observations cannot isolate the effects of market hours, available liquidity or the route selected.

[Compare all 48 pairs](https://access.dolepee.com/compare/) across 12 companies, two issuers and two sizes. Only the first and last columns above belong to this comparison. The [saved results](evidence/comparison.json) label 37 pairs changed and nine unchanged. Both Netflix Ondo sizes gained quotes in both directions.

### A separate repeat study

The [Airbnb and Amgen quote study][repeats] covers two other companies, not part of the 12 above. For the same Airbnb xStock mint and starting 1,000 USDC, two rounds quoted 0.000013 USDC back and a third quoted 993.755422 USDC. The buy legs already differed: 60,374 versus 530,229,221 raw token units. Each reverse quote used its own round’s amount. The route names alone cannot explain the gap.

[repeats]: docs/QUOTE-REPEATS.md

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
