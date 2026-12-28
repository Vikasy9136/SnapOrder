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

test('dynamic km-wise delivery slabs apply slab fee, free threshold, and max range', () => {
  const slabSettings: DeliverySettings = {
    ...sampleDelivery,
    freeDeliveryAbove: 600,
    pricingMode: 'slabs',
    deliverySlabs: [
      { id: 's1', minKm: 0, maxKm: 2, fee: 20, freeAboveOrder: 300 },
      { id: 's2', minKm: 2.1, maxKm: 5, fee: 40 },
      { id: 's3', minKm: 5.1, maxKm: 10, fee: 70 },
    ],
  };

  // Near slab (1.5 km) under ₹300 -> ₹20
  const nearPaid = calculateDelivery(250, slabSettings, 'home_delivery', 1.5);
  assert.equal(nearPaid.deliveryFee, 20);
  assert.equal(nearPaid.effectiveFreeDeliveryAbove, 300);
  assert.equal(nearPaid.amountNeededForFreeDelivery, 50);

  // Near slab (1.5 km) >= slab free threshold ₹300 -> FREE
  const nearFree = calculateDelivery(300, slabSettings, 'home_delivery', 1.5);
  assert.equal(nearFree.deliveryFee, 0);
  assert.equal(nearFree.isFreeDelivery, true);

  // Mid slab (4 km) uses global free threshold ₹600
  const midPaid = calculateDelivery(400, slabSettings, 'home_delivery', 4);
  assert.equal(midPaid.deliveryFee, 40);
  assert.equal(midPaid.effectiveFreeDeliveryAbove, 600);

  // Far slab (8 km) >= global ₹600 -> FREE
  const farFree = calculateDelivery(650, slabSettings, 'home_delivery', 8);
  assert.equal(farFree.deliveryFee, 0);
  assert.equal(farFree.isFreeDelivery, true);

  // Beyond max slab (12 km) -> outside range
  const outside = calculateDelivery(500, slabSettings, 'home_delivery', 12);
  assert.equal(outside.isOutsideDeliveryRange, true);

  // Unknown distance falls back to first slab & flags requiresLocationForExactFee
  const unknown = calculateDelivery(250, slabSettings, 'home_delivery', null);
  assert.equal(unknown.deliveryFee, 20);
  assert.equal(unknown.requiresLocationForExactFee, true);
});

test('dynamic loyalty rules enforce minOrderToEarn, minOrderToRedeem, flat ₹ cap, and maxPointsPerOrder', () => {
  const dynamicLoyalty: LoyaltySettings = {
    enabled: true,
    pointsPer100: 10,
    pointValueInr: 1,
    minPointsToRedeem: 20,
    maxRedeemPercent: 30,
    minOrderToEarn: 200,
    minOrderToRedeem: 300,
    maxRedeemInrPerOrder: 100,
    maxPointsPerOrder: 50,
  };

  // Below both thresholds -> 0 earned, 0 redeemable, clear reasons
  const lowOrder = calculateLoyalty(150, 0, 200, 100, dynamicLoyalty);
  assert.equal(lowOrder.maxRedeemablePoints, 0);
  assert.equal(lowOrder.redeemedPoints, 0);
  assert.equal(lowOrder.pointsToEarn, 0);
  assert.match(lowOrder.redeemBlockedReason || '', /300/);
  assert.match(lowOrder.earnBlockedReason || '', /200/);

  // At ₹400: 30% = ₹120, flat cap = ₹100 -> stricter ₹100 wins!
  const cappedOrder = calculateLoyalty(400, 0, 250, 200, dynamicLoyalty);
  assert.equal(cappedOrder.maxDiscountCapInr, 100);
  assert.equal(cappedOrder.maxRedeemablePoints, 100);
  assert.equal(cappedOrder.redeemedPoints, 100);
  assert.equal(cappedOrder.discountInr, 100);
  assert.equal(cappedOrder.finalPayable, 300);
  assert.equal(cappedOrder.pointsToEarn, 30);

  // At ₹1500 with no redeem: raw earn 150 pts -> capped at maxPointsPerOrder 50 pts
  const maxEarnOrder = calculateLoyalty(1500, 0, 0, 0, dynamicLoyalty);
  assert.equal(maxEarnOrder.pointsToEarn, 50);

  // Insufficient balance below minPointsToRedeem -> helpful message
  const lowBal = calculateLoyalty(500, 0, 10, 10, dynamicLoyalty);
  assert.equal(lowBal.maxRedeemablePoints, 0);
  assert.match(lowBal.redeemBlockedReason || '', /Minimum 20 pts/);
});

test('dynamic per-km delivery pricing computes base + extra km fee and respects free threshold', () => {
  const perKmSettings: DeliverySettings = {
    ...sampleDelivery,
    freeDeliveryAbove: 800,
    pricingMode: 'per_km',
    baseDeliveryFee: 25,
    baseIncludedKm: 2,
    perKmCharge: 10,
    maxDeliveryKm: 12,
  };

  // Within included 2 km -> ₹25
  assert.equal(calculateDelivery(300, perKmSettings, 'home_delivery', 1.8).deliveryFee, 25);
  // 5 km -> 25 + (3 * 10) = ₹55
  assert.equal(calculateDelivery(300, perKmSettings, 'home_delivery', 5).deliveryFee, 55);
  // Order >= ₹800 -> FREE
  assert.equal(calculateDelivery(800, perKmSettings, 'home_delivery', 5).deliveryFee, 0);
  // Beyond 12 km -> outside range
  assert.equal(calculateDelivery(500, perKmSettings, 'home_delivery', 14).isOutsideDeliveryRange, true);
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
