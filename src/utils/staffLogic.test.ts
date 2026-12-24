import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order, Shop, StoreStaff, SubscriptionPlanRecord, WaiterRequest } from '../types';
import {
  computeNextWaiterQueuePosition,
  formatWaiterQueueCode,
  getStaffLandingView,
  getStoreStaffQuota,
  matchStaffCredentials,
  recalculateQueueEtas,
  resolvePlanMaxStaff,
  sortWaiterRequestsFifo,
  validateStaffPin,
} from './staffLogic';
import { buildKotHtmlDocument, escapeKotHtml, getKotOrderTypeLabel } from './printKOT';

const TRIAL_PLAN: SubscriptionPlanRecord = {
  id: 'p-trial',
  name: 'Starter Trial',
  description: '',
  priceInr: 0,
  billingCycle: 'trial',
  durationDays: 14,
  maxProducts: 25,
  maxStaff: 1,
  customThemesAllowed: false,
  features: [],
  isActive: true,
  sortOrder: 0,
  createdAt: '2026-01-01T00:00:00Z',
};

const GROWTH_PLAN: SubscriptionPlanRecord = {
  ...TRIAL_PLAN,
  id: 'p-growth',
  name: 'Growth Plan',
  priceInr: 499,
  billingCycle: 'monthly',
  maxStaff: 5,
};

const PRO_PLAN: SubscriptionPlanRecord = {
  ...TRIAL_PLAN,
  id: 'p-pro',
  name: 'Pro Plan',
  priceInr: 999,
  billingCycle: 'monthly',
  maxStaff: 20,
};

const BASE_SHOP: Shop = {
  id: 'shop-1',
  slug: 'spice-hub',
  name: 'Spice Hub',
  tagline: '',
  businessType: 'restaurant',
  themeColor: '#FF6B00',
  phoneWhatsApp: '9876543210',
  upiId: 'spice@upi',
  address: 'MG Road',
  isOpen: true,
  status: 'active',
  plan: 'trial',
  planId: 'p-trial',
  enableTableOrdering: true,
  tableCount: 8,
  deliverySettings: {
    minOrderAmount: 0,
    freeDeliveryAbove: 500,
    deliveryFeeBelowThreshold: 40,
    homeDeliveryEnabled: true,
    selfPickupEnabled: true,
    dineInEnabled: true,
    estimatedTimeMinutes: 15,
  },
  loyaltySettings: {
    enabled: false,
    pointsPer100: 5,
    pointValueInr: 1,
    minPointsToRedeem: 50,
    maxRedeemPercent: 20,
  },
  createdAt: '2026-01-01T00:00:00Z',
};

test('resolvePlanMaxStaff enforces Trial=1, Growth=5, Pro=20 and falls back cleanly', () => {
  assert.equal(resolvePlanMaxStaff(TRIAL_PLAN), 1);
  assert.equal(resolvePlanMaxStaff(GROWTH_PLAN), 5);
  assert.equal(resolvePlanMaxStaff(PRO_PLAN), 20);
  assert.equal(resolvePlanMaxStaff({ ...TRIAL_PLAN, maxStaff: undefined }), 1);
  assert.equal(resolvePlanMaxStaff({ ...GROWTH_PLAN, maxStaff: undefined }), 5);
  assert.equal(resolvePlanMaxStaff({ ...PRO_PLAN, maxStaff: undefined }), 20);
});

test('getStoreStaffQuota locks adding staff once active count reaches plan max', () => {
  const staff: StoreStaff[] = [
    {
      id: 'st-1',
      storeId: 'shop-1',
      name: 'Raju Chef',
      email: 'raju@spice.in',
      phone: '9999911111',
      role: 'chef',
      pinCode: '1234',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];
  const trialQuota = getStoreStaffQuota(BASE_SHOP, [TRIAL_PLAN, GROWTH_PLAN, PRO_PLAN], staff);
  assert.equal(trialQuota.activeCount, 1);
  assert.equal(trialQuota.maxAllowed, 1);
  assert.equal(trialQuota.isAtLimit, true);
  assert.equal(trialQuota.canAddMore, false);

  const growthQuota = getStoreStaffQuota(
    { ...BASE_SHOP, plan: 'monthly', planId: 'p-growth' },
    [TRIAL_PLAN, GROWTH_PLAN, PRO_PLAN],
    staff
  );
  assert.equal(growthQuota.maxAllowed, 5);
  assert.equal(growthQuota.canAddMore, true);
});

test('validateStaffPin and matchStaffCredentials support 4-6 digit PIN and role routing', () => {
  assert.equal(validateStaffPin('123').valid, false);
  assert.equal(validateStaffPin('12a4').valid, false);
  assert.equal(validateStaffPin('4321').valid, true);
  assert.equal(validateStaffPin('123456').valid, true);

  const staff: StoreStaff[] = [
    {
      id: 'st-1',
      storeId: 'shop-1',
      name: 'Raju',
      email: 'raju@spice.in',
      phone: '9999911111',
      role: 'chef',
      pinCode: '4321',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'st-2',
      storeId: 'shop-1',
      name: 'Amit',
      email: 'amit@spice.in',
      phone: '9999922222',
      role: 'waiter',
      pinCode: '5678',
      isActive: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];
  assert.equal(matchStaffCredentials(staff, 'shop-1', '9999911111', '4321')?.id, 'st-1');
  assert.equal(matchStaffCredentials(staff, 'shop-1', 'RAJU@SPICE.IN', '4321')?.id, 'st-1');
  assert.equal(matchStaffCredentials(staff, 'shop-1', '9999911111', '0000'), null);
  assert.equal(matchStaffCredentials(staff, 'shop-1', '9999922222', '5678'), null); // inactive
  assert.equal(getStaffLandingView('chef'), 'chef_kds');
  assert.equal(getStaffLandingView('waiter'), 'waiter_panel');
  assert.equal(getStaffLandingView('cashier'), 'dashboard');
});

test('waiter requests FIFO queue codes and next position increment correctly', () => {
  const requests: WaiterRequest[] = [
    {
      id: 'wr-2',
      storeId: 'shop-1',
      tableNumber: '5',
      requestItems: ['Water'],
      customNote: '',
      status: 'pending',
      queuePosition: 2,
      createdAt: '2026-01-01T10:05:00Z',
    },
    {
      id: 'wr-1',
      storeId: 'shop-1',
      tableNumber: '2',
      requestItems: ['Bring Bill'],
      customNote: '',
      status: 'pending',
      queuePosition: 1,
      createdAt: '2026-01-01T10:01:00Z',
    },
    {
      id: 'wr-3',
      storeId: 'shop-1',
      tableNumber: '1',
      requestItems: ['Clean Table'],
      customNote: '',
      status: 'completed',
      queuePosition: 1,
      createdAt: '2026-01-01T09:50:00Z',
    },
  ];
  const sorted = sortWaiterRequestsFifo(requests);
  assert.equal(sorted[0].id, 'wr-1');
  assert.equal(sorted[1].id, 'wr-2');
  assert.equal(sorted[2].id, 'wr-3');
  assert.equal(computeNextWaiterQueuePosition(requests, 'shop-1'), 3);
  assert.equal(formatWaiterQueueCode(2), '#W-02');
});

test('recalculateQueueEtas cascades prep time and busy buffer to subsequent orders', () => {
  const makeOrder = (id: string, q: number, prep: number): Order => ({
    id,
    orderCode: `SO-${q}`,
    shopId: 'shop-1',
    customerName: 'Guest',
    customerPhone: '9876543210',
    customerAddress: '',
    fulfillmentType: 'dine_in',
    tableNumber: String(q),
    paymentMethod: 'cod',
    status: 'new',
    items: [],
    subtotal: 100,
    deliveryFee: 0,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscount: 0,
    loyaltyPointsEarned: 0,
    totalAmount: 100,
    queuePosition: q,
    prepTimeMins: prep,
    createdAt: `2026-01-01T10:0${q}:00Z`,
  });
  const etas = recalculateQueueEtas(
    [makeOrder('o1', 1, 10), makeOrder('o2', 2, 20), makeOrder('o3', 3, 15)],
    'shop-1',
    15,
    10
  );
  // avgPrep = (10+20+15)/3 = 15; busy = 10
  assert.equal(etas.get('o1'), 20); // 10 + 0*15 + 10
  assert.equal(etas.get('o2'), 45); // 20 + 1*15 + 10
  assert.equal(etas.get('o3'), 55); // 15 + 2*15 + 10
});

test('buildKotHtmlDocument safely escapes HTML and renders thermal/A4 formats', () => {
  assert.equal(escapeKotHtml('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;');
  const order: Order = {
    id: 'o1',
    orderCode: 'SO-101',
    shopId: 'shop-1',
    customerName: 'Aman',
    customerPhone: '9876543210',
    customerAddress: '',
    tableNumber: '4',
    fulfillmentType: 'dine_in',
    paymentMethod: 'upi',
    status: 'new',
    items: [
      {
        productId: 'p1',
        name: 'Paneer Tikka <spicy>',
        price: 250,
        quantity: 2,
        unit: 'plate',
        dietary: 'veg',
      },
    ],
    subtotal: 500,
    deliveryFee: 0,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscount: 0,
    loyaltyPointsEarned: 0,
    totalAmount: 500,
    queuePosition: 3,
    notes: 'No onion & less oil',
    prepTimeMins: 20,
    createdAt: '2026-01-01T12:00:00Z',
  };
  assert.equal(getKotOrderTypeLabel(order), 'TABLE #4');
  const html58 = buildKotHtmlDocument(order, BASE_SHOP, 'thermal_58');
  assert.ok(html58.includes('58mm'));
  assert.ok(html58.includes('#Q-03'));
  assert.ok(html58.includes('Paneer Tikka &lt;spicy&gt;'));
  assert.ok(html58.includes('No onion &amp; less oil'));
  const htmlA4 = buildKotHtmlDocument(order, BASE_SHOP, 'normal_a4');
  assert.ok(htmlA4.includes('A5 portrait'));
});
