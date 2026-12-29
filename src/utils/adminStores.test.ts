import assert from 'node:assert/strict';
import test from 'node:test';
import type { QrCodeRecord, Shop } from '../types';
import {
  buildActiveQrByStoreMap,
  filterAdminStoreCards,
  formatStoreLocationSummary,
  formatStoreSubscriptionSummary,
  getStoreCategoryBadgeLabel,
  getStoreDisplayStatus,
} from './adminStores';

function makeShop(overrides: Partial<Shop> & Pick<Shop, 'id' | 'name' | 'slug' | 'businessType'>): Shop {
  return {
    tagline: '',
    themeColor: '#FF6B00',
    phoneWhatsApp: '9876543210',
    upiId: 'test@upi',
    address: 'Main Market',
    isOpen: true,
    status: 'active',
    plan: 'monthly',
    tableCount: 0,
    deliverySettings: {
      minOrderAmount: 100,
      freeDeliveryAbove: 500,
      deliveryFeeBelowThreshold: 30,
      homeDeliveryEnabled: true,
      selfPickupEnabled: true,
      dineInEnabled: false,
      estimatedTimeMinutes: 25,
    },
    loyaltySettings: {
      enabled: false,
      pointsPer100: 0,
      pointValueInr: 1,
      minPointsToRedeem: 20,
      maxRedeemPercent: 20,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeQr(overrides: Partial<QrCodeRecord> & Pick<QrCodeRecord, 'id' | 'code'>): QrCodeRecord {
  return {
    status: 'unassigned',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('getStoreCategoryBadgeLabel distinguishes Kirana, Restaurant, and Cafe', () => {
  assert.equal(getStoreCategoryBadgeLabel({ businessType: 'retail', name: 'Gupta General Store', tagline: '' }), 'Kirana');
  assert.equal(getStoreCategoryBadgeLabel({ businessType: 'restaurant', name: 'Spice Garden', tagline: 'North Indian' }), 'Restaurant');
  assert.equal(getStoreCategoryBadgeLabel({ businessType: 'restaurant', name: 'Brew & Bean Cafe', tagline: '' }), 'Cafe');
  assert.equal(getStoreCategoryBadgeLabel({ businessType: 'retail', name: 'Morning Chai House', tagline: '' }), 'Cafe');
});

test('getStoreDisplayStatus maps banned, pending, rejected, active, and inactive cleanly', () => {
  assert.deepEqual(getStoreDisplayStatus({ status: 'active' }), { key: 'active', label: 'Active' });
  assert.deepEqual(getStoreDisplayStatus({ status: 'paused' }), { key: 'inactive', label: 'Inactive' });
  assert.deepEqual(getStoreDisplayStatus({ status: 'paused', approvalStatus: 'pending_approval' }), { key: 'pending', label: 'Pending' });
  assert.deepEqual(getStoreDisplayStatus({ status: 'active', isBanned: true }), { key: 'banned', label: 'Banned' });
  assert.deepEqual(getStoreDisplayStatus({ status: 'paused', approvalStatus: 'rejected' }), { key: 'rejected', label: 'Rejected' });
});

test('buildActiveQrByStoreMap indexes only active assigned QR codes and filterAdminStoreCards searches by QR ID and phone', () => {
  const s1 = makeShop({ id: 's1', name: 'Deep Dairy Farm', slug: 'deep-dairy', businessType: 'retail', phoneWhatsApp: '9820011223', city: 'Pune' });
  const s2 = makeShop({ id: 's2', name: 'Royal Tandoor', slug: 'royal-tandoor', businessType: 'restaurant', phoneWhatsApp: '9988776655', status: 'paused' });
  const s3 = makeShop({ id: 's3', name: 'Bean Spot Cafe', slug: 'bean-spot', businessType: 'restaurant', phoneWhatsApp: '9000111222' });

  const qrMap = buildActiveQrByStoreMap([
    makeQr({ id: 'q1', code: 'aB7k9mQ2', status: 'active', storeId: 's1' }),
    makeQr({ id: 'q2', code: 'xY3p8nR4', status: 'unassigned', storeId: 's2' }),
    makeQr({ id: 'q3', code: 'kM5t2wZ9', status: 'blocked', storeId: 's3' }),
  ]);

  assert.equal(qrMap.get('s1')?.[0].code, 'aB7k9mQ2');
  assert.equal(qrMap.has('s2'), false);
  assert.equal(qrMap.has('s3'), false);

  assert.deepEqual(
    filterAdminStoreCards([s1, s2, s3], { query: '', filter: 'no_qr', activeQrByStore: qrMap }).map((s) => s.id),
    ['s2', 's3']
  );
  assert.deepEqual(
    filterAdminStoreCards([s1, s2, s3], { query: '', filter: 'active', activeQrByStore: qrMap }).map((s) => s.id),
    ['s1', 's3']
  );
  assert.deepEqual(
    filterAdminStoreCards([s1, s2, s3], { query: '', filter: 'restaurant', activeQrByStore: qrMap }).map((s) => s.id),
    ['s2', 's3']
  );
  assert.deepEqual(
    filterAdminStoreCards([s1, s2, s3], { query: '', filter: 'kirana', activeQrByStore: qrMap }).map((s) => s.id),
    ['s1']
  );
  assert.deepEqual(
    filterAdminStoreCards([s1, s2, s3], { query: 'ab7k9mq2', filter: 'all', activeQrByStore: qrMap }).map((s) => s.id),
    ['s1']
  );
  assert.deepEqual(
    filterAdminStoreCards([s1, s2, s3], { query: '998877', filter: 'all', activeQrByStore: qrMap }).map((s) => s.id),
    ['s2']
  );
});

test('formatStoreSubscriptionSummary and formatStoreLocationSummary return concise readable labels', () => {
  const now = Date.parse('2026-12-29T00:00:00.000Z');
  assert.deepEqual(
    formatStoreSubscriptionSummary({ plan: 'yearly', planExpiresAt: '2027-06-01T00:00:00.000Z' }, now),
    { label: 'Yearly · Active', isExpired: false }
  );
  assert.deepEqual(
    formatStoreSubscriptionSummary({ plan: 'trial', planExpiresAt: '2027-01-02T00:00:00.000Z' }, now),
    { label: 'Trial · 4d left', isExpired: false }
  );
  assert.deepEqual(
    formatStoreSubscriptionSummary({ plan: 'monthly', planExpiresAt: '2026-12-20T00:00:00.000Z' }, now),
    { label: 'Monthly · Expired', isExpired: true }
  );
  assert.equal(formatStoreLocationSummary({ area: 'Indiranagar', city: 'Bengaluru', address: 'Shop 1' }), 'Indiranagar, Bengaluru');
  assert.equal(formatStoreLocationSummary({ area: '', city: 'Mumbai', address: 'Shop 1' }), 'Mumbai');
  assert.equal(formatStoreLocationSummary({ area: '', city: '', address: 'Link Road' }), 'Link Road');
});
