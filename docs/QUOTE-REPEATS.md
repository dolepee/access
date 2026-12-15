# How much would a second quote change the story?

For the same 1,000 USDC ticket and Airbnb xStock mint, two rounds quoted **0.000013 USDC** back. The third quoted **993.755422 USDC**. All three returned quotes in both directions. No trade took place.

The first two quotes already differed from the third on the purchase leg. They quoted 60,374 raw token units versus 530,229,221 in round three. Each reverse quote used that round’s quoted token quantity. This comparison holds the starting USDC amount fixed, not the number of tokens offered for sale.

| Round | Buy route | Reverse route | USDC quoted back | Share of input |
| :--- | :--- | :--- | ---: | ---: |
| 1 | Manifest | Manifest | 0.000013 | 0.00% |
| 2 | Manifest | Manifest | 0.000013 | 0.00% |
| 3 | JupiterZ | JupiterZ | 993.755422 | 99.38% |

**0.00% is rounded.** The reverse quote returned 13 millionths of a USDC in each of the first two rounds. Use the raw reverse output divided by the initial ticket in millionths of USDC. Round only the final percentage.

## What the other quotes showed

The [repeat check](../evidence/panel-requote-dead.json) deliberately revisited two unusual cases, Airbnb and Amgen. Each had two mints, two tickets of 100 and 1,000 USDC, and three rounds. Of the 12 xStock observations, six quoted back less than 95% of the starting amount. All six included Manifest on at least one leg. All 12 Ondo comparisons quoted back more than 99%.

The archive has one run timestamp, 14 December 2026 at 16:10:16 UTC, not individual quote times. Round numbers establish order, not the elapsed time or duration of a price. Route labels do not explain the difference. These selected observations cannot rank issuers or show what anyone would have received in a trade.

The [released Monday panel](../evidence/panel-monday.json) covered 12 other companies. It recorded quotes in both directions for 48 of 48 tickets. Do not combine the two samples.

## Replay without a key

From the repository root:

```sh
node scripts/verify-quote-repeats.mjs
```

The verifier checks the saved files, recomputes all 24 percentages from integer amounts, and prints both route labels for every row. It makes no network requests. The [original collection code](../scripts/requote-dead.mjs) documents the Jupiter V2 requests. Running the collector would request new quotes and overwrite the archive.
