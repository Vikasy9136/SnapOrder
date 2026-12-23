import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clearAllCache,
  getCached,
  getOrFetchCached,
  invalidateCachePrefix,
  setCached,
} from './cache';

test('TTL cache returns fresh entries and expires stale entries', () => {
  clearAllCache();
  setCached('stores:list', [{ id: '1' }], 1000, 1000);
  assert.deepEqual(getCached('stores:list', 1500), [{ id: '1' }]);
  assert.equal(getCached('stores:list', 2001), null);
});

test('invalidateCachePrefix removes only matching namespaces', () => {
  clearAllCache();
  setCached('menu:shop-a', ['item1'], 60_000, 1000);
  setCached('menu:shop-b', ['item2'], 60_000, 1000);
  setCached('stores:all', ['shop-a'], 60_000, 1000);

  invalidateCachePrefix('menu:');
  assert.equal(getCached('menu:shop-a', 1500), null);
  assert.equal(getCached('menu:shop-b', 1500), null);
  assert.deepEqual(getCached('stores:all', 1500), ['shop-a']);
});

test('getOrFetchCached deduplicates concurrent reads', async () => {
  clearAllCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, count: calls };
  };

  const [a, b] = await Promise.all([
    getOrFetchCached('dir:test', 60_000, fetcher),
    getOrFetchCached('dir:test', 60_000, fetcher),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
});
