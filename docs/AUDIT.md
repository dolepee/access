# Review against the plan — 12 December 2026

Checklist derived from `Access-v3.md` (the revised plan), the measurement contract in `Access-evidence.md`, and the Long Tail submission rules. Status is what the repository and the built site actually do, not what they intend.

## First screen

| Requirement | Status | Where |
|---|---|---|
| Count of stocks where ≥1 issuer met a reader-selected threshold | done | `/` headline, e.g. 9 of 12 at 99% |
| Capacity table (10/100/1,000/10,000) | done | home, from `evidence/capacity.json` |
| Sample size beside the count | done | "sample 12 companies, 24 mints" |
| Timestamp beside the count | done | "observed 12 Dec 2026, 11:40 UTC" |
| Unknown count beside the count | done | "1 quotes unknown" |
| Switch between 100 and 1,000 USDC | done | headline and company pages |
| Threshold 99% with 99.5, 98, 95 alternatives | done | headline control |
| No safety score, no "best buy" badge | done | none exists |
| Search a company | done | autocomplete over 1,136 companies |
| Shareable dated state | done | `?size=` and `?th=` on `/`, `?size=` on company pages |

## Per-row detail

| Requirement | Status | Where |
|---|---|---|
| Issuer | done | cards, board, study |
| Verified Solana mint | done | card footer, mint page, study links |
| Buy output | done | mint page, raw units |
| Amount quoted back | done | cards, study, mint page |
| Router in each direction | done | mint page: Buy route and Exit route |
| Warnings | partial | above-supply warning computed; no other warnings exist yet |
| Router test with JupiterZ excluded, errors visible | done | card line and `routing_test` in evidence |

## Measurement contract

| Requirement | Status | Note |
|---|---|---|
| Identity from CoinGecko RWA mappings | done | grouping in `scripts/build-pages.mjs` |
| Issuer records verified by address | done | mint authority read onchain: 24 panel mints fall into two clusters of twelve, one per issuer |
| Onchain owner, supply, decimals | done | `evidence/mint-facts.json`, shown per mint |
| Pause state | done | live `paused` flag read per mint; none paused on 12 Dec |
| Token-2022 multiplier | done | read per mint (13 of 24 differ from 1), applied to unit prices; premium computed with it |
| Separate ETFs, commodities, verified contracts | done | types on board filter and identity page |
| Duplicate addresses / identical tickers | done | `/duplicates/` — 193 company name groups mapped to more than one Solana mint |
| No taker in quotes | done | `pipeline/lib.mjs` |
| Exact raw output passed to reverse | done | `pipeline/panel.mjs` |
| Return = reverse ÷ initial | done | same |
| Extreme or above-supply cases reported separately | done | `ROUTE_ANOMALOUS`, above-supply exclusion |
| Missing reverse is unknown, never zero | done | states |
| Never infer one leg by halving the difference | done | not implemented anywhere |
| Routing test: default → excluded → default | done | `routing_test` on every Ondo row |
| V1 diagnostic only | done | recorded, never used to declare no route |
| NO_ROUTE only on two explicit failures | done | `classify()` |
| Rate limits and market hours separate from no route | done | `UNKNOWN_RATE_LIMIT`, `UNKNOWN_MARKET_HOURS` |
| ZERO_SUPPLY separate | done | 46 mints |
| Premium vs fresh CoinGecko price | done | mint page, suppressed where mark or decimals missing |
| Pools never presented as a full count | done | "200+ (pagination capped)" |
| Frozen roster, parameters, per-leg timestamps, errors | done | `evidence/panel-saturday.json` |
| Reproducible from a clean checkout | done | `pipeline/panel.mjs`, `scripts/build-pages.mjs`, `scripts/verify.mjs` |
| Attribution wherever data renders | done | footer and evidence page |
| Raw CoinGecko feeds not redistributed | done | only derived per-mint facts committed |

## Submission rules

| Requirement | Status |
|---|---|
| Built from 1 December 2026 | done — first commit 12 Dec |
| CoinGecko load-bearing | done — identity, grouping, reference valuation, pools |
| Solana used meaningfully | done — RPC reads only, no wallet |
| `.env.example`, README with both integration sections | done |
| 2–4 screenshots | done — `docs/img/` |
| Demo ≤ 3 minutes | not recorded; script held outside the repo by request |
| Public repository | done |

## Known gaps, stated rather than hidden

1. **Issuer eligibility catalogues were not consulted**, so the site never claims an asset requires KYC. It says "issuer-only representation" at most. Identity is verified onchain; eligibility is not verified at all.
2. **Monday's comparison is empty** until 14:45 UTC on 14 December. `/compare/` says exactly that instead of showing a placeholder table.
3. **The panel is twelve companies**, a fixed frozen list rather than a market-wide sample; `pipeline/panel.mjs` defaults to the first twelve alphabetically and `PANEL_LIST` overrides it. The census is separate and labelled.
4. **Pause is a point-in-time read**, not a subscription: a mint paused after 12 December would not show here until the panel is re-run.
