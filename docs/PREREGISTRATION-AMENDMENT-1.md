# Amendment 1 — 13 Dec 2026, 13:20 UTC, before any Monday data

Two changes, both driven by Sunday test results. No Monday trade data had been fetched when this was written.

## 1. Scope narrowed

Headline pools: **TSLAx and NVDAx**. AAPLx and ORCLx captured and reported as coverage if the feed allows,
but not required for the headline and not used to fill a gap. Reason: two pools done properly beat four half-covered.

## 2. Pass-through tolerance replaces exact equality

Original rule required the second leg's stock input to equal the first leg's stock output exactly, in raw units.
Sunday's matched transaction 2QYmnw3SPDkuyDKYdYG5d14ur4vx4iMXRUktX8L6zWefBCQS1V7haTkYRfsLtm2LZXn3fMbdYdra5ohGmq7Af9tL
shows why that is wrong: the pool sent 1.262276 TSLAx, the HP pool received 1.262275, and the buyer kept 0.005922.
A one-unit rounding difference and a small retained remainder are ordinary, not unresolved.

**Revised rule.** A buy is pass-through when:
- the stock mint is the pool output of the buy, and
- in the same transaction the stock mint is also an input to a second swap to a different mint, and
- **at least 99.5% of the stock received by that account leaves into the second swap**, with the remainder below
  0.5% of the received amount, and
- the second swap's other side is a mint that is not USDC and not the stock itself.

Anything outside that tolerance is `UNRESOLVED`, never direct.

## 3. Feed span must be stated, not rounded

The 5.39% figure was computed over a 125-buy feed spanning 03:12:21–11:05:28 UTC, i.e. 7h53m. Published copy must
state the captured span and its end time, not "8½ hours".

## Unchanged

Windows A (10:30–11:30) and B (14:30–15:30), pool addresses, capture cadence, coverage flagging, the ban on
replacing a failed window, and the rule that retained or unresolved stock never counts as demand.
