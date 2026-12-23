import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product, Shop } from '../types';
import {
  doesShopDeliverToLocation,
  findNearbyMatchingProducts,
  formatDistanceLabel,
  getDistanceKm,
  isValidIndianPincode,
  normalizeProductName,
  sortShopsByDistance,
} from './geo';

const baseShop = (overrides: Partial<Shop>): Shop => ({
  id: 's1',
  slug: 'shop-1',
  name: 'Shop 1',
  tagline: 'Tag',
  businessType: 'retail',
  themeColor: '#0C831F',
  phoneWhatsApp: '9876543210',
  upiId: 's1@okaxis',
  address: 'Main Rd',
  isOpen: true,
  status: 'active',
  plan: 'monthly',
  tableCount: 0,
  deliverySettings: {
    minOrderAmount: 0,
    freeDeliveryAbove: 499,
    deliveryFeeBelowThreshold: 30,
    homeDeliveryEnabled: true,
    selfPickupEnabled: true,
    dineInEnabled: false,
    estimatedTimeMinutes: 25,
  },
  loyaltySettings: {
    enabled: true,
    pointsPer100: 5,
    pointValueInr: 1,
    minPointsToRedeem: 20,
    maxRedeemPercent: 25,
  },
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const baseProduct = (overrides: Partial<Product>): Product => ({
  id: 'p1',
  shopId: 's1',
  category: 'Dairy',
  name: 'Amul Gold Milk 1L',
  description: 'Full cream milk',
  price: 68,
  unit: '1 L',
  dietary: 'veg',
  inStock: true,
  ...overrides,
});

test('getDistanceKm computes accurate Haversine distance', () => {
  // ~1.1 km between two Bengaluru coordinates
  const d = getDistanceKm(12.9716, 77.5946, 12.9816, 77.5946);
  assert.ok(d >= 1.0 && d <= 1.2, `Expected ~1.1km, got ${d}`);
  assert.equal(getDistanceKm(12.9716, 77.5946, 12.9716, 77.5946), 0);
  assert.equal(formatDistanceLabel(1.24), '1.2 km away');
  assert.equal(formatDistanceLabel(0.02, ''), '0.1 km');
});

test('sortShopsByDistance orders nearest first and checks delivery radius', () => {
  const userLoc = { latitude: 12.9716, longitude: 77.5946, label: 'MG Road', updatedAt: '2026-01-01' };
  const far = baseShop({ id: 'far', slug: 'far', name: 'Far Mart', latitude: 13.06, longitude: 77.5946, deliveryRadiusKm: 5 });
  const near = baseShop({ id: 'near', slug: 'near', name: 'Near Mart', latitude: 12.978, longitude: 77.5946, deliveryRadiusKm: 3 });
  const noGps = baseShop({ id: 'nogps', slug: 'nogps', name: 'No GPS', pincode: '560001' });

  const sorted = sortShopsByDistance([far, noGps, near], userLoc);
  assert.deepEqual(sorted.map((x) => x.shop.id), ['near', 'far', 'nogps']);
  assert.equal(sorted[0].deliversHere, true);
  assert.equal(sorted[1].deliversHere, false);
  assert.equal(doesShopDeliverToLocation(noGps, { pincode: '560001', label: 'PIN 560001', updatedAt: '' }), true);
  assert.equal(isValidIndianPincode('560038'), true);
  assert.equal(isValidIndianPincode('001234'), false);
});

test('findNearbyMatchingProducts matches normalized names and ranks nearest in-stock stores', () => {
  assert.equal(normalizeProductName('Amul Gold Milk 1L!'), 'amul gold milk');

  const userLoc = { latitude: 12.9716, longitude: 77.5946, label: 'Center', updatedAt: '' };
  const cur = baseShop({ id: 'cur', slug: 'cur' });
  const near = baseShop({ id: 'near', slug: 'near', name: 'Near Dairy', latitude: 12.975, longitude: 77.5946 });
  const far = baseShop({ id: 'far', slug: 'far', name: 'Far Dairy', latitude: 13.01, longitude: 77.5946 });
  const paused = baseShop({ id: 'paused', slug: 'paused', name: 'Paused Dairy', status: 'paused', latitude: 12.972, longitude: 77.5946 });

  const matches = findNearbyMatchingProducts({
    targetProduct: { name: 'Amul Gold Milk 500ml', category: 'Dairy' },
    currentShopId: 'cur',
    allShops: [cur, far, near, paused],
    allProducts: [
      baseProduct({ id: 'p-cur', shopId: 'cur', inStock: false }),
      baseProduct({ id: 'p-far', shopId: 'far', price: 66 }),
      baseProduct({ id: 'p-near', shopId: 'near', price: 70 }),
      baseProduct({ id: 'p-paused', shopId: 'paused', price: 60 }),
      baseProduct({ id: 'p-oos', shopId: 'near', name: 'Amul Gold Milk 1L', inStock: false }),
    ],
    customerLocation: userLoc,
    maxResults: 3,
  });

  assert.equal(matches.length, 2);
  assert.equal(matches[0].shop.id, 'near');
  assert.equal(matches[1].shop.id, 'far');
});
