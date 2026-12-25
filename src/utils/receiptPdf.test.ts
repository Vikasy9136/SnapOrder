import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order, Shop } from '../types';
import {
  buildReceiptFilename,
  buildReceiptShareMessage,
  formatInrPdf,
  generateOrderReceiptPdfBase64,
  isOrderReceiptExpired,
  RECEIPT_RETENTION_DAYS,
} from './receiptPdf';

const sampleShop: Pick<
  Shop,
  'name' | 'slug' | 'address' | 'area' | 'city' | 'pincode' | 'phoneWhatsApp' | 'ownerPhone' | 'upiId'
> = {
  name: 'Spice Route Kitchen',
  slug: 'spice-route',
  address: '14 MG Road',
  area: 'Indiranagar',
  city: 'Bengaluru',
  pincode: '560038',
  phoneWhatsApp: '9876543210',
  ownerPhone: '9876543210',
  upiId: 'spiceroute@okaxis',
};

const sampleOrder: Order = {
  id: '11111111-1111-4111-8111-111111111111',
  orderCode: 'SR-1001',
  shopId: '22222222-2222-4222-8222-222222222222',
  customerName: 'Ananya Verma',
  customerPhone: '9876501234',
  customerAddress: 'Table #4',
  tableNumber: '4',
  fulfillmentType: 'dine_in',
  paymentMethod: 'upi',
  paymentStatus: 'verified',
  utrNumber: '412345678901',
  status: 'preparing',
  items: [
    {
      productId: 'p1',
      name: 'Paneer Tikka Roll',
      price: 180,
      quantity: 2,
      unit: 'plate',
      dietary: 'veg',
    },
    {
      productId: 'p2',
      name: 'Masala Chai',
      price: 40,
      quantity: 1,
      unit: 'cup',
      dietary: 'veg',
    },
  ],
  subtotal: 400,
  deliveryFee: 0,
  loyaltyPointsRedeemed: 0,
  loyaltyDiscount: 0,
  loyaltyPointsEarned: 4,
  totalAmount: 400,
  queuePosition: 3,
  createdAt: '2026-12-24T05:00:00.000Z',
};

test('buildReceiptFilename sanitizes unsafe characters and forces .pdf', () => {
  assert.equal(buildReceiptFilename('SR-1001'), 'SnapOrder-Receipt-SR-1001.pdf');
  assert.equal(buildReceiptFilename('../bad code/12'), 'SnapOrder-Receipt-bad-code-12.pdf');
  assert.equal(buildReceiptFilename(''), 'SnapOrder-Receipt-ORDER.pdf');
});

test('formatInrPdf uses ASCII Rs. prefix for standard PDF font support', () => {
  assert.equal(formatInrPdf(1250), 'Rs. 1,250');
  assert.equal(formatInrPdf(Number.NaN), 'Rs. 0');
});

test('generateOrderReceiptPdfBase64 produces a valid Base64 PDF payload', () => {
  const { base64, filename, dataUri } = generateOrderReceiptPdfBase64(sampleOrder, sampleShop);
  assert.equal(filename, 'SnapOrder-Receipt-SR-1001.pdf');
  assert.ok(dataUri.startsWith('data:application/pdf;'));
  assert.ok(base64.startsWith('JVBERi0')); // Base64 of "%PDF-"
  assert.ok(base64.length > 500);
});

test('buildReceiptShareMessage includes store, order id, total, UTR, and URL', () => {
  const msg = buildReceiptShareMessage(sampleOrder, sampleShop, 'https://snaporder.ai.studio/spice-route');
  assert.ok(msg.includes('SR-1001'));
  assert.ok(msg.includes('Spice Route Kitchen'));
  assert.ok(msg.includes('412345678901'));
  assert.ok(msg.includes('https://snaporder.ai.studio/spice-route'));
});

test('isOrderReceiptExpired detects explicit expired flag and 30-day retention window', () => {
  assert.equal(RECEIPT_RETENTION_DAYS, 30);
  const now = Date.parse('2026-12-25T00:00:00.000Z');
  assert.equal(
    isOrderReceiptExpired(
      { createdAt: '2026-12-24T00:00:00.000Z', receiptUrl: null, receiptExpired: false },
      now
    ),
    false
  );
  assert.equal(
    isOrderReceiptExpired(
      { createdAt: '2026-12-24T00:00:00.000Z', receiptUrl: null, receiptExpired: true },
      now
    ),
    true
  );
  assert.equal(
    isOrderReceiptExpired(
      { createdAt: '2026-11-20T00:00:00.000Z', receiptUrl: null, receiptExpired: false },
      now
    ),
    true
  );
  assert.equal(
    isOrderReceiptExpired(
      {
        createdAt: '2026-11-20T00:00:00.000Z',
        receiptUrl: 'https://example.com/r.pdf',
        receiptExpired: false,
      },
      now
    ),
    false
  );
});
