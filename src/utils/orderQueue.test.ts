import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeNextQueuePosition,
  estimateWaitMinutes,
  formatQueueCode,
  generateIdempotencyKey,
  OrderSubmissionQueue,
  sortOrdersByQueueAndTime,
} from './orderQueue';
import type { Order } from '../types';

test('generateIdempotencyKey creates unique UUID-formatted keys', () => {
  const a = generateIdempotencyKey();
  const b = generateIdempotencyKey();
  assert.notEqual(a, b);
  assert.match(a, /^[0-9a-f-]{36}$/i);
});

test('formatQueueCode and computeNextQueuePosition assign daily sequential tokens', () => {
  assert.equal(formatQueueCode(3), '#Q-03');
  assert.equal(formatQueueCode(12), '#Q-12');
  const now = new Date('2026-12-23T06:00:00Z'); // 2026-12-23 IST
  const pos = computeNextQueuePosition(
    [
      {
        shopId: 's1',
        queueDate: '2026-12-23',
        queuePosition: 2,
        createdAt: '2026-12-23T05:00:00Z',
      },
      {
        shopId: 's1',
        queueDate: '2026-12-22', // yesterday — must reset
        queuePosition: 19,
        createdAt: '2026-12-22T12:00:00Z',
      },
      {
        shopId: 's2', // different store
        queueDate: '2026-12-23',
        queuePosition: 9,
        createdAt: '2026-12-23T05:10:00Z',
      },
    ],
    's1',
    now
  );
  assert.equal(pos, 3);
});

test('estimateWaitMinutes adds queue delay and busy mode extra minutes', () => {
  assert.equal(estimateWaitMinutes(2, 15, 0), 25);
  assert.equal(estimateWaitMinutes(2, 15, 15), 40);
});

test('OrderSubmissionQueue serializes tasks and retries transient network errors', async () => {
  const queue = new OrderSubmissionQueue({
    maxRetries: 2,
    baseDelayMs: 5,
    delayFn: async () => undefined,
  });
  const events: string[] = [];
  let flakyTries = 0;

  const p1 = queue.enqueue(async () => {
    events.push('p1-start');
    await new Promise((r) => setTimeout(r, 10));
    events.push('p1-end');
    return 'one';
  });
  const p2 = queue.enqueue(async () => {
    flakyTries += 1;
    events.push(`p2-try-${flakyTries}`);
    if (flakyTries < 2) {
      throw new Error('Network fetch timeout');
    }
    return 'two';
  });

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, 'one');
  assert.equal(r2, 'two');
  assert.deepEqual(events, ['p1-start', 'p1-end', 'p2-try-1', 'p2-try-2']);
});

test('sortOrdersByQueueAndTime orders same-day tickets sequentially', () => {
  const base = {
    shopId: 's1',
    customerName: 'Test',
    customerPhone: '9876543210',
    customerAddress: 'Addr',
    fulfillmentType: 'home_delivery' as const,
    paymentMethod: 'cod' as const,
    status: 'new' as const,
    items: [],
    subtotal: 100,
    deliveryFee: 0,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscount: 0,
    loyaltyPointsEarned: 0,
    totalAmount: 100,
  };
  const sorted = sortOrdersByQueueAndTime([
    { ...base, id: 'b', orderCode: 'ORD-2', queueDate: '2026-12-23', queuePosition: 2, createdAt: '2026-12-23T06:05:00Z' },
    { ...base, id: 'a', orderCode: 'ORD-1', queueDate: '2026-12-23', queuePosition: 1, createdAt: '2026-12-23T06:00:00Z' },
  ] as Order[]);
  assert.equal(sorted[0].id, 'a');
  assert.equal(sorted[1].id, 'b');
});
