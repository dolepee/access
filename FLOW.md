# Access · Follow the stock
Local review only. The earlier public release does not include this study.

Use Python 3.9+ and Node 22+. From the project folder run

    python3 evidence/flow/replay.py
    python3 evidence/flow/test_flow.py
    node scripts/build-pages.mjs
    sh run.sh

Open http://127.0.0.1:8794/flow/ on the same machine. The flow view is self-contained and makes no upstream calls. Share links point at your current host. Explorer links open public chain data.

## Snapshot
13 Dec 2026, UTC. GeckoTerminal public v2 /networks/solana/tokens/{mint}/pools?page=1 and /networks/solana/pools/{address}/trades. Sample rows retain the mint, pool, slot, trade amounts, direction and signature. Solana mainnet getTransaction, finalized, jsonParsed, transaction versions through 1. Each projected row includes relevant balances by account, ordered Token-2022 transferChecked tuples for that mint and selected initialization/close instructions. All signatures and pool IDs are public. Inputs are projected extracts, not full transaction payloads. Regenerating results from those extracts is deterministic. Live trade feeds roll over.

The HP study uses the first returned TSLAx / USDC pool, with HP / TSLAx chosen after inspection. For each buy intersect the transaction signature with the snapshot of 300 HP pool signatures. The same eight matches appear in both windows. Reconcile both vault movements and the TSLAx split. Use the HP pool's actual stock vault change rather than assuming its feed input is gross of fees. The other recipient is unlabeled. The 116 earlier rows only enter the feed comparison and were not individually reconciled on chain. The four-pool account screen counts missing pre/post balances as unresolved. A separate lifecycle check can verify HP paths even on temporary accounts. Do not extrapolate to demand or investors.
