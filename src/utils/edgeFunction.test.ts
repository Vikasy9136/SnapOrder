import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEdgeFunctionSlug } from './edgeFunction';

test('returns fallback when env var is missing, blank, or slash-only', () => {
  assert.equal(normalizeEdgeFunctionSlug(undefined, 'smooth-endpoint'), 'smooth-endpoint');
  assert.equal(normalizeEdgeFunctionSlug(null, 'hyper-handler'), 'hyper-handler');
  assert.equal(normalizeEdgeFunctionSlug('   ', 'bright-action'), 'bright-action');
  assert.equal(normalizeEdgeFunctionSlug('///', 'smooth-endpoint'), 'smooth-endpoint');
});

test('keeps bare slugs and strips surrounding slashes or query params', () => {
  assert.equal(normalizeEdgeFunctionSlug('smooth-endpoint', 'fallback'), 'smooth-endpoint');
  assert.equal(normalizeEdgeFunctionSlug(' /hyper-handler/ ', 'fallback'), 'hyper-handler');
  assert.equal(normalizeEdgeFunctionSlug('bright-action?v=1', 'fallback'), 'bright-action');
});

test('extracts bare slug when a full Supabase Edge Function URL is provided', () => {
  assert.equal(
    normalizeEdgeFunctionSlug(
      'https://pvvylnojlhwokcuvkgeh.supabase.co/functions/v1/smooth-endpoint',
      'fallback'
    ),
    'smooth-endpoint'
  );
  assert.equal(
    normalizeEdgeFunctionSlug(
      'https://pvvylnojlhwokcuvkgeh.supabase.co/functions/v1/hyper-handler/',
      'fallback'
    ),
    'hyper-handler'
  );
  assert.equal(
    normalizeEdgeFunctionSlug(
      'https://pvvylnojlhwokcuvkgeh.supabase.co/functions/v1/bright-action?test=1#top',
      'fallback'
    ),
    'bright-action'
  );
  assert.equal(
    normalizeEdgeFunctionSlug('/functions/v1/smooth-endpoint/', 'fallback'),
    'smooth-endpoint'
  );
});
