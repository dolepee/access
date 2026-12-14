# Access · Follow the stock

Run `node scripts/verify-routes.mjs` to replay the 125 recorded buys in evidence/flow/routes.json. Each input pairs the feed record with a projection of finalized Solana instructions. The shared browser and command line logic is in web-src/assets/trace.js. The separate HP study is reproducible with `python3 evidence/flow/replay.py`.

## Route test v2 · 13 Dec 2026

A balance increase and an unrelated token decrease can mimic a swap. We now require matching raw USDC and token transfers under one instruction at the selected pool. The receiving account must have just one incoming transfer of this mint and send that entire quantity under a distinct later instruction, with a majority entering a vault whose owner pays out a different mint under that same instruction. We count the USDC input of qualifying buys, including buys with small additional transfers. These tests identify patterns consistent with swaps without inferring intent. Mixed inflows, unsupported transfer types, missing records and splits across instructions remain unresolved. They stay in the total. The public feed may omit trades. The 13 December observations were exploratory.

## Snapshot
13 Dec 2026, UTC. GeckoTerminal public v2 /networks/solana/tokens/{mint}/pools?page=1 and /networks/solana/pools/{address}/trades. Sample rows retain the mint, pool, slot, trade amounts, direction and signature. Solana mainnet getTransaction, finalized, jsonParsed, transaction versions through 1. Each projected row includes relevant balances by account, ordered Token-2022 transferChecked tuples for that mint and selected initialization/close instructions. All signatures and pool IDs are public. Inputs are projected extracts, not full transaction payloads. Regenerating results from those extracts is deterministic. Live trade feeds roll over.

The HP study uses the first returned TSLAx / USDC pool, with HP / TSLAx chosen after inspection. For each buy intersect the transaction signature with the snapshot of 300 HP pool signatures. The same eight matches appear in both windows. Reconcile both vault movements and the TSLAx split. Use the HP pool's actual stock vault change rather than assuming its feed input is gross of fees. The other recipient is unlabeled. The extended route screen now checks all 125 signatures. The four-pool account screen counts missing pre/post balances as unresolved. A separate lifecycle check can verify HP paths even on temporary accounts. Do not extrapolate to demand or investors.


## Monday 14 Dec follow-up: report against the pre-registration

The two selected UTC windows were 10:30 to 11:30 and 14:30 to 15:30 on 14 Dec. The [first scope commit](https://github.com/dolepee/access/commit/92ff49eeac926f82cfbe608979b66b0094e626e9), [third-mint amendment](https://github.com/dolepee/access/commit/54bd73dac4a2327d7c7b73c20ed41c37e49da0e3), and [classifier commit](https://github.com/dolepee/access/commit/0f9225f8287b678d78ebe16c4abc582e997d7f62) are dated Sunday before capture. The [release merge](https://github.com/dolepee/access/commit/f6cc779428f5ec54eff7c74bb9a51aac149f092b) and [final methodology amendment](https://github.com/dolepee/access/commit/ef15223a81b1ee467d7ee7f5bfcf49275f9483b3) occurred during the first window. The
report uses the strict published route check and includes every classified USDC buy in the
GeckoTerminal feed extract, with unresolved buys in the denominator. Nine additional TSLAx
buys found by a separate Solana count are disclosed and not silently added to the feed totals.
This is observed feed coverage, not a census or proof of investor intent. For TSLAx, the amount
unresolved at open (14,207.68 USDC, 3.78%) is large enough to outweigh the fall in confirmed share.
Only the confirmed-match change is established.

`node scripts/verify-access.mjs` recalculates Monday totals from the recorded labels and amounts.
Unlike Sunday, full transfer projections for the 2,557 Monday feed buys are not present in the
published evidence; an offline rerun does not independently classify them. The pre-registration
also called for a multi-hop sensitivity result. It is not reported, so these findings apply to the
strict classifier only, not mixed or split routes. It requires a third mint and excludes a return to USDC. The original pre-registration is unchanged. Raw polling responses and last-page saturation logs are absent. The legacy projector checks inner transfer instructions only, so no detected onward transfer does not establish retention. The new Claim Checker reports conditional sensitivities from those recorded labels and separately sourced exploratory receipts; it does not amend the original observations.
