# Pre-registration amendment 2 — volume integrity definitions

Locked before the Monday 14 December 2026 collection windows, so that no definition can be
adjusted after seeing the result.

## States

| State | Meaning |
|---|---|
| `PASS_THROUGH` | The stock left the buyer in the same transaction, into a swap that returned a different mint. |
| `RETAINED` | The transaction was read and the buyer still held the stock at the end of it. |
| `UNRESOLVED` | The transaction could not be read, or its transfers did not fit either definition. |

`RETAINED` is a statement about one transaction. It is not a claim that the buyer is an investor, that the stock was held for any period, or that it was not sold in a later transaction this method does not follow.

## Rules

**Primary (published):** strict transfer matching. The stock must reach the buyer in a single transfer, the USDC leg must be in the same frame, the buyer must pass on the full amount received, and a single counterpart mint must return in the same frame. Any deviation is `UNRESOLVED`.

**Sensitivity:** multi-hop matching. Identical, except the stock may arrive over several transfers provided the buyer's net stock movement is within one raw unit. Reported alongside the primary figure, never as the headline.

## Denominators

- Every observed buy counts toward total volume, including `UNRESOLVED` buys. An unreadable buy is never zero and never excluded.
- The routed share is routed USDC divided by total USDC.
- HP-specific share is reported separately and never presented as the routed share.

## Samples

- Under 10 buys, a share is labelled a small sample and is not used as a headline.
- A buy of any size counts; a sub-dollar buy is reported, never rounded out of existence.
- If a window produces no buys, the result is "no buys in that window", not zero.

## Expectation

Neither rule is expected to produce a stable share across windows. The expectation is that the share moves with the window, and that reporting the window is part of the result rather than a caveat on it.

Signed off before collection: 13 December 2026.
