import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order, Product, Shop } from '../types';
import {
  buildStoreUpiUri,
  buildSubOrderCode,
  generateGroupOrderId,
  getOrderStepperIndex,
  groupCartByStore,
  groupOrdersByGroupId,
  isCombinedMultiStoreCart,
  isStoreUpiConfigured,
  tagCartItemWithStore,
} from './splitOrders';

const shopA: Shop = {
  id: 'shop-a',
  slug: 'sharma-kirana',
  name: 'Sharma Kirana',
  tagline: 'Groceries',
  businessType: 'retail',
  themeColor: '#0C831F',
  phoneWhatsApp: '9876543210',
  upiId: 'sharma@okaxis',
  address: 'MG Road',
  isOpen: true,
  status: 'active',
  plan: 'monthly',
  tableCount: 0,
  latitude: 12.972,
  longitude: 77.595,
  deliverySettings: {
    minOrderAmount: 0,
    freeDeliveryAbove: 500,
    deliveryFeeBelowThreshold: 30,
    homeDeliveryEnabled: true,
    selfPickupEnabled: true,
    dineInEnabled: false,
    estimatedTimeMinutes: 20,
  },
  loyaltySettings: { enabled: true, pointsPer100: 5, pointValueInr: 1, minPointsToRedeem: 20, maxRedeemPercent: 25 },
  createdAt: '2026-01-01T00:00:00.000Z',
};

const shopB: Shop = {
  ...shopA,
  id: 'shop-b',
  slug: 'spice-hub',
  name: 'Spice Hub',
  businessType: 'restaurant',
  upiId: 'spicehub@ybl',
  latitude: 12.98,
  longitude: 77.595,
  deliverySettings: { ...shopA.deliverySettings, freeDeliveryAbove: 200, deliveryFeeBelowThreshold: 40 },
};

const prodA: Product = {
  id: 'pa',
  shopId: 'shop-a',
  category: 'Staples',
  name: 'Rice',
  description: 'Basmati',
  price: 200,
  unit: '2 kg',
  dietary: 'veg',
  inStock: true,
};

const prodB: Product = {
  id: 'pb',
  shopId: 'shop-b',
  category: 'Mains',
  name: 'Paneer Tikka',
  description: 'Smoky',
  price: 290,
  unit: '1 plate',
  dietary: 'veg',
  inStock: true,
};

test('groups multi-store cart items with separate subtotals and delivery fees', () => {
  const single = [tagCartItemWithStore(prodA, shopA, 2)];
  assert.equal(isCombinedMultiStoreCart(single), false);

  const multi = [
    tagCartItemWithStore(prodA, shopA, 1), // 200 + 30 fee = 230
    tagCartItemWithStore(prodB, shopB, 1), // 290 + 0 fee = 290
  ];
  assert.equal(isCombinedMultiStoreCart(multi), true);

  const groups = groupCartByStore(multi, [shopA, shopB], {
    latitude: 12.9716,
    longitude: 77.5946,
    label: 'Center',
    updatedAt: '',
  });
  assert.equal(groups.length, 2);
  assert.equal(groups[0].storeId, 'shop-a');
  assert.equal(groups[0].subtotal, 200);
  assert.equal(groups[0].deliveryCalc.deliveryFee, 30);
  assert.equal(groups[0].grandTotal, 230);
  assert.equal(groups[1].storeId, 'shop-b');
  assert.equal(groups[1].subtotal, 290);
  assert.equal(groups[1].deliveryCalc.deliveryFee, 0);
  assert.equal(groups[1].grandTotal, 290);
});

test('builds linked sub-order codes, store-specific UPI URIs, and tracking step indexes', () => {
  assert.equal(buildSubOrderCode('SO-1082', 0), 'SO-1082-A');
  assert.equal(buildSubOrderCode('#SO-1082', 1), 'SO-1082-B');

  const groupIds = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const gid = generateGroupOrderId(0, 1700000000000);
    assert.match(gid, /^SO-\d+-[2-9A-HJ-NP-Z]{4}$/);
    groupIds.add(gid);
  }
  assert.equal(groupIds.size, 30);

  const uri = buildStoreUpiUri({ upiId: 'spicehub@ybl', storeName: 'Spice Hub', amount: 290, orderCode: 'SO-1082-B' });
  assert.equal(
    uri,
    'upi://pay?pa=spicehub@ybl&pn=Spice%20Hub&am=290.00&cu=INR&tn=Order%20SO-1082-B'
  );
  assert.equal(uri.includes('%40'), false);
  assert.equal(isStoreUpiConfigured('spicehub@ybl'), true);
  assert.equal(isStoreUpiConfigured('  merchant.1@okaxis  '), true);
  assert.equal(isStoreUpiConfigured(''), false);
  assert.equal(isStoreUpiConfigured('not-a-upi'), false);
  assert.equal(isStoreUpiConfigured('a@b'), false);
  assert.equal(isStoreUpiConfigured('bad upi@ybl'), false);

  assert.equal(getOrderStepperIndex('new'), 0);
  assert.equal(getOrderStepperIndex('preparing'), 1);
  assert.equal(getOrderStepperIndex('out_for_delivery'), 2);
  assert.equal(getOrderStepperIndex('delivered'), 3);
  assert.equal(getOrderStepperIndex('cancelled'), -1);
});

test('groupOrdersByGroupId clusters linked sub-orders together', () => {
  const mk = (id: string, code: string, grp?: string): Order => ({
    id,
    orderCode: code,
    groupOrderId: grp,
    shopId: 'shop-a',
    customerName: 'Asha',
    customerPhone: '9876543210',
    customerAddress: 'MG Rd',
    fulfillmentType: 'home_delivery',
    paymentMethod: 'upi',
    paymentStatus: 'pending_verification',
    status: 'new',
    items: [],
    subtotal: 100,
    deliveryFee: 0,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscount: 0,
    loyaltyPointsEarned: 0,
    totalAmount: 100,
    createdAt: '2026-12-23T10:00:00.000Z',
  });
  const clustered = groupOrdersByGroupId([
    mk('1', 'SO-1082-A', 'SO-1082'),
    mk('2', 'SO-1082-B', 'SO-1082'),
    mk('3', 'SO-1090', undefined),
  ]);
  assert.equal(clustered.length, 2);
  const split = clustered.find((c) => c.groupOrderId === 'SO-1082');
  assert.equal(split?.orders.length, 2);
});
