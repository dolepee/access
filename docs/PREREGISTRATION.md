# Monday 14 December 2026 — pre-registration

Written before any Monday data was fetched. Committed to the branch before the first capture.
If a rule below is changed after data exists, the change is recorded here with a timestamp and a reason.

## Question

For tokenised equities on Solana, how much of a pool's observed buy volume is a **direct** purchase of
the stock, and how much is the stock used as a **pass-through** to acquire a different token in the same
transaction? Second question: how does the answer change between a pre-open hour and the first hour after
the US open?

## Fixed pools

Chosen on Sunday 13 Dec by the pool with the largest USDC-side reserve returned by
`GET /onchain/networks/solana/tokens/{mint}/pools`, before any Monday trade data exists. The pool address,
mint and reserve at selection time are written to `evidence/flow/prereg-pools.json` in the same commit as
this file. No pool is added or swapped after data collection begins.

Tickers: TSLAx, NVDAx, AAPLx, ORCLx.

## Fixed windows

- **Window A:** 10:30:00–11:30:00 UTC, 14 Dec. Ends exclusive.
- **Window B:** 14:30:00–15:30:00 UTC, 14 Dec. Ends exclusive.
- Both windows are captured the same day. A window that fails coverage is reported as failed, not replaced.

## Capture rule (coverage)

The trades endpoint returns at most 300 trades per pool request. To avoid the cap, each pool is polled every
180 seconds from 15 minutes before a window opens until 10 minutes after it closes. Every response is stored
raw with its fetch timestamp. Trades are deduplicated by transaction signature. A window whose earliest
observed trade is later than the window start, or whose last poll returned a full page, is flagged
`COVERAGE_PARTIAL` and excluded from headline shares but reported in the counts.

## Classification rule

A trade is **pass-through** when, in the same transaction:
1. the stock mint is the output of the pool swap (a buy), and
2. the stock mint is also the input of a second swap in that transaction to a different mint, and
3. the second leg's stock input equals the first leg's stock output, exactly, in raw units.

A trade is **direct** when the stock remains in the receiving account at the end of the transaction.
Anything else — missing transaction, balance mismatch, multi-hop through an intermediate — is **unresolved**,
never counted as direct or pass-through.

## Verification rule

Every counted trade is re-read with `getTransaction` at finalized commitment. The USDC input, stock output,
second-leg input and final destination mint are compared against the feed. A trade whose on-chain amounts
disagree with the feed is unresolved. Coverage gaps are reported as counts, never inferred as zero.

## Reported metrics

Per pool and per window: trades observed, trades classified, USDC bought, USDC pass-through, pass-through
share of buy volume (USDC-weighted), unresolved count, coverage state, and the largest single transaction.
Shares are USDC-weighted using unrounded amounts.

## What is not claimed

This measures routing, not intent, ownership, wash trading or manipulation. A pass-through purchase is a
legal, ordinary route. The claim is only about what a volume number includes.

## Stopping rules

- If fewer than 20 buys are observed in a window for a pool, that pool's window is reported as `INSUFFICIENT`.
- If the feed and the chain disagree on more than 10% of sampled trades, the run is reported as failed.
- No pool, window or rule is changed to improve a headline.
