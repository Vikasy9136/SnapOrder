import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSafeOrderTotals,
  mapCampaignRow,
  mapOrderRow,
  mapProductRow,
  mapShopRow,
} from './api';
import type { DeliverySettings, LoyaltySettings, Product } from '../types';

const SAMPLE_DELIVERY: DeliverySettings = {
  minOrderAmount: 200,
  freeDeliveryAbove: 500,
  deliveryFeeBelowThreshold: 40,
  homeDeliveryEnabled: true,
  selfPickupEnabled: true,
  dineInEnabled: true,
  estimatedTimeMinutes: 25,
};

const SAMPLE_LOYALTY: LoyaltySettings = {
  enabled: true,
  pointsPer100: 10,
  pointValueInr: 1,
  minPointsToRedeem: 20,
  maxRedeemPercent: 25,
};

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    shopId: 'shop-1',
    category: 'Rice',
    name: 'Basmati Rice',
    description: 'Aged grain',
    price: 250,
    unit: '1 kg',
    dietary: 'veg',
    inStock: true,
  },
  {
    id: 'prod-2',
    shopId: 'shop-1',
    category: 'Spices',
    name: 'Out of Stock Saffron',
    description: 'Rare',
    price: 600,
    unit: '1 g',
    dietary: 'veg',
    inStock: false,
  },
];

test('computeSafeOrderTotals recalculates subtotal, delivery fee, and clamps loyalty safely', () => {
  const result = computeSafeOrderTotals({
    authoritativeProducts: SAMPLE_PRODUCTS,
    requestedItems: [{ productId: 'prod-1', quantity: 1 }],
    deliverySettings: SAMPLE_DELIVERY,
    loyaltySettings: SAMPLE_LOYALTY,
    fulfillmentType: 'home_delivery',
    availableLoyaltyPoints: 500,
    requestedRedeemPoints: 500, // Exceeds 25% cap (62 pts max on ₹250)
  });

  assert.equal(result.subtotal, 250);
  assert.equal(result.deliveryFee, 40);
  assert.equal(result.loyaltyPointsRedeemed, 62);
  assert.equal(result.loyaltyDiscount, 62);
  assert.equal(result.totalAmount, 250 - 62 + 40);
  assert.equal(result.loyaltyPointsEarned, 18); // floor(188/100 * 10)
});

test('computeSafeOrderTotals zeroes delivery fee for self-pickup and rejects out-of-stock items', () => {
  const pickup = computeSafeOrderTotals({
    authoritativeProducts: SAMPLE_PRODUCTS,
    requestedItems: [{ productId: 'prod-1', quantity: 1 }],
    deliverySettings: SAMPLE_DELIVERY,
    loyaltySettings: SAMPLE_LOYALTY,
    fulfillmentType: 'self_pickup',
    availableLoyaltyPoints: 0,
    requestedRedeemPoints: 0,
  });
  assert.equal(pickup.deliveryFee, 0);
  assert.equal(pickup.totalAmount, 250);

  assert.throws(
    () =>
      computeSafeOrderTotals({
        authoritativeProducts: SAMPLE_PRODUCTS,
        requestedItems: [{ productId: 'prod-2', quantity: 1 }],
        deliverySettings: SAMPLE_DELIVERY,
        loyaltySettings: SAMPLE_LOYALTY,
        fulfillmentType: 'self_pickup',
        availableLoyaltyPoints: 0,
        requestedRedeemPoints: 0,
      }),
    /out of stock/i
  );
});

test('computeSafeOrderTotals enforces minOrderAmount for home delivery', () => {
  assert.throws(
    () =>
      computeSafeOrderTotals({
        authoritativeProducts: SAMPLE_PRODUCTS,
        requestedItems: [{ productId: 'prod-1', quantity: 1 }],
        deliverySettings: { ...SAMPLE_DELIVERY, minOrderAmount: 300 },
        loyaltySettings: SAMPLE_LOYALTY,
        fulfillmentType: 'home_delivery',
        availableLoyaltyPoints: 0,
        requestedRedeemPoints: 0,
      }),
    /minimum order/i
  );
});

test('row mappers convert snake_case Supabase records accurately', () => {
  const shop = mapShopRow({
    id: 'uuid-shop-1',
    slug: 'demo-shop',
    name: 'Demo Shop',
    tagline: 'Fresh',
    business_type: 'restaurant',
    theme_color: '#C83E2B',
    phone_whatsapp: '9876543210',
    upi_id: 'demo@upi',
    address: 'Main St',
    is_open: true,
    status: 'active',
    plan: 'yearly',
    table_count: 8,
    delivery_settings: [
      {
        min_order_amount: 150,
        free_delivery_above: 400,
        delivery_fee_below_threshold: 25,
        home_delivery_enabled: true,
        self_pickup_enabled: false,
        dine_in_enabled: true,
        estimated_time_minutes: 30,
      },
    ],
    loyalty_settings: [
      {
        enabled: true,
        points_per_100: 8,
        point_value_inr: 1,
        min_points_to_redeem: 10,
        max_redeem_percent: 20,
      },
    ],
  });
  assert.equal(shop.businessType, 'restaurant');
  assert.equal(shop.tableCount, 8);
  assert.equal(shop.deliverySettings.freeDeliveryAbove, 400);
  assert.equal(shop.loyaltySettings.pointsPer100, 8);

  const product = mapProductRow({
    id: 'p1',
    shop_id: 'uuid-shop-1',
    category: 'Biryani',
    name: 'Dum Biryani',
    price: '320.00',
    unit: 'Full',
    dietary: 'non_veg',
    in_stock: true,
    is_bestseller: true,
  });
  assert.equal(product.price, 320);
  assert.equal(product.dietary, 'non_veg');
  assert.equal(product.isBestseller, true);

  const order = mapOrderRow({
    id: 'o1',
    order_code: 'DS-1001',
    shop_id: 'uuid-shop-1',
    customer_name: 'Asha',
    customer_phone: '9999988888',
    customer_address: 'Table 2',
    table_number: '2',
    fulfillment_type: 'dine_in',
    payment_method: 'upi',
    status: 'preparing',
    items: [{ productId: 'p1', name: 'Dum Biryani', price: 320, quantity: 2, unit: 'Full', dietary: 'non_veg' }],
    subtotal: 640,
    delivery_fee: 0,
    loyalty_points_redeemed: 0,
    loyalty_discount: 0,
    loyalty_points_earned: 51,
    total_amount: 640,
  });
  assert.equal(order.fulfillmentType, 'dine_in');
  assert.equal(order.totalAmount, 640);
  assert.equal(order.items[0].quantity, 2);

  const campaign = mapCampaignRow({
    id: 'c1',
    shop_id: 'uuid-shop-1',
    shop_slug: 'demo-shop',
    shop_name: 'Demo Shop',
    title: 'Weekend Feast',
    billing_type: 'subscription',
    amount_charged: 0,
    payment_status: 'included',
    duration_days: 7,
    is_active: true,
    sort_order: 1,
  });
  assert.equal(campaign.billingType, 'subscription');
  assert.equal(campaign.paymentStatus, 'included');
});
