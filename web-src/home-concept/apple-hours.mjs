// Render the two fixed Apple hours from the same reviewed packet the checker opens.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appleLateClaim } from '../../scripts/apple-late-claim-record.mjs';
import { bounds, percent } from '../assets/claim.mjs';
import { APPLE_STUDY as id, verifyAppleEarlyBytes, verifyAppleOwners } from '../../claim-evidence/apple-walkthrough.mjs';
const folder = '/claim/snapshots/' + id + '/';
const usdc = raw => {
  const n = BigInt(raw);
  return n ? (n / 1000000n).toLocaleString('en-US') + '.' + String(n % 1000000n).padStart(6, '0') : '0';
};
const pin = (window, params) => '/claim/?' +
  new URLSearchParams({snapshot:id, scope:'aaplx', window, ...params}).toString().replaceAll('&', '&amp;');
const receiptLink = r => pin(r.window, {receipt:r.id}) + '#transactions';
const clock = iso => '<time datetime="' + iso + '">' + iso.slice(11, 19) + '</time>';
function observedSpan(summary, window, times) {
  const sorted = times.slice().sort();
  assert.equal(sorted.length, summary.buyCount);
  assert.deepEqual([sorted[0], sorted.at(-1)], [summary.first, summary.last]);
  for (const iso of sorted) {
    assert.equal(new Date(iso).toISOString(), iso);
    assert(Date.parse(iso) >= Date.parse(window.start) && Date.parse(iso) < Date.parse(window.end));
  }
  return {
    range: clock(sorted[0]) + ' to ' + clock(sorted.at(-1)),
    minutes: String(Math.round((Date.parse(sorted.at(-1)) - Date.parse(sorted[0])) / 60000))
  };
}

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
  const lateBytes = read('apple-late-evidence.json');
  assert.deepEqual(packet, appleLateClaim(monday, lateBytes, read('apple-late-snapshot.json')));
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
  const earlyBytes = read('apple-one-hour-denominator.json');
  assert.equal(createHash('sha256').update(earlyBytes).digest('hex'), packet.coverageEvidence.appleEarly.sha256);
  const earlyScan = JSON.parse(earlyBytes);
  const owners = verifyAppleOwners(verifyAppleEarlyBytes(read('apple-proof.json')), packet, earlyScan.scope);
  const earlyBuys = earlyScan.rows.filter(r => r.classification === 'BUY');
  assert.equal(earlyScan.scope.pool, packet.pools.aaplx.address);
  assert.equal(earlyScan.verified.decodablePairSwaps, 38);
  const earlyEvents = observedSpan(A, packet.windows.A, earlyBuys.map(r => r.timeUtc));
  const laterTimes = JSON.parse(lateBytes).rows.flatMap(r =>
    (r.legs ?? []).filter(leg => leg.side === 'buy').map(leg => {
      assert.equal(leg.feedExact, true);
      return r.timeUtc;
    }));
  const laterEvents = observedSpan(B, packet.windows.B, laterTimes);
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
    APPLE_SNAPSHOT: id, APPLE_OWNER_COUNT: String(owners.count),
    APPLE_EARLY: pin('A'), APPLE_LATER: pin('B'), APPLE_TEST: pin('B', {receipt:merged.id,threshold:'2'}),
    APPLE_UNKNOWN: receiptLink(merged), APPLE_RECEIPTS: rows, APPLE_FOLDER: folder,
    APPLE_EARLY_OBSERVED: earlyEvents.range, APPLE_LATER_OBSERVED: laterEvents.range,
    APPLE_LATER_MINUTES: laterEvents.minutes,
    APPLE_EARLY_INPUT: usdc(A.totalMicroUsdc), APPLE_LATER_INPUT: usdc(B.totalMicroUsdc),
    APPLE_UNRESOLVED: usdc(B.unresolvedMicroUsdc), APPLE_UPPER: upper,
    APPLE_POOL: packet.pools.aaplx.address
  };
}
