import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product, Shop } from '../types';
import {
  buildGoogleMapsNavigationUrl,
  buildGoogleMapsUrl,
  doesShopDeliverToLocation,
  filterShopsByLocationRadius,
  findNearbyMatchingProducts,
  formatDistanceLabel,
  formatGeolocationError,
  getDistanceKm,
  isValidIndianPincode,
  normalizeProductName,
  parseNominatimReversePayload,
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

test('doesShopDeliverToLocation matches area/city/address bidirectionally when GPS is absent', () => {
  const shop = baseShop({
    id: 'noida-1',
    slug: 'noida-1',
    area: 'Sector 62',
    city: 'Noida',
    address: 'Block B, Sector 62, Near Metro Station, Noida',
  });

  assert.equal(
    doesShopDeliverToLocation(shop, { area: 'Sector 62', label: 'Sector 62', updatedAt: '' }),
    true
  );
  assert.equal(
    doesShopDeliverToLocation(shop, { area: 'Metro Station', city: 'Noida', label: 'Metro Station, Noida', updatedAt: '' }),
    true
  );
  assert.equal(
    doesShopDeliverToLocation(shop, { area: 'Sector 62, Noida', label: 'Sector 62, Noida', updatedAt: '' }),
    true
  );
});

test('filterShopsByLocationRadius buckets matched, outsideRadius, and unlocated stores cleanly', () => {
  const userLoc = { latitude: 12.9716, longitude: 77.5946, area: 'MG Road', label: 'MG Road', updatedAt: '' };
  const sNear = baseShop({ id: 'near', slug: 'near', name: 'Near', latitude: 12.98, longitude: 77.5946 });
  const sFar = baseShop({ id: 'far', slug: 'far', name: 'Far', latitude: 13.06, longitude: 77.5946 });
  const sAreaMatch = baseShop({ id: 'area', slug: 'area', name: 'Area Match', area: 'MG Road' });
  const sNoGps = baseShop({ id: 'nogps', slug: 'nogps', name: 'Other Area', area: 'Whitefield' });

  const sorted = sortShopsByDistance([sNear, sFar, sAreaMatch, sNoGps], userLoc);
  const buckets = filterShopsByLocationRadius(sorted, 5, userLoc);

  assert.deepEqual(buckets.matched.map((x) => x.shop.id), ['near', 'area']);
  assert.deepEqual(buckets.outsideRadius.map((x) => x.shop.id), ['far']);
  assert.deepEqual(buckets.unlocated.map((x) => x.shop.id), ['nogps']);

  const allBucket = filterShopsByLocationRadius(sorted, 'all', userLoc);
  assert.equal(allBucket.matched.length, 4);
  assert.equal(allBucket.outsideRadius.length, 0);
  assert.equal(allBucket.unlocated.length, 0);
});

test('buildGoogleMapsNavigationUrl prefers GPS coordinates and falls back to encoded address', () => {
  assert.equal(
    buildGoogleMapsNavigationUrl({
      address: 'Flat 4B, MG Road, Bengaluru',
      lat: 12.9716,
      lng: 77.5946,
    }),
    'https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946&travelmode=two-wheeler'
  );
  assert.equal(
    buildGoogleMapsNavigationUrl({
      address: 'Flat 4B, MG Road, Bengaluru',
      lat: undefined,
      lng: undefined,
    }),
    'https://www.google.com/maps/dir/?api=1&destination=Flat%204B%2C%20MG%20Road%2C%20Bengaluru&travelmode=two-wheeler'
  );
  assert.equal(buildGoogleMapsNavigationUrl({ address: '   ' }), null);
  assert.equal(buildGoogleMapsNavigationUrl({ lat: 999, lng: 12 }), null);
});

test('buildGoogleMapsUrl builds safe View on Map links with coords or address fallback', () => {
  assert.equal(
    buildGoogleMapsUrl(12.971599, 77.594566, 'MG Road'),
    'https://www.google.com/maps?q=12.971599%2C77.594566'
  );
  assert.equal(
    buildGoogleMapsUrl(undefined, undefined, 'Shop 12, Indiranagar'),
    'https://www.google.com/maps/search/?api=1&query=Shop%2012%2C%20Indiranagar'
  );
  assert.equal(buildGoogleMapsUrl(undefined, undefined, '  '), null);
});

test('formatGeolocationError returns helpful user-facing messages for all error codes', () => {
  assert.match(formatGeolocationError({ code: 1 }), /permission denied/i);
  assert.match(formatGeolocationError({ code: 2 }), /signal unavailable/i);
  assert.match(formatGeolocationError({ code: 3 }), /timed out/i);
  assert.match(formatGeolocationError(null), /could not detect/i);
});

test('parseNominatimReversePayload extracts fullAddress, area, city, and valid Indian pincode', () => {
  const parsed = parseNominatimReversePayload({
    display_name: '12, 100 Feet Road, Indiranagar, Bengaluru, Karnataka, 560038, India',
    address: {
      house_number: '12',
      road: '100 Feet Road',
      suburb: 'Indiranagar',
      city: 'Bengaluru',
      postcode: '560038',
    },
  });
  assert.equal(parsed?.fullAddress, '12, 100 Feet Road');
  assert.equal(parsed?.area, 'Indiranagar');
  assert.equal(parsed?.city, 'Bengaluru');
  assert.equal(parsed?.pincode, '560038');
});
