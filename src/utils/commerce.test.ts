import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDelivery,
  calculateLoyalty,
  computeAnalyticsSummary,
  computeDailySalesSeries,
  computePopularProducts,
  getNextOrderStatus,
  getSlugValidationError,
  getStorefrontUrl,
  isValidSlug,
  normalizeSlug,
  buildOfferWhatsAppMessage,
} from './commerce';
import type { DeliverySettings, LoyaltySettings, Order } from '../types';

const sampleDelivery: DeliverySettings = {
  minOrderAmount: 200,
  freeDeliveryAbove: 500,
  deliveryFeeBelowThreshold: 30,
  homeDeliveryEnabled: true,
  selfPickupEnabled: true,
  dineInEnabled: false,
  estimatedTimeMinutes: 25,
};

const sampleLoyalty: LoyaltySettings = {
  enabled: true,
  pointsPer100: 10,
  pointValueInr: 1,
  minPointsToRedeem: 20,
  maxRedeemPercent: 25,
};

test('slug normalization and validation', () => {
  assert.equal(normalizeSlug('Sharma Kirana & Store!'), 'sharma-kirana-store');
  assert.equal(isValidSlug('sharma-kirana'), true);
  assert.equal(isValidSlug('Invalid Slug'), false);
  assert.equal(isValidSlug('a'), false);
  assert.equal(isValidSlug('admin'), false);
  assert.equal(isValidSlug('dashboard'), false);
  assert.equal(isValidSlug('login'), false);
  assert.equal(isValidSlug('privacy'), false);
  assert.ok(getSlugValidationError('admin')?.includes('reserved'));
  assert.equal(getStorefrontUrl('sharma-kirana'), 'https://snaporder.app/sharma-kirana');
  assert.equal(getStorefrontUrl('spice-hub', '4'), 'https://snaporder.app/spice-hub?table=4');
});

test('delivery fee engine calculates threshold, progress, and free delivery', () => {
  const below = calculateDelivery(350, sampleDelivery, 'home_delivery');
  assert.equal(below.deliveryFee, 30);
  assert.equal(below.isFreeDelivery, false);
  assert.equal(below.amountNeededForFreeDelivery, 150);
  assert.equal(below.freeDeliveryProgress, 70);
  assert.equal(below.meetsMinOrder, true);

  const above = calculateDelivery(500, sampleDelivery, 'home_delivery');
  assert.equal(above.deliveryFee, 0);
  assert.equal(above.isFreeDelivery, true);
  assert.equal(above.freeDeliveryProgress, 100);

  const underMin = calculateDelivery(120, sampleDelivery, 'home_delivery');
  assert.equal(underMin.meetsMinOrder, false);
  assert.equal(underMin.amountNeededForMinOrder, 80);

  const dineIn = calculateDelivery(120, sampleDelivery, 'dine_in');
  assert.equal(dineIn.deliveryFee, 0);
  assert.equal(dineIn.meetsMinOrder, true);
});

test('loyalty program calculates max cap, redemption discount, and points earned', () => {
  // Subtotal ₹400, 25% cap = ₹100 max discount = 100 pts. User has 150 pts, requests 80 pts.
  const calc = calculateLoyalty(400, 30, 150, 80, sampleLoyalty);
  assert.equal(calc.maxRedeemablePoints, 100);
  assert.equal(calc.redeemedPoints, 80);
  assert.equal(calc.discountInr, 80);
  assert.equal(calc.finalPayable, 350); // (400 - 80) + 30 delivery
  assert.equal(calc.pointsToEarn, 32); // floor(320 / 100 * 10)

  // Below minimum redeemable points
  const belowMin = calculateLoyalty(400, 30, 15, 15, sampleLoyalty);
  assert.equal(belowMin.maxRedeemablePoints, 0);
  assert.equal(belowMin.redeemedPoints, 0);
  assert.equal(belowMin.discountInr, 0);

  // Disabled loyalty program
  const disabled = calculateLoyalty(400, 30, 200, 50, { ...sampleLoyalty, enabled: false });
  assert.equal(disabled.redeemedPoints, 0);
  assert.equal(disabled.pointsToEarn, 0);
  assert.equal(disabled.finalPayable, 430);
});

test('order status progression', () => {
  assert.equal(getNextOrderStatus('new'), 'preparing');
  assert.equal(getNextOrderStatus('preparing'), 'out_for_delivery');
  assert.equal(getNextOrderStatus('out_for_delivery'), 'delivered');
  assert.equal(getNextOrderStatus('delivered'), null);
});

test('offer WhatsApp template replaces placeholders', () => {
  const msg = buildOfferWhatsAppMessage(
    'Sharma Kirana',
    'https://snaporder.app/sharma-kirana',
    'Save {DISCOUNT} at {SHOP_NAME}! Use {CODE}. Order: {LINK}',
    15,
    'DIWALI15'
  );
  assert.equal(
    msg,
    'Save 15% at Sharma Kirana! Use DIWALI15. Order: https://snaporder.app/sharma-kirana'
  );
});

test('analytics computes daily series, popular products, and summary accurately', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const orders: Order[] = [
    {
      id: '1',
      orderCode: 'SK-1001',
      shopId: 'shop-1',
      customerName: 'A',
      customerPhone: '9999999999',
      customerAddress: 'Addr',
      fulfillmentType: 'home_delivery',
      paymentMethod: 'upi',
      status: 'delivered',
      items: [
        { productId: 'p1', name: 'Basmati Rice', price: 200, quantity: 2, unit: '1 kg', dietary: 'veg' },
      ],
      subtotal: 400,
      deliveryFee: 30,
      loyaltyPointsRedeemed: 20,
      loyaltyDiscount: 20,
      loyaltyPointsEarned: 38,
      totalAmount: 410,
      createdAt: '2026-12-20T09:00:00Z',
    },
    {
      id: '2',
      orderCode: 'SK-1002',
      shopId: 'shop-1',
      customerName: 'B',
      customerPhone: '8888888888',
      customerAddress: 'Addr',
      fulfillmentType: 'self_pickup',
      paymentMethod: 'cod',
      status: 'delivered',
      items: [
        { productId: 'p1', name: 'Basmati Rice', price: 200, quantity: 1, unit: '1 kg', dietary: 'veg' },
        { productId: 'p2', name: 'Toor Dal', price: 150, quantity: 2, unit: '1 kg', dietary: 'veg' },
      ],
      subtotal: 500,
      deliveryFee: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscount: 0,
      loyaltyPointsEarned: 50,
      totalAmount: 500,
      createdAt: '2026-12-19T10:00:00Z',
    },
    {
      id: '3',
      orderCode: 'SK-1003',
      shopId: 'shop-1',
      customerName: 'C',
      customerPhone: '7777777777',
      customerAddress: 'Addr',
      fulfillmentType: 'home_delivery',
      paymentMethod: 'cod',
      status: 'cancelled',
      items: [
        { productId: 'p2', name: 'Toor Dal', price: 150, quantity: 5, unit: '1 kg', dietary: 'veg' },
      ],
      subtotal: 750,
      deliveryFee: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscount: 0,
      loyaltyPointsEarned: 0,
      totalAmount: 750,
      createdAt: '2026-12-20T10:00:00Z',
    },
  ];

  const series = computeDailySalesSeries(orders, 3, now);
  assert.equal(series.length, 3);
  assert.equal(series[2].revenue, 410);
  assert.equal(series[1].revenue, 500);
  assert.equal(series[0].revenue, 0);

  const popular = computePopularProducts(orders, 5);
  assert.equal(popular[0].productId, 'p1');
  assert.equal(popular[0].quantity, 3);
  assert.equal(popular[1].productId, 'p2');
  assert.equal(popular[1].quantity, 2);

  const summary = computeAnalyticsSummary(orders, 7, now);
  assert.equal(summary.totalRevenue, 910);
  assert.equal(summary.totalOrders, 2);
  assert.equal(summary.avgOrderValue, 455);
  assert.equal(summary.upiSharePercent, 50);
  assert.equal(summary.loyaltyPointsIssued, 88);
  assert.equal(summary.loyaltyPointsRedeemed, 20);
});
