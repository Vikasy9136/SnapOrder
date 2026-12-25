import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOrderNotFoundMessage,
  isUuidString,
  matchesOrderLookup,
  normalizeOrderLookupQuery,
} from './orderLookup';

test('normalizes Order ID input and detects UUIDs accurately', () => {
  assert.equal(normalizeOrderLookupQuery('  #SO-1024  '), 'SO-1024');
  assert.equal(normalizeOrderLookupQuery('##gs-1002'), 'gs-1002');
  assert.equal(normalizeOrderLookupQuery('   '), '');

  assert.equal(isUuidString('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isUuidString('#550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isUuidString('SO-1024'), false);
});

test('matches Order ID case-insensitively with optional phone verification', () => {
  const order = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    orderCode: 'SO-1024',
    groupOrderId: 'GRP-55',
    customerPhone: '+91 98765 43210',
  };

  assert.equal(matchesOrderLookup(order, '#so-1024'), true);
  assert.equal(matchesOrderLookup(order, 'SO-1024'), true);
  assert.equal(matchesOrderLookup(order, '1024'), true);
  assert.equal(matchesOrderLookup(order, 'grp-55'), true);
  assert.equal(matchesOrderLookup(order, '550e8400-e29b-41d4-a716-446655440000'), true);

  assert.equal(matchesOrderLookup(order, '#SO-1024', '9876543210'), true);
  assert.equal(matchesOrderLookup(order, '#SO-1024', '9999999999'), false);
  assert.equal(matchesOrderLookup(order, '', '9876543210'), true);
  assert.equal(matchesOrderLookup(order, 'SO-9999'), false);
  assert.equal(matchesOrderLookup(order, ''), false);

  assert.equal(
    buildOrderNotFoundMessage('#SO-9999'),
    "No order found for '#SO-9999'. Please check your Order ID (e.g., #SO-1024) from your receipt or email."
  );
});
