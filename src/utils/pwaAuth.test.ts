import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePortalRouteGuard,
  normalizePortalRole,
  resolveDashboardRouteForRole,
  shouldAutoRedirectOnStartup,
} from './pwaAuth';

test('normalizePortalRole maps server app_metadata roles cleanly', () => {
  assert.equal(normalizePortalRole('admin'), 'admin');
  assert.equal(normalizePortalRole('super_admin'), 'admin');
  assert.equal(normalizePortalRole('SUPER_ADMIN'), 'admin');
  assert.equal(normalizePortalRole('reseller'), 'reseller');
  assert.equal(normalizePortalRole('sales_partner'), 'reseller');
  assert.equal(normalizePortalRole('sales_agent'), 'reseller');
  assert.equal(normalizePortalRole('owner'), 'owner');
  assert.equal(normalizePortalRole('store'), 'owner');
  assert.equal(normalizePortalRole('store_owner'), 'owner');
  assert.equal(normalizePortalRole(''), null);
  assert.equal(normalizePortalRole('customer'), null);
});

test('resolveDashboardRouteForRole targets each role dashboard', () => {
  assert.deepEqual(resolveDashboardRouteForRole('admin'), { view: 'admin' });
  assert.deepEqual(resolveDashboardRouteForRole('reseller'), { view: 'sales_portal' });
  assert.deepEqual(resolveDashboardRouteForRole('owner', 'spice-garden'), {
    view: 'dashboard',
    shopSlug: 'spice-garden',
    tab: 'orders',
  });
});

test('shouldAutoRedirectOnStartup redirects entry/auth pages but preserves QR scans & storefronts', () => {
  assert.equal(shouldAutoRedirectOnStartup({ view: 'landing' }), true);
  assert.equal(shouldAutoRedirectOnStartup({ view: 'auth', mode: 'login' }), true);
  assert.equal(
    shouldAutoRedirectOnStartup({ view: 'owner_login', shopSlug: 'spice-garden' }),
    true
  );
  assert.equal(shouldAutoRedirectOnStartup({ view: 'qr_redirect', code: 'aB3dEf9G' }), false);
  assert.equal(
    shouldAutoRedirectOnStartup({ view: 'storefront', shopSlug: 'spice-garden' }),
    false
  );
  assert.equal(shouldAutoRedirectOnStartup({ view: 'privacy' }), false);
  assert.equal(shouldAutoRedirectOnStartup({ view: 'admin' }), false);
});

test('evaluatePortalRouteGuard strictly prevents cross-role dashboard access', () => {
  // Reseller trying to open /mai-hi-hun
  const rToAdmin = evaluatePortalRouteGuard({
    route: { view: 'admin' },
    role: 'reseller',
  });
  assert.equal(rToAdmin.allowed, false);
  assert.deepEqual(rToAdmin.redirectTo, { view: 'sales_portal' });

  // Owner trying to open /mai-hi-hun
  const oToAdmin = evaluatePortalRouteGuard({
    route: { view: 'admin' },
    role: 'owner',
    ownerShopSlug: 'my-shop',
  });
  assert.equal(oToAdmin.allowed, false);
  assert.deepEqual(oToAdmin.redirectTo, {
    view: 'dashboard',
    shopSlug: 'my-shop',
    tab: 'orders',
  });

  // Admin trying to open /sales
  const aToSales = evaluatePortalRouteGuard({
    route: { view: 'sales_portal' },
    role: 'admin',
  });
  assert.equal(aToSales.allowed, false);
  assert.deepEqual(aToSales.redirectTo, { view: 'admin' });

  // Unauthenticated opening /sales is allowed so they see /sales login screen
  const anonToSales = evaluatePortalRouteGuard({
    route: { view: 'sales_portal' },
    role: null,
  });
  assert.equal(anonToSales.allowed, true);

  // Reseller trying to open store dashboard
  const rToStore = evaluatePortalRouteGuard({
    route: { view: 'dashboard', shopSlug: 'my-shop' },
    role: 'reseller',
  });
  assert.equal(rToStore.allowed, false);
  assert.deepEqual(rToStore.redirectTo, { view: 'sales_portal' });

  // Owner opening own store dashboard
  const oToOwn = evaluatePortalRouteGuard({
    route: { view: 'dashboard', shopSlug: 'my-shop' },
    role: 'owner',
    ownerShopSlug: 'my-shop',
  });
  assert.equal(oToOwn.allowed, true);

  // Owner trying to open another store's dashboard
  const oToOther = evaluatePortalRouteGuard({
    route: { view: 'dashboard', shopSlug: 'other-shop' },
    role: 'owner',
    ownerShopSlug: 'my-shop',
  });
  assert.equal(oToOther.allowed, false);
  assert.equal(oToOther.redirectTo?.view, 'owner_login');
});
