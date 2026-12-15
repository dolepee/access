// Render the two fixed Apple hours from the same reviewed packet the checker opens.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appleLateClaim } from '../../scripts/apple-late-claim-record.mjs';
import { bounds, percent } from '../assets/claim.mjs';

const id = 'apple-v1-9703618e7cd1349ca891c8b9';
const folder = '/claim/snapshots/' + id + '/';
const usdc = raw => {
  const n = BigInt(raw);
  return n ? (n / 1000000n).toLocaleString('en-US') + '.' + String(n % 1000000n).padStart(6, '0') : '0';
};
const pin = (window, params) => '/claim/?' +
  new URLSearchParams({snapshot:id, scope:'aaplx', window, ...params}).toString().replaceAll('&', '&amp;');
const receiptLink = r => pin(r.window, {receipt:r.id}) + '#transactions';

export function appleHours(claimDir, claim, monday) {
  const entries = JSON.parse(claim.match(/id="claim-archives">([\s\S]*?)<\/script>/)[1]);
  const entry = entries.find(x => x.id === id);
  const read = file => {
    assert(entry?.files.includes(file), 'Missing Apple archive file: ' + file);
    return readFileSync(join(claimDir, 'snapshots', id, file));
  };
  const bytes = read('packet.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256);
  const packet = JSON.parse(bytes);
  assert.deepEqual(packet, appleLateClaim(monday, read('apple-late-evidence.json'), read('apple-late-snapshot.json')));
  const {A, B} = packet.scopes.aaplx.windows;
  const late = packet.appleLate;
  const receipts = A.receiptIds.map(key => packet.receipts[key]).sort((a,b) => a.ts.localeCompare(b.ts));
  const merged = B.receiptIds.map(key => packet.receipts[key]).find(r => r.lateCheck === 'unresolvedMergedPath');
  const interval = bounds(B);
  const upper = percent(interval.high, interval.d);
  // If the sample or the rule changes, revisit the surrounding editorial text too.
  assert.deepEqual([A.buyCount, A.matchedCount, B.buyCount, B.matchedCount, B.retainedCount, B.unresolvedCount],
                   [12, 12, 47, 0, 46, 1]);
  assert.equal(bounds(A).low, BigInt(A.totalMicroUsdc));
  assert.equal(interval.low, 0n);
  assert.equal(upper, '3.9605%');
  assert.equal(merged.inputMicroUsdc, B.unresolvedMicroUsdc);
  assert.equal(merged.sig, late.controls.unresolvedMergedPath.sig);
  assert.deepEqual([late.controls.unresolvedMergedPath.incomingCount, late.controls.unresolvedMergedPath.outgoingCount], [3, 1]);
  assert.equal(new Set(receipts.map(r => r.sig)).size, A.buyCount);
  assert.equal(receipts.reduce((n,r) => n + BigInt(r.inputMicroUsdc), 0n), BigInt(A.totalMicroUsdc));
  assert.equal(packet.windows.B.start, '2026-12-14T14:30:00Z');
  assert.equal(packet.windows.B.end, '2026-12-14T15:30:00Z');
  const rows = receipts.map(r => {
    const mint = r.trace.destinationMint;
    assert(packet.apple.destinations.some(d => d.mint === mint && d.name === 'Hotd0g'));
    assert.equal(r.window, 'A');
    assert.equal(r.state, 'PASS_THROUGH');
    const short = mint.slice(0, 6) + '…' + mint.slice(-4);
    const time = r.ts.slice(11, 19), amount = usdc(r.inputMicroUsdc);
    const label = 'Receipt at ' + time + ' UTC, ' + amount + ' USDC, next mint ' + short;
    return '<li><a href="' + receiptLink(r) + '" aria-label="' + label + '"><time datetime="' + r.ts + '">' +
      time + '</time><span>' + amount + '</span><code>' + short + '</code></a></li>';
  }).join('');
  return {
    APPLE_EARLY: pin('A'), APPLE_LATER: pin('B'), APPLE_TEST: pin('B', {threshold:'10'}),
    APPLE_UNKNOWN: receiptLink(merged), APPLE_RECEIPTS: rows, APPLE_FOLDER: folder,
    APPLE_EARLY_INPUT: usdc(A.totalMicroUsdc), APPLE_LATER_INPUT: usdc(B.totalMicroUsdc),
    APPLE_UNRESOLVED: usdc(B.unresolvedMicroUsdc), APPLE_UPPER: upper,
    APPLE_POOL: packet.pools.aaplx.address
  };
}
