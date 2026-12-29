import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order, StoreStaff } from '../types';
import {
  computeTableBillSummary,
  formatTableDisplayLabel,
  formatTableDuration,
  getActiveOrdersForTable,
  normalizeTableKey,
  pickFairWaiter,
} from './waiterAssignment';

const makeWaiter = (overrides: Partial<StoreStaff>): StoreStaff => ({
  id: 'w-1',
  storeId: 'store-a',
  name: 'Raju',
  email: 'raju@cafe.in',
  phone: '9876543210',
  role: 'waiter',
  pinCode: '1234',
  isActive: true,
  isOnDuty: true,
  lastAssignedAt: null,
  createdAt: '2026-12-29T00:00:00.000Z',
  ...overrides,
});

test('pickFairWaiter filters strictly to same store, active, on-duty waiters', () => {
  const staff = [
    makeWaiter({ id: 'other-store', storeId: 'store-b' }),
    makeWaiter({ id: 'inactive', isActive: false }),
    makeWaiter({ id: 'off-duty', isOnDuty: false }),
    makeWaiter({ id: 'chef-1', role: 'chef' }),
    makeWaiter({ id: 'free-waiter', name: 'Amit' }),
  ];

  const picked = pickFairWaiter({ storeId: 'store-a', staff, tables: [] });
  assert.equal(picked?.id, 'free-waiter');
});

test('pickFairWaiter skips busy waiters and picks oldest lastAssignedAt fairly', () => {
  const staff = [
    makeWaiter({ id: 'busy-1', lastAssignedAt: null }),
    makeWaiter({ id: 'recent-1', lastAssignedAt: '2026-12-29T09:00:00.000Z' }),
    makeWaiter({ id: 'oldest-1', lastAssignedAt: '2026-12-29T08:00:00.000Z' }),
  ];
  const tables = [
    { storeId: 'store-a', assignedWaiterId: 'busy-1', currentStatus: 'occupied' as const },
  ];

  const picked = pickFairWaiter({ storeId: 'store-a', staff, tables });
  assert.equal(picked?.id, 'oldest-1');
});

test('pickFairWaiter uses random tie-breaker when multiple free waiters have equal timestamps', () => {
  const staff = [
    makeWaiter({ id: 'w-a', lastAssignedAt: null }),
    makeWaiter({ id: 'w-b', lastAssignedAt: null }),
    makeWaiter({ id: 'w-c', lastAssignedAt: null }),
  ];
  const picked = pickFairWaiter({
    storeId: 'store-a',
    staff,
    tables: [],
    randomFn: () => 0.75,
  });
  assert.equal(picked?.id, 'w-c');
});

test('pickFairWaiter returns null during rush when all on-duty waiters are busy', () => {
  const staff = [
    makeWaiter({ id: 'w-1' }),
    makeWaiter({ id: 'w-2' }),
  ];
  const tables = [
    { storeId: 'store-a', assignedWaiterId: 'w-1', currentStatus: 'occupied' as const },
    { storeId: 'store-a', assignedWaiterId: 'w-2', currentStatus: 'occupied' as const },
  ];
  const picked = pickFairWaiter({ storeId: 'store-a', staff, tables });
  assert.equal(picked, null);
});

test('formatTableDuration renders compact live timers', () => {
  const base = Date.parse('2026-12-29T10:00:00.000Z');
  assert.equal(formatTableDuration('2026-12-29T09:59:30.000Z', base), '<1m');
  assert.equal(formatTableDuration('2026-12-29T09:36:00.000Z', base), '24m');
  assert.equal(formatTableDuration('2026-12-29T08:48:00.000Z', base), '1h 12m');
  assert.equal(formatTableDuration('2026-12-29T08:00:00.000Z', base), '2h');
});

test('table matching and bill summary aggregate active dine-in orders accurately', () => {
  assert.equal(normalizeTableKey('Table 4'), '4');
  assert.equal(normalizeTableKey('4'), '4');
  assert.equal(formatTableDisplayLabel('4'), 'Table 4');
  assert.equal(formatTableDisplayLabel('Table 4'), 'Table 4');

  const orders: Order[] = [
    {
      id: 'o-1',
      orderCode: 'ORD-1',
      shopId: 'store-a',
      customerName: 'Guest',
      customerPhone: '9876543210',
      customerAddress: '',
      fulfillmentType: 'dine_in',
      tableNumber: 'Table 4',
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      items: [{ productId: 'p1', name: 'Paneer Tikka', price: 240, quantity: 2, unit: 'plate', dietary: 'veg' }],
      subtotal: 480,
      deliveryFee: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscount: 0,
      loyaltyPointsEarned: 0,
      totalAmount: 480,
      status: 'preparing',
      createdAt: '2026-12-29T09:30:00.000Z',
    },
    {
      id: 'o-2',
      orderCode: 'ORD-2',
      shopId: 'store-a',
      customerName: 'Guest',
      customerPhone: '9876543210',
      customerAddress: '',
      fulfillmentType: 'dine_in',
      tableNumber: '4',
      paymentMethod: 'upi',
      paymentStatus: 'paid',
      items: [{ productId: 'p2', name: 'Masala Chai', price: 40, quantity: 3, unit: 'cup', dietary: 'veg' }],
      subtotal: 120,
      deliveryFee: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscount: 0,
      loyaltyPointsEarned: 0,
      totalAmount: 120,
      status: 'delivered',
      createdAt: '2026-12-29T09:40:00.000Z',
    },
    {
      id: 'o-cancelled',
      orderCode: 'ORD-3',
      shopId: 'store-a',
      customerName: 'Guest',
      customerPhone: '9876543210',
      customerAddress: '',
      fulfillmentType: 'dine_in',
      tableNumber: '4',
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      items: [{ productId: 'p3', name: 'Soup', price: 100, quantity: 1, unit: 'bowl', dietary: 'veg' }],
      subtotal: 100,
      deliveryFee: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscount: 0,
      loyaltyPointsEarned: 0,
      totalAmount: 100,
      status: 'cancelled',
      createdAt: '2026-12-29T09:45:00.000Z',
    },
  ];

  const active = getActiveOrdersForTable({
    tableNumber: 'Table 4',
    orders,
    occupiedSince: '2026-12-29T09:28:00.000Z',
  });
  assert.equal(active.length, 2);

  const summary = computeTableBillSummary(active);
  assert.equal(summary.total, 600);
  assert.equal(summary.itemCount, 5);
  assert.equal(summary.paymentStatus, 'mixed');
});

test('getActiveOrdersForTable strictly excludes home_delivery and self_pickup even with stray tableNumber', () => {
  const orders: Order[] = [
    {
      id: 'o-del',
      orderCode: 'ORD-D',
      shopId: 'store-a',
      customerName: 'Delivery Guest',
      customerPhone: '9876543210',
      customerAddress: '12 Main St',
      fulfillmentType: 'home_delivery',
      tableNumber: 'Table 4',
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      items: [{ productId: 'p1', name: 'Biryani', price: 300, quantity: 1, unit: 'box', dietary: 'non_veg' }],
      subtotal: 300,
      deliveryFee: 30,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscount: 0,
      loyaltyPointsEarned: 0,
      totalAmount: 330,
      status: 'new',
      createdAt: '2026-12-29T09:35:00.000Z',
    },
    {
      id: 'o-pick',
      orderCode: 'ORD-P',
      shopId: 'store-a',
      customerName: 'Pickup Guest',
      customerPhone: '9876543210',
      customerAddress: 'Self-Pickup',
      fulfillmentType: 'self_pickup',
      tableNumber: '4',
      paymentMethod: 'upi',
      paymentStatus: 'paid',
      items: [{ productId: 'p2', name: 'Chai', price: 40, quantity: 2, unit: 'cup', dietary: 'veg' }],
      subtotal: 80,
      deliveryFee: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscount: 0,
      loyaltyPointsEarned: 0,
      totalAmount: 80,
      status: 'new',
      createdAt: '2026-12-29T09:36:00.000Z',
    },
  ];
  const active = getActiveOrdersForTable({
    tableNumber: 'Table 4',
    orders,
  });
  assert.equal(active.length, 0);
});
