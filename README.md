# Access

**Where did the buys go?** Access follows Solana token transfers after a USDC pool buy. The recorded TSLAx example links 8 of 9 buys to a second swap over an hour and 27 of 125 over 8½ hours. Those buys account for 99.95% and 15.94% of sampled USDC input. The HP subset alone represents 5.39% across the wider window. Unresolved trades stay in the denominator.

[Check a pool](https://access.dolepee.com/flow/check/) · [Inspect the eight HP matches](https://access.dolepee.com/flow/) · [Method](FLOW.md)

Access also compares round-trip quotes by issuer. We observe public transactions and request quotes. Access signs and executes nothing.

## Run it without a key

```bash
git clone -b release/route-evidence https://github.com/dolepee/access && cd access
node scripts/build-pages.mjs   # writes the static site to web/
node scripts/verify-routes.mjs  # replay 125 buys and reject mismatched evidence
node scripts/audit.mjs         # checks the published numbers against the evidence
```

No API key is needed for that: every number the site shows comes from evidence committed alongside it, and the audit fails if a page and its evidence disagree. The interactive check at `/flow/check/` runs in the browser against public endpoints, so it needs no key either.

## The finding

At 10 USDC, no company's two issuers differ by more than five points. At 1,000 they diverge, and at 10,000 the split is stark:

- **11 of 12 Ondo books absorbed 10,000 USDC and still returned 95%+**
- **7 of 12 xStocks books did**
- Abbott, Accenture and Oracle collapse above 100 USDC on xStocks while their Ondo twins still take 10,000

So the difference between issuers is mostly **capacity**, not issuer quality — and thin books do not merely cost more, they stop quoting: re-quoting three hours later, Oracle xStocks had gone from 89.18% to 0.17%.

## The question

If two issuers list the same company, how much can a holder of either representation still exit at — and does that change when you change the size or the router? Each row is a round trip inside one issuer's mint: buy it, pass the exact output into the exit quote, at the same size. The comparison is across issuers, not a swap between them.

Saturday 12 December 2026, 1,000 USDC in, quoted back:

| Company | xStocks | Ondo |
|---|---|---|
| Tesla | 998.27 | 995.48 |
| Amazon | 997.16 | 995.49 |
| AMD | 982.93 | 995.49 |
| Oracle | 891.82 | 995.49 |
| Accenture | 74.97 | 957.64 |
| Abbott | 12.54 | 982.69 |

Same company, same chain, same minute. The majors return almost everything on both issuers; the tail does not.

## How CoinGecko is used

- **Identity and grouping** — the RWA id list and token mappings decide which mints represent which company, so the study compares like with like, and so the site can say which 193 companies trade as more than one contract.
- **Reference price** — `/simple/token_price/solana`, converted to a unit price using the mint's decimals and its Token-2022 multiplier, and compared against the quoted acquisition price. No reference, no premium: it is left blank rather than guessed.
- **Pool observations** — pool count and deepest reserve per mint, shown beside a result so a thin pool is visible rather than asserted.
- **Attribution** — "Data by CoinGecko API" wherever its data appears.

Remove CoinGecko and the product cannot group mints by company, cannot value a quote against a reference, and cannot tell you which companies repeat across issuers. The comparison is the product.

## What this adds to the Builder Kit recipe

The official `rwa-analytics` recipe in the Long Tail Builder Kit browses issuers and venues and shows data about them. Access is not that with a new skin; the following did not exist in it:

- **A round trip, not a quote.** Buy at issuer A, pass the exact output into an exit at issuer B, at a fixed size, with the router as the variable.
- **Capacity.** The largest ticket at which the round trip still returns 95%, measured at 10, 100, 1,000, 10,000, 30,000 and 100,000 USDC.
- **Routing as a controlled test.** The same Ondo request with JupiterZ excluded, then repeated with defaults, each attempt recorded with the provider's own error text.
- **Stability.** A re-quote of every row hours later, published beside the original.
- **Onchain exit controls.** Permanent delegate, transfer hook, pause state and scaled-UI multiplier read from each mint's Token-2022 extensions, and issuer identity confirmed by mint-authority cluster.
- **An audit.** `scripts/audit.mjs` fails the build when a headline number drifts from the committed evidence, when structure or links break, or when a secret appears in the tree.

CoinGecko supplies identity, grouping, pool depth and the reference price; Jupiter supplies the quotes; Solana RPC supplies the token facts.

## How Solana is used

Onchain reads only; no wallet, no signing, no contracts:

- `getTokenSupply` — decimals and supply. Zero-supply mints are their own state.
- `getAccountInfo` — mint owner (SPL Token versus Token-2022), mint and freeze authority, permanent delegate, transfer hook, pausable extension, scaled-UI multiplier.
- **Issuer identity** — the panel's 24 mints fall into two mint-authority clusters of twelve, one per issuer. CoinGecko says which company a mint represents; the chain confirms which issuer issued it.
- Jupiter V2 `order` — both legs, no taker, exact raw output passed back to the exit quote.
- Jupiter V1 `quote` — diagnostic only. A V1 failure is never evidence that a route is absent.

## Method

1. Universe: CoinGecko coin list, Solana mints, RWA families — 1,338 mints.
2. Matched panel: companies with both an xStocks and an Ondo mint. The committed run uses a fixed list of twelve recognisable names, frozen before quoting; `pipeline/panel.mjs` defaults to the first twelve alphabetically, and `PANEL_LIST` overrides it. The roster and parameters are frozen in `evidence/panel-saturday.json`.
3. Buy at 100 and 1,000 USDC on Jupiter V2, then feed the exact `outAmount` into the exit quote.
4. Repeat every Ondo buy with `excludeRouters=jupiterz`, then repeat the default, and record what the endpoint said each time.
5. Return = exit USDC ÷ initial USDC. Missing exit is unknown, never zero.
6. Flag a buy whose output exceeds observed supply and exclude it from headline counts.
7. Capacity: repeat the round trip at 10, 100, 1,000 and 10,000 USDC and record the largest ticket still returning 95%.
7. Freeze roster, parameters, per-leg timestamps, denominators, exclusions and provider errors.

## States

| State | Meaning |
|---|---|
| `TWO_WAY` | both legs quoted; a return exists |
| `BUY_ONLY` | a buy quoted, no exit leg measured (outside the panel) |
| `NO_BUY_QUOTE` | no buy quote returned |
| `ZERO_SUPPLY` | the mint exists with zero supply |
| `NO_ROUTE` | both V1 and V2 returned an explicit no-route response |
| `UNKNOWN_MARKET_HOURS` | provider said trading is unavailable outside market hours |
| `UNKNOWN_NO_MAKER` | provider said no market maker quoted the swap |
| `UNKNOWN_NO_QUOTE_RETURNED` | provider returned no quote and no reason |
| `UNKNOWN_RATE_LIMIT` | provider rate limit |

Issuer access (dex versus issuer platform) is **not** classified in this release: issuer catalogues were not consulted, so the site never claims an asset requires KYC.

## Screenshots

`docs/img/01-home.png`, `02-study.png`, `03-company.png`, `04-board.png`, `05-evidence.png`, `06-size.png`, `07-method.png` — home, the study with the re-quote column, Abbott at 1,000 USDC, the asset directory, provenance, the position sizer, and the method.

## Check one number yourself

```bash
node pipeline/check.mjs abbott 1000
```

Prints the buy quote, the exit quote, both routes, and the recorded value it is being compared against. Abbott at 1,000 USDC returns 12.54 USDC on xStocks and 982.69 on Ondo; the command re-runs it live and says so if it has moved.

## The tool, not just the study

The pool checker samples up to 20 recent USDC buys and traces the transfers in finalized transactions. Missing or mixed paths remain unresolved.

`/size/` takes a company and a ticket and returns every representation's exit, the best mint to hold, and the gap between them. It reads the same committed evidence; nothing is interpolated, and a size we did not test says so.

## Eligibility

Every commit in this repository is dated 12 December 2026 or later, and nothing here reuses pre-1 December code: the pipeline, the panel design, the capacity method and the site were all built after the hackathon opened. The official Builder Kit recipe is named in the README only to state what this adds to it, not as a base.

## One finding, two assumptions

The routed share depends on what the rule demands of a routed buy, so both answers are published:

| Rule | Routed volume | Routed | Retained | Unresolved |
|---|---:|---:|---:|---:|
| Strict transfer matching (published) | 15.94% | 27 | 82 | 16 |
| Multi-hop matching, one raw unit of dust tolerance | 20.55% | 29 | 82 | 14 |
| HP-specific routing | 5.39% | — | — | — |

`node scripts/sensitivity.mjs` recomputes the table from `evidence/flow/routes.json`, the stored projections of the same 125 buys, without touching the network. The published figure is the strict one; the second row exists so the dependence on the assumption is visible rather than argued about.

"Retained" is a fact about a transaction — the buyer still held the stock at the end of it — and not a claim about intent. A retained buy may be sold a minute later in another transaction, which this method does not follow.

## Reproduce

```bash
cp .env.example .env            # COINGECKO_API_KEY, optional SOLANA_RPC
node pipeline/census.mjs        # evidence/census-<label>.json (+ raw jsonl)
node pipeline/panel.mjs         # evidence/panel-<label>.json
node scripts/enrich.mjs         # evidence/mint-facts.json — RPC facts, pools, prices
node scripts/build-pages.mjs    # web/ — one page per company and per mint
node scripts/verify.mjs         # fails if a headline number drifts from the evidence
node scripts/adversarial.mjs    # duplicate mints, zero supply, above-supply buys, KYC claims
node scripts/linkcheck.mjs      # internal links
node scripts/htmlcheck.mjs      # one h1, lang, title, description, unique ids
```

Defaults: census label `saturday`, panel 12 companies. Override with `RUN_LABEL`, `PANEL_LIST`, `PANEL_SIZE`, and `LIMIT` for a census smoke test.

## Caveats

- Saturday, outside US market hours: Ondo instruments run a 24/5 schedule, so weekday availability differs. The identical panel re-runs Monday at 14:45 UTC and is published beside this one.
- Two sequential quotes cannot measure how a real first leg would move the market, network fees, or eligibility.
- A quote is not an execution.
- Distinct issuers may share a router, so an "issuer" difference can be a routing difference.
- Pause state is a point-in-time read from the mint's extension, not a subscription.

## Site

Generated, not hand-written. `node scripts/build-pages.mjs` emits the whole thing:

- `/` headline for a reader-chosen size and threshold, return distribution, issuer-gap table
- `/study/` the dated finding, permalinkable
- `/compare/` Saturday against Monday — empty until the US open, and says so
- `/board/` all 1,338 mints, filters for issuer, type and state, 50 rows a page
- `/c/<company>/` every representation of one company, both ticket sizes, `?size=` in the URL
- `/a/<mint>/` for the 24 panel mints only: supply, decimals, program, multiplier, pause, both routes, premium, live refresh
- `/method/` what was measured, what was recorded but unused, what this is not
- `/evidence/` state counts, reasons for missing quotes, issuer clusters, file list, rebuild commands
- `/duplicates/` 193 companies that trade as more than one contract

Assets live in `web-src/assets/`. `functions/api/asset.js` is the only server-side code: a Cloudflare Pages Function for `GET /api/asset?mint=…&size=100|1000`, using Jupiter and public Solana RPC, cached five minutes, returning provider reasons rather than guessing.

Deploy: output directory `web`, functions from `functions/`, no runtime secret required. Keep the CoinGecko API key in the offline data pipeline only.

## Licence and data

Code is provided for the Long Tail submission. CoinGecko data is used under the hackathon key under its terms; raw feeds are not redistributed — only per-mint facts needed to explain a result.
