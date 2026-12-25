import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order, StoreBanner } from '../types';
import {
  computeStorePerformance,
  filterActiveBanners,
  formatOfferBadge,
  isOfferCurrentlyValid,
  isSafeBannerLink,
} from './adminStoreAnalytics';

const nowMs = Date.parse('2026-12-25T10:00:00.000Z');

const sampleOrders: Order[] = [
  {
    id: 'o1',
    orderCode: 'GS-1001',
    shopId: 's1',
    customerName: 'A',
    customerPhone: '9876543210',
    customerAddress: '',
    fulfillmentType: 'home_delivery',
    paymentMethod: 'upi',
    status: 'delivered',
    items: [
      { productId: 'p1', name: 'Amul Milk', price: 30, quantity: 3, unit: '500ml', dietary: 'veg' },
      { productId: 'p2', name: 'Bread', price: 45, quantity: 1, unit: 'pack', dietary: 'veg' },
    ],
    subtotal: 135,
    deliveryFee: 0,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscount: 0,
    loyaltyPointsEarned: 1,
    totalAmount: 135,
    createdAt: '2026-12-25T05:00:00.000Z',
  },
  {
    id: 'o2',
    orderCode: 'GS-1002',
    shopId: 's1',
    customerName: 'B',
    customerPhone: '9876543211',
    customerAddress: '',
    fulfillmentType: 'self_pickup',
    paymentMethod: 'cod',
    status: 'cancelled',
    items: [
      { productId: 'p1', name: 'Amul Milk', price: 30, quantity: 10, unit: '500ml', dietary: 'veg' },
    ],
    subtotal: 300,
    deliveryFee: 0,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscount: 0,
    loyaltyPointsEarned: 0,
    totalAmount: 300,
    createdAt: '2026-12-25T06:00:00.000Z',
  },
  {
    id: 'o3',
    orderCode: 'GS-1003',
    shopId: 's1',
    customerName: 'C',
    customerPhone: '9876543212',
    customerAddress: '',
    fulfillmentType: 'home_delivery',
    paymentMethod: 'upi',
    status: 'preparing',
    items: [
      { productId: 'p1', name: 'Amul Milk', price: 30, quantity: 2, unit: '500ml', dietary: 'veg' },
    ],
    subtotal: 60,
    deliveryFee: 20,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscount: 0,
    loyaltyPointsEarned: 0,
    totalAmount: 80,
    createdAt: '2026-12-23T08:00:00.000Z',
  },
];

test('computeStorePerformance excludes cancelled orders and ranks top items', () => {
  const perf = computeStorePerformance(sampleOrders, nowMs);
  assert.equal(perf.totalRevenue, 215);
  assert.equal(perf.totalOrders, 2);
  assert.equal(perf.cancelledOrders, 1);
  assert.equal(perf.avgOrderValue, 108);
  assert.equal(perf.topItems[0].name, 'Amul Milk');
  assert.equal(perf.topItems[0].quantitySold, 5);
  assert.equal(perf.topItems[0].revenue, 150);
  assert.equal(perf.dailyTrend7d.length, 7);
});

test('offer validity and badge formatting support percent and flat promos', () => {
  assert.equal(isOfferCurrentlyValid({ isActive: true }, nowMs), true);
  assert.equal(
    isOfferCurrentlyValid({ isActive: true, expiresAt: '2026-12-20T00:00:00.000Z' }, nowMs),
    false
  );
  assert.equal(isOfferCurrentlyValid({ isActive: false }, nowMs), false);
  assert.equal(
    formatOfferBadge({ discountType: 'flat', discountValue: 50, discountPercent: 0 }),
    'FLAT ₹50 OFF'
  );
  assert.equal(
    formatOfferBadge({ discountType: 'percent', discountValue: 15, discountPercent: 15 }),
    '15% OFF'
  );
});

test('filterActiveBanners filters by active flag and placement while sorting', () => {
  const banners: StoreBanner[] = [
    { id: '1', storeId: 's1', headline: 'B', subtext: '', placement: 'top', isActive: true, sortOrder: 2, createdAt: '' },
    { id: '2', storeId: 's1', headline: 'A', subtext: '', placement: 'top', isActive: true, sortOrder: 1, createdAt: '' },
    { id: '3', storeId: 's1', headline: 'Hidden', subtext: '', placement: 'top', isActive: false, sortOrder: 0, createdAt: '' },
    { id: '4', storeId: 's1', headline: 'Mid', subtext: '', placement: 'middle', isActive: true, sortOrder: 1, createdAt: '' },
  ];
  assert.deepEqual(
    filterActiveBanners(banners, 'top').map((b) => b.id),
    ['2', '1']
  );
  assert.deepEqual(
    filterActiveBanners(banners, 'middle').map((b) => b.id),
    ['4']
  );
  assert.equal(isSafeBannerLink('https://snaporder.ai.studio/offer'), true);
  assert.equal(isSafeBannerLink('javascript:alert(1)'), false);
});
