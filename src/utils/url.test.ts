import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAppUrl,
  buildDisplayStoreUrl,
  buildStoreUrl,
  getBaseUrl,
  getDisplayHost,
} from './url';

test('getBaseUrl returns empty string when env and window are absent (no static domain)', () => {
  assert.equal(getBaseUrl(), '');
});

test('getDisplayHost strips protocol and trailing slashes', () => {
  assert.equal(getDisplayHost('https://myshop.example.org/'), 'myshop.example.org');
  assert.equal(getDisplayHost('http://shop.local:3000///'), 'shop.local:3000');
  assert.equal(getDisplayHost(''), '');
});

test('buildAppUrl joins origin and path cleanly without double slashes', () => {
  assert.equal(
    buildAppUrl('/q/aB7k9mQ2', 'https://orders.custom.in/'),
    'https://orders.custom.in/q/aB7k9mQ2'
  );
  assert.equal(buildAppUrl('sales', 'https://orders.custom.in'), 'https://orders.custom.in/sales');
  assert.equal(buildAppUrl('/sales', ''), '/sales');
});

test('buildStoreUrl and buildDisplayStoreUrl handle slugs without hardcoded domains', () => {
  assert.equal(
    buildStoreUrl('sharma-kirana', 'https://orders.custom.in/'),
    'https://orders.custom.in/sharma-kirana'
  );
  assert.equal(
    buildDisplayStoreUrl('sharma-kirana', 'https://orders.custom.in/'),
    'orders.custom.in/sharma-kirana'
  );
  assert.equal(buildDisplayStoreUrl('sharma-kirana', ''), '/sharma-kirana');
});
