// Recheck the already-published derived Apple evidence. No provider requests or raw scan inputs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const APPLE_STUDY = 'apple-v1-9703618e7cd1349ca891c8b9';
export const APPLE_EARLY_PROOF = '5be6744cb51f7f6aac087e76e299a11dd6f3a825a033627abfdd24f3ce56f0c6';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const raw = value => {
  assert(typeof value === 'string' && /^\d+$/.test(value), 'Expected an exact raw amount');
  return BigInt(value);
};
const delta = ([before, after]) => raw(after ?? '0') - raw(before ?? '0');
const sum = (rows, amount) => rows.reduce((n,r) => n + amount(r), 0n);
const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const verifyAppleEarlyBytes = bytes => {
  assert.equal(sha(bytes), APPLE_EARLY_PROOF, 'Published early evidence digest changed');
  return JSON.parse(bytes);
};

export function verifyAppleOwners(early, packet, scope) {
  const {transactions, destinations} = early.apple;
  const hour = packet.scopes.aaplx.windows.A, keys = hour.receiptIds;
  assert.equal(keys.length, 12);
  const receipts = new Map(keys.map(id => [packet.receipts[id].sig, packet.receipts[id]]));
  assert.equal(receipts.size,12);
  assert.equal(transactions.length,12);
  assert.equal(new Set(transactions.map(z => z.sig)).size,12);
  const named = new Set(destinations.filter(x => x.name === 'Hotd0g').map(x => x.mint));
  assert.equal(named.size,5);
  for (const t of transactions) {
    const r = receipts.get(t.sig), p = t.proof, owner = p.deposit.sourceOwner;
    assert(r && r.state === 'PASS_THROUGH' && r.window === 'A', 'Missing early receipt');
    assert.deepEqual([t.ts ?? t.timeUtc, t.slot, t.pool, t.inputMicroUsdc], [r.ts, r.slot, scope.pool, r.inputMicroUsdc]);
    assert.equal(t.stockMint, scope.stockMint);
    assert.equal(p.sourceType, 'FINALIZED_SOLANA_RPC_PROJECTION');
    assert(address.test(owner) && owner === p.destinationPayout.destinationOwner && owner === p.buy.destinationOwner, 'Owner addresses do not match within the transaction');
    assert.deepEqual([p.deposit.mint, p.deposit.destination, p.buy.mint, p.buy.source, p.buy.destination],
      [scope.usdcMint, scope.usdcVault, scope.stockMint, scope.stockVault, t.receivingStockAccount]);
    assert.deepEqual([p.deposit.amountRaw, p.buy.amountRaw, p.receivingStockPostRaw, p.destinationRecipientPostRaw],
      [t.inputMicroUsdc, t.stockReceivedRaw, '0', t.destinationRawReceived]);
    assert.equal(p.receivingStockPreRaw, null);
    assert.equal(p.destinationRecipientPreRaw, null);
    assert.equal(p.destinationPayout.amountRaw,t.destinationRawReceived);
    assert(named.has(t.destinationMint) && t.destinationMint === p.destinationPayout.mint && t.destinationMint === r.trace.destinationMint);
    assert.equal(p.destinationPayout.sourceOwner,t.destinationVaultOwner);
    assert(p.stockTransfersOut.every(m => m.mint === t.stockMint && m.source === t.receivingStockAccount && m.sourceOwner === owner));
    const to = sum(p.stockTransfersOut.filter(m => m.destinationOwner === t.destinationVaultOwner), m => raw(m.amountRaw));
    const other = sum(p.stockTransfersOut.filter(m => m.destinationOwner !== t.destinationVaultOwner), m => raw(m.amountRaw));
    assert.deepEqual([to, other, to+other], [raw(t.stockToDestinationRaw), raw(t.stockOtherTransferRaw), raw(t.stockReceivedRaw)]);
    assert.deepEqual([t.stockReceivedRaw,t.stockToDestinationRaw,t.stockOtherTransferRaw],[r.trace.receivedRaw,r.trace.vaultRaw,r.verifiedApple.otherRaw]);
    assert.equal(delta([p.destinationVaultStockPreRaw,p.destinationVaultStockPostRaw]),to);
  }
  const count = transactions.length;
  assert.deepEqual([sum(transactions,x=>raw(x.inputMicroUsdc)),sum(transactions,x=>raw(x.stockReceivedRaw)),sum(transactions,x=>raw(x.stockToDestinationRaw)),sum(transactions,x=>raw(x.stockOtherTransferRaw))],
    [1532382620n,448132427n,446031697n,2100730n]);
  return {count, namedMints:named.size};
}

const units = (s, digits) => {
  assert(/^\d+(?:\.\d+)?$/.test(s));
  const [whole, fraction=''] = s.split('.');
  assert(fraction.length <= digits);
  return raw(whole + fraction.padEnd(digits,'0'));
};

export function verifyAppleLater(evidence, feedBytes, packet) {
  assert.equal(sha(feedBytes),packet.sources.rawSha256,'Pinned observed feed changed');
  const scope = evidence.scope;
  assert.deepEqual([scope.pool,scope.stockMint,Date.parse(scope.startAtUtc),Date.parse(scope.endAtUtcExclusive)],
    [packet.pools.aaplx.address,packet.pools.aaplx.mint,Date.parse(packet.windows.B.start),Date.parse(packet.windows.B.end)]);
  const feed = feedBytes.toString('utf8').trim().split('\n').map(JSON.parse)
    .filter(r => r.pool === scope.pool && r.ticker === 'aaplx' && r.window === 'B');
  const bySig = new Map(feed.map(r => [r.sig,r]));
  const trades = evidence.rows.flatMap(x => (x.legs ?? []).map(leg => ({x,leg})));
  assert.deepEqual([feed.length,bySig.size,trades.length,new Set(trades.map(r=>r.x.sig)).size],[101,101,101,101]);
  const buys = new Map();
  for (const {x,leg} of trades) {
    const f = bySig.get(x.sig);
    assert(f && leg.feedExact && Date.parse(f.ts) >= Date.parse(scope.startAtUtc) && Date.parse(f.ts) < Date.parse(scope.endAtUtcExclusive), 'Saved trade must bind to the exact observed feed row');
    assert.deepEqual([leg.side,x.slot,Date.parse(x.timeUtc)], [f.side,f.slot,Date.parse(f.ts)]);
    const buy = f.side === 'buy';
    assert.deepEqual([f.from,f.to],buy?[scope.usdcMint,scope.stockMint]:[scope.stockMint,scope.usdcMint]);
    assert.deepEqual([raw(leg.inputRaw),raw(leg.outputRaw)], [units(f.fromAmount,buy?6:8),units(f.toAmount,buy?8:6)]);
    if(buy)buys.set(x.sig,{x,leg});
  }
  assert.deepEqual([buys.size,evidence.buyControls.length,new Set(evidence.buyControls.map(c=>c.sig)).size],[47,47,47]);
  let no=0, unknown=0, noInput=0n, unknownInput=0n;
  for (const c of evidence.buyControls) {
    const b = buys.get(c.sig);
    assert(b && c.feedExact, 'Missing or changed buy control');
    assert.deepEqual([c.slot,Date.parse(c.timeUtc),c.inputMicroUSDC,c.stockOutFromSelectedVaultRaw,c.selectedVaultFrame],
      [b.x.slot,Date.parse(b.x.timeUtc),b.leg.inputRaw,b.leg.outputRaw,b.leg.frame]);
    const incoming=c.receivingStockIncoming, outgoing=c.receivingStockOutgoing;
    assert(incoming.every(m=>m.mint===scope.stockMint&&c.receiving.includes(m.destination)));
    assert(outgoing.every(m=>m.mint===scope.stockMint&&c.receiving.includes(m.source)));
    assert.equal(sum(incoming.filter(m=>m.source===scope.stockVault&&m.frame===b.leg.frame),m=>raw(m.raw)),raw(b.leg.outputRaw));
    assert.deepEqual(c.receivingPrePost.map(([account])=>account).sort(), [...c.receiving].sort());
    for (const [account, amounts] of c.receivingPrePost) {
      assert.equal(delta(amounts),sum(incoming.filter(m=>m.destination===account),m=>raw(m.raw))-
        sum(outgoing.filter(m=>m.source===account),m=>raw(m.raw)), 'Receiving balance delta does not reconcile');
    }
    if(c.scopeLabel === 'NO_ONWARD_MOVE_DETECTED_IN_CHECKED_TRANSACTION'){
      assert.equal(outgoing.length,0); no++; noInput+=raw(c.inputMicroUSDC);
    }else{
      assert(c.scopeLabel.startsWith('UNRESOLVED') && incoming.length===3 && outgoing.length===1);
      assert.equal(c.sig,packet.appleLate.controls.unresolvedMergedPath.sig);
      unknown++; unknownInput+=raw(c.inputMicroUSDC);
    }
  }
  assert.deepEqual([no,unknown,noInput,unknownInput,noInput+unknownInput],[46,1,6524406357n,269053411n,6793459768n]);
  return {trades:trades.length, buys:buys.size};
}
