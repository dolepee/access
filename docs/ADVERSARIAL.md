# Adversarial pass

Run with `node scripts/adversarial.mjs`. It is part of `node scripts/audit.mjs`, so the build fails if any of these stop being true.

| Attack | Check | Result (12 Dec 2026) |
| --- | --- | --- |
| One mint quietly representing two companies | every mint maps to exactly one company | pass — 24 mints, 12 companies, 0 shared |
| Panel padded or duplicated to look bigger | distinct mints, companies, observations | pass — 24 / 12 / 48 |
| Zero-supply mint quoted as liquidity | no panel mint has supply ≤ 0 | pass — 0 |
| A buy larger than supply counted as a return | above-supply rows carry no return | pass — 0 rows, state `ABOVE_SUPPLY` |
| A book that works at 100 and dies at 1,000 hidden by an average | count books routable at 100 but not 1,000 | pass — 2: Netflix and Oracle on xStocks |
| Scaled Token-2022 mint treated as plain SPL | multiplier read for every panel mint | pass — 13 of 24 scaled, all recorded |
| Issuer eligibility asserted from a catalogue nobody opened | no positive "requires KYC" claim on any page | pass |

## What this does not cover

- **Issuer catalogues were not consulted.** Nothing here proves or disproves that a given issuer restricts who may hold a token. The site says "issuer-only representation" and stops.
- **Quotes are not fills.** Two sequential quotes do not measure how a real first leg would move the book; capacity is what the router would quote, not what a settlement would achieve.
- **The 24-mint panel is a frozen list**, not a random sample. The census covers 1,338 mints; the panel is the part quoted at two sizes.
- **Availability changes.** Oracle on xStocks moved from 89.18% to 0.17% within three hours on the day of the run; Monday's census is the second observation, and the series is the test.
