import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order, Shop } from '../types';
import {
  buildNewOrderAlertMessage,
  buildOrderStatusWhatsAppMessage,
  buildWaMeUrl,
  extractUniqueCustomers,
  isSafePromoImageUrl,
  normalizeIndianWhatsAppPhone,
  renderPromoMessage,
  WHATSAPP_PROMO_TEMPLATES,
} from './whatsapp';

const sampleShop: Shop = {
  id: 'shop-1',
  slug: 'sharma-kirana',
  name: 'Sharma Kirana',
  tagline: 'Daily essentials',
  businessType: 'retail',
  themeColor: '#FF6B00',
  phoneWhatsApp: '9876543210',
  upiId: 'sharma@okaxis',
  address: 'MG Road',
  isOpen: true,
  status: 'active',
  plan: 'monthly',
  tableCount: 0,
  deliverySettings: {
    minOrderAmount: 100,
    freeDeliveryAbove: 499,
    deliveryFeeBelowThreshold: 30,
    homeDeliveryEnabled: true,
    selfPickupEnabled: true,
    dineInEnabled: false,
    estimatedTimeMinutes: 30,
  },
  loyaltySettings: {
    enabled: true,
    pointsPer100: 5,
    pointValueInr: 1,
    minPointsToRedeem: 50,
    maxRedeemPercent: 20,
  },
  createdAt: '2026-01-01T00:00:00.000Z',
};

const sampleOrder: Order = {
  id: 'ord-1',
  orderCode: 'SO-1001',
  shopId: 'shop-1',
  customerName: 'Ananya Verma',
  customerPhone: '9811122233',
  customerAddress: '12 Park Street',
  fulfillmentType: 'home_delivery',
  paymentMethod: 'upi',
  paymentStatus: 'verified',
  utrNumber: '123456789012',
  status: 'preparing',
  items: [
    { productId: 'p1', name: 'Basmati Rice 5kg', price: 390, quantity: 2, unit: 'pack', dietary: 'veg' },
  ],
  subtotal: 780,
  deliveryFee: 0,
  loyaltyPointsRedeemed: 50,
  loyaltyDiscount: 50,
  loyaltyPointsEarned: 36,
  totalAmount: 730,
  createdAt: '2026-12-20T10:00:00.000Z',
};

test('normalizes Indian mobile numbers and builds encoded wa.me URLs', () => {
  assert.equal(normalizeIndianWhatsAppPhone('9876543210'), '919876543210');
  assert.equal(normalizeIndianWhatsAppPhone('+91 98765-43210'), '919876543210');
  assert.equal(normalizeIndianWhatsAppPhone('09876543210'), '919876543210');

  const url = buildWaMeUrl('9876543210', 'Hi *Sharma* & Co!\n₹500');
  assert.ok(url.startsWith('https://wa.me/919876543210?text='));
  assert.ok(url.includes(encodeURIComponent('₹500')));
});

test('builds rich new order alert and all 4 order status WhatsApp messages', () => {
  const alert = buildNewOrderAlertMessage(
    sampleOrder,
    sampleShop,
    'https://snaporder.app/sharma-kirana/dashboard?tab=orders'
  );
  assert.match(alert, /NEW ORDER RECEIVED!/);
  assert.match(alert, /#SO-1001/);
  assert.match(alert, /2x Basmati Rice 5kg/);
  assert.match(alert, /UTR: 123456789012/);
  assert.match(alert, /Grand Total: ₹730/);

  const prep = buildOrderStatusWhatsAppMessage(sampleOrder, sampleShop, 'preparing', 'https://snaporder.app/sharma-kirana');
  assert.match(prep, /Order Confirmed & Preparing!/);

  const codOrder: Order = { ...sampleOrder, paymentMethod: 'cod', paymentStatus: 'cod_pending' };
  const ofd = buildOrderStatusWhatsAppMessage(codOrder, sampleShop, 'out_for_delivery', 'https://snaporder.app/sharma-kirana');
  assert.match(ofd, /Out for Delivery!/);
  assert.match(ofd, /₹730/);

  const del = buildOrderStatusWhatsAppMessage(sampleOrder, sampleShop, 'delivered', 'https://snaporder.app/sharma-kirana');
  assert.match(del, /Order Delivered!/);
  assert.match(del, /https:\/\/snaporder\.app\/sharma-kirana/);

  const pay = buildOrderStatusWhatsAppMessage(sampleOrder, sampleShop, 'payment_verified', 'https://snaporder.app/sharma-kirana');
  assert.match(pay, /Payment Verified!/);
  assert.match(pay, /₹730/);
});

test('extracts unique customers and detects repeat and 15+ day inactive cohorts', () => {
  const orders: Order[] = [
    sampleOrder,
    { ...sampleOrder, id: 'ord-2', orderCode: 'SO-1002', totalAmount: 200, createdAt: '2026-12-22T10:00:00.000Z' },
    {
      ...sampleOrder,
      id: 'ord-3',
      orderCode: 'SO-1003',
      customerName: 'Rohan',
      customerPhone: '+91 9000011111',
      totalAmount: 450,
      createdAt: '2026-11-25T10:00:00.000Z',
    },
  ];
  const customers = extractUniqueCustomers(orders, new Date('2026-12-23T12:00:00.000Z'));
  assert.equal(customers.length, 2);

  const ananya = customers.find((c) => c.phoneKey === '9811122233');
  assert.equal(ananya?.totalOrders, 2);
  assert.equal(ananya?.totalSpent, 930);
  assert.equal(ananya?.isRepeat, true);
  assert.equal(ananya?.isInactive15Days, false);

  const rohan = customers.find((c) => c.phoneKey === '9000011111');
  assert.equal(rohan?.isRepeat, false);
  assert.equal(rohan?.isInactive15Days, true);
});

test('renders promo templates and validates safe promo image URLs', () => {
  const msg = renderPromoMessage(WHATSAPP_PROMO_TEMPLATES[0].body, {
    customerName: 'Ananya',
    shopName: 'Sharma Kirana',
    discount: 15,
    promoCode: 'FEST15',
    storeUrl: 'https://snaporder.app/sharma-kirana',
  });
  assert.match(msg, /15% OFF/);
  assert.match(msg, /Ananya/);
  assert.match(msg, /FEST15/);
  assert.equal(isSafePromoImageUrl('https://cdn.example.com/banner.jpg'), true);
  assert.equal(isSafePromoImageUrl('javascript:alert(1)'), false);
});

test('includes Table #X in WhatsApp alerts only when order has a tableNumber', () => {
  const retailAlert = buildNewOrderAlertMessage(sampleOrder, sampleShop);
  assert.doesNotMatch(retailAlert, /Table #|Table No/i);
  assert.match(retailAlert, /Delivery Address:/);

  const tableOrder: Order = {
    ...sampleOrder,
    fulfillmentType: 'dine_in',
    tableNumber: '5',
    customerAddress: 'Table #5',
  };
  const tableAlert = buildNewOrderAlertMessage(tableOrder, { ...sampleShop, businessType: 'restaurant', enableTableOrdering: true });
  assert.match(tableAlert, /Table #5/);

  const readyTable = buildOrderStatusWhatsAppMessage(tableOrder, sampleShop, 'out_for_delivery', 'https://snaporder.app/spice-hub');
  assert.match(readyTable, /Table #5/);

  const missingTable: Order = { ...tableOrder, tableNumber: '  ' };
  const missingTableAlert = buildNewOrderAlertMessage(missingTable, sampleShop);
  assert.doesNotMatch(missingTableAlert, /Table #|Table No|N\/A/i);
});

