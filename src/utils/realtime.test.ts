import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateRealtimeStatus,
  getOrderLiveBannerMeta,
  getRealtimeBadgeMeta,
  isOrderPaymentRejected,
  isOrderPaymentVerified,
  mergeRealtimeRecord,
} from './realtime';

test('getRealtimeBadgeMeta returns distinct labels for live, reconnecting, offline, and connecting', () => {
  assert.equal(getRealtimeBadgeMeta('live').label, 'Live');
  assert.equal(getRealtimeBadgeMeta('live').pulse, true);
  assert.equal(getRealtimeBadgeMeta('reconnecting').label, 'Reconnecting');
  assert.equal(getRealtimeBadgeMeta('offline').label, 'Offline');
  assert.equal(getRealtimeBadgeMeta('offline').pulse, false);
  assert.equal(getRealtimeBadgeMeta('connecting').label, 'Connecting');
});

test('aggregateRealtimeStatus prioritizes offline > reconnecting > connecting > live', () => {
  assert.equal(aggregateRealtimeStatus(['live', 'live']), 'live');
  assert.equal(aggregateRealtimeStatus(['live', 'connecting']), 'connecting');
  assert.equal(aggregateRealtimeStatus(['connecting', 'reconnecting']), 'reconnecting');
  assert.equal(aggregateRealtimeStatus(['live', 'offline', 'reconnecting']), 'offline');
  assert.equal(aggregateRealtimeStatus([]), 'live');
});

test('isOrderPaymentRejected and isOrderPaymentVerified handle legacy and failed aliases', () => {
  assert.equal(isOrderPaymentRejected('rejected'), true);
  assert.equal(isOrderPaymentRejected('failed'), true);
  assert.equal(isOrderPaymentRejected('paid'), false);
  assert.equal(isOrderPaymentVerified('paid'), true);
  assert.equal(isOrderPaymentVerified('verified'), true);
  assert.equal(isOrderPaymentVerified('pending_verification'), false);
});

test('mergeRealtimeRecord is idempotent across INSERT, UPDATE, and DELETE', () => {
  const initial = [
    { id: '1', name: 'A' },
    { id: '2', name: 'B' },
  ];

  // Duplicate INSERT updates in place instead of duplicating
  const afterDupInsert = mergeRealtimeRecord(initial, 'INSERT', { id: '2', name: 'B2' });
  assert.equal(afterDupInsert.length, 2);
  assert.equal(afterDupInsert[1].name, 'B2');

  // New INSERT prepends by default
  const afterNewInsert = mergeRealtimeRecord(initial, 'INSERT', { id: '3', name: 'C' });
  assert.deepEqual(
    afterNewInsert.map((x) => x.id),
    ['3', '1', '2']
  );

  // UPDATE replaces matching record
  const afterUpdate = mergeRealtimeRecord(initial, 'UPDATE', { id: '1', name: 'A-updated' });
  assert.equal(afterUpdate[0].name, 'A-updated');

  // DELETE removes by oldId
  const afterDelete = mergeRealtimeRecord(initial, 'DELETE', null, '1');
  assert.deepEqual(
    afterDelete.map((x) => x.id),
    ['2']
  );
});

test('getOrderLiveBannerMeta returns red alert with retry CTA on rejected/failed UPI payments', () => {
  const banner = getOrderLiveBannerMeta({
    status: 'new',
    paymentMethod: 'upi',
    paymentStatus: 'rejected',
    paymentRejectionNote: 'UTR digit mismatch in bank app',
  });
  assert.equal(banner.tone, 'red');
  assert.equal(banner.title, 'Payment Verification Failed');
  assert.equal(banner.description, 'UTR digit mismatch in bank app');
  assert.equal(banner.showRetryUtr, true);

  const verifiedBanner = getOrderLiveBannerMeta({
    status: 'preparing',
    paymentMethod: 'upi',
    paymentStatus: 'paid',
  });
  assert.equal(verifiedBanner.tone, 'orange');
  assert.equal(verifiedBanner.showRetryUtr, false);
});
