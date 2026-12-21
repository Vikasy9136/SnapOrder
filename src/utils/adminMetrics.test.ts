import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdminOverview } from './adminMetrics';
import { SEED_DATABASE } from '../data/seedData';

test('computeAdminOverview calculates dynamic GMV, MRR, active stores, and daily series', () => {
  const { shops, orders, campaigns } = SEED_DATABASE;
  const overview = computeAdminOverview(shops, orders, campaigns, 7);

  assert.equal(overview.totalStores, shops.length);
  assert.equal(overview.activeStores + overview.pausedStores, shops.length);
  assert.equal(overview.dailySeries.length, 7);

  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const expectedGMV = Math.round(validOrders.reduce((s, o) => s + o.totalAmount, 0));
  assert.equal(overview.totalOrders, validOrders.length);
  assert.equal(overview.totalGMV, expectedGMV);
  assert.ok(overview.estimatedMRR > 0);
  assert.equal(overview.storePerformance.length, shops.length);
  assert.equal(overview.planBreakdown.reduce((s, p) => s + p.count, 0), shops.length);
});
