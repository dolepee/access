# Access

**What comes back?** A reproducible check of two-way quotes for tokenised stocks on Solana, by issuer and by routing source.

Quotes only. Nothing is signed, executed or settled. A quoted amount is not proceeds.

## The question

If two issuers list the same company, can you buy at one and get your money back at the other — and does the answer change when you change the router?

Example from the Saturday run (12 Dec 2026, 1,000 USDC in, quoted back):

| Company | xStocks | Ondo |
|---|---|---|
| Amazon | 997.13 | 995.49 |
| AMD | 980.85 | 995.49 |
| Amgen | 1.94 | no quote |
| Accenture | 7.5 | 955.8 |

Same company, same venue, same size. One representation returns almost everything; another returns almost nothing.

## How CoinGecko is used

- **Identity and grouping** — the RWA id list and token mappings decide which mints represent which company, so the study compares like with like.
- **Reference price** — `/simple/token_price/solana`, unit-matched to the token's decimals, used to compute the effective acquisition premium. The premium is suppressed rather than guessed when the mark is missing, stale or ambiguous.
- **Pool observations** — pool count and deepest reserve per mint, used to explain an answer rather than to make the claim.
- **Attribution** — "Data by CoinGecko API" appears wherever its data is shown.

## How Solana is used

Onchain reads only, no wallet and no signing:

- `getTokenSupply` — decimals and supply; zero-supply mints are a separate state.
- `getAccountInfo` — mint owner, so SPL Token and Token-2022 are distinguished.
- Jupiter V2 `order` — the buy and the reverse quote, with no taker, exact raw output passed back as the reverse input.
- Jupiter V1 `quote` — diagnostic only; a V1 failure is never evidence that a route is absent.

## Method

1. Universe: CoinGecko coin list, Solana mints, RWA families.
2. Matched panel: companies with more than one representation, one mint per issuer.
3. Buy at 100 and 1,000 USDC on V2, then feed the exact output into the reverse quote.
4. Repeat the Ondo buy with `excludeRouters=jupiterz` and record what the endpoint says.
5. Return = reverse USDC ÷ initial USDC. Missing reverse is unknown, never zero.
6. Freeze roster, parameters, per-leg timestamps, denominators, exclusions and errors.

## States

`ROUTE_OK` · `ROUTE_COSTLY` · `ROUTE_ANOMALOUS` · `NO_ROUTE` (two explicit no-route responses) · `UNKNOWN` (rate limit, market hours, unsupported mint, non-computable premium) · `ZERO_SUPPLY`.

Issuer access is a separate dimension: `dex`, `issuer-platform`, `both`, `unknown`.

## Reproduce

```bash
cp .env.example .env            # COINGECKO_API_KEY, optional SOLANA_RPC
node pipeline/census.mjs        # evidence/census-<label>.json  (+ raw jsonl)
node pipeline/panel.mjs         # evidence/panel-<label>.json
node scripts/enrich.mjs         # evidence/mint-facts.json (RPC: supply, program, extensions)
node scripts/build-pages.mjs    # web/ — every page
node scripts/verify.mjs         # audits published numbers against the evidence
node scripts/linkcheck.mjs      # internal link check
```

Defaults: census label `saturday`, panel 12 companies. Override with `RUN_LABEL`, `PANEL_LIST`, `PANEL_SIZE`, `LIMIT` (census smoke test).

## Caveats

- Saturday, outside US market hours: Ondo instruments run a 24/5 schedule, so weekday availability differs. Monday's re-run is the comparison.
- Two sequential quotes cannot measure how a real first leg moves the market, network fees, or eligibility.
- A quote is not an execution.
- Distinct issuers may share a router, so "issuer" differences can be routing differences.

## Licence and data

Code is provided for the Long Tail submission. CoinGecko data is used under the hackathon key under its terms; raw feeds are not redistributed.

## Panel size

The Saturday panel is **12 companies, 24 mints, 48 observations** — both ticket sizes for every mint. Companies whose representations could not be matched on both issuers are excluded from the panel and remain in the wider census, labelled `NOT_IN_PANEL`.

## Site

The site is generated, not hand-written: `node scripts/build-pages.mjs` emits 2,506 pages — an index, a paginated board over all 1,338 mints, one page per company, one page per mint, plus method and evidence pages.

- `/` research summary and the issuer-gap board
- `/board/` every mint, filterable and paginated 50 at a time
- `/c/<company>/` all representations of one company, both ticket sizes
- `/a/<mint>/` one mint: supply, pools, both sizes, provider states, live refresh
- `/method/` rules, thresholds and limits
- `/evidence/` provenance, state counts and rebuild instructions

Assets live in `web-src/assets/` and are copied by the generator. `functions/api/asset.js` is the only server-side code.

`web/` is a static site — no build step, no framework, no keys in the client.

- `index.html` — lookup and board, reading `app-data.json` (regenerate with `node scripts/build-data.mjs`).
- `method.html` — rules, limits, caveats.
- `functions/api/asset.js` — Cloudflare Pages Function, `GET /api/asset?mint=…&size=100|1000`. Holds `COINGECKO_API_KEY` as a Pages secret, caches five minutes, returns provider reasons rather than guessing.

Deploy: Pages → build output directory `web`, functions from `functions/`, environment secret `COINGECKO_API_KEY`. No other configuration. On Vercel the same route ports to an API route unchanged.

Readers can bookmark `?q=tesla&size=1000&th=99` to restore a study.
