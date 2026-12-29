import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateLocalSlugAvailability,
  generateSlugCandidates,
  getShopInitials,
  sanitizeSlugTyping,
} from './slugCheck';

test('sanitizeSlugTyping allows lowercase letters, numbers, and single hyphens only', () => {
  assert.equal(sanitizeSlugTyping('Sharma Kirana Store!'), 'sharma-kirana-store');
  assert.equal(sanitizeSlugTyping('  Cafe   24/7  '), 'cafe-247-');
  assert.equal(sanitizeSlugTyping('spice--garden-'), 'spice-garden-');
});

test('evaluateLocalSlugAvailability blocks reserved, invalid, and taken slugs while excluding currentStoreId', () => {
  const existing = [
    { id: 'shop-1', slug: 'sharma-kirana' },
    { id: 'shop-2', slug: 'spice-garden' },
  ];

  assert.equal(evaluateLocalSlugAvailability('mai-hi-hun', existing).status, 'reserved');
  assert.equal(evaluateLocalSlugAvailability('sales-partner', existing).status, 'reserved');
  assert.equal(evaluateLocalSlugAvailability('reseller', existing).status, 'reserved');
  assert.equal(evaluateLocalSlugAvailability('referrals', existing).status, 'reserved');
  assert.equal(evaluateLocalSlugAvailability('stores', existing).status, 'reserved');
  assert.equal(evaluateLocalSlugAvailability('settings', existing).status, 'reserved');
  assert.equal(evaluateLocalSlugAvailability('signup', existing).status, 'reserved');

  assert.equal(evaluateLocalSlugAvailability('a', existing).status, 'invalid');
  assert.equal(evaluateLocalSlugAvailability('sharma-kirana', existing).status, 'taken');
  assert.equal(evaluateLocalSlugAvailability('sharma-kirana', existing, 'shop-1').status, 'available');

  const ok = evaluateLocalSlugAvailability('fresh-mart-24', existing);
  assert.equal(ok.status, 'available');
  assert.equal(ok.message, '✓ Available (duklo.in/fresh-mart-24)');
});

test('getShopInitials derives clean 2-letter avatar fallbacks', () => {
  assert.equal(getShopInitials('Sharma Kirana Store'), 'SK');
  assert.equal(getShopInitials('Duklo'), 'DU');
  assert.equal(getShopInitials(''), 'DK');
});

test('generateSlugCandidates creates clean smart variations excluding current slug', () => {
  const list = generateSlugCandidates('Sharma Cafe', 'Mumbai', 'sharma-cafe');
  assert.ok(list.includes('sharma-cafe-mumbai'));
  assert.ok(list.includes('the-sharma-cafe'));
  assert.ok(list.includes('sharma-cafe-1'));
  assert.ok(!list.includes('sharma-cafe'));
});
