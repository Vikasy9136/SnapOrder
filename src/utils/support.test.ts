import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthUser, Shop, SupportTicket } from '../types';
import {
  buildSupportWhatsAppUrl,
  filterSupportTickets,
  generateSupportTicketCode,
  validateAdminEmailChangeForm,
  validateSupportTicketForm,
} from './support';

const mockShopA: Shop = {
  id: 'shop-a',
  slug: 'sharma-kirana',
  name: 'Sharma Kirana',
  tagline: 'Essentials',
  businessType: 'retail',
  themeColor: '#0C831F',
  phoneWhatsApp: '9876543210',
  ownerEmail: 'sharma@snaporder.app',
  upiId: 'sharma@okaxis',
  address: 'Main Market',
  isOpen: true,
  status: 'active',
  plan: 'trial',
  tableCount: 0,
  deliverySettings: {
    minOrderAmount: 0,
    freeDeliveryAbove: 500,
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
    maxRedeemPercent: 20,
  },
  createdAt: '2026-01-01T00:00:00.000Z',
};

const mockShopB: Shop = {
  ...mockShopA,
  id: 'shop-b',
  slug: 'spice-hub',
  name: 'Spice Hub',
  ownerEmail: 'spice@snaporder.app',
};

const mockUsers: AuthUser[] = [
  {
    id: 'u-1',
    name: 'Rajesh Sharma',
    email: 'sharma@snaporder.app',
    role: 'owner',
    shopSlug: 'sharma-kirana',
    passwordHash: 'x',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'u-2',
    name: 'Aarti Kulkarni',
    email: 'spice@snaporder.app',
    role: 'owner',
    shopSlug: 'spice-hub',
    passwordHash: 'y',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

test('generateSupportTicketCode generates unique SUP-XXXX codes', () => {
  const code = generateSupportTicketCode(['SUP-1001']);
  assert.match(code, /^SUP-\d{4}$/);
  assert.notEqual(code, 'SUP-1001');
});

test('validateSupportTicketForm enforces requestedNewEmail only for Email Change Request', () => {
  const badEmailReq = validateSupportTicketForm({
    type: 'Email Change Request',
    subject: 'Update login email',
    message: 'Please update my store login email immediately.',
    requestedNewEmail: 'sharma@snaporder.app',
    currentEmail: 'sharma@snaporder.app',
  });
  assert.equal(badEmailReq.valid, false);
  assert.ok(badEmailReq.errors.requestedNewEmail);

  const okEmailReq = validateSupportTicketForm({
    type: 'Email Change Request',
    subject: 'Update login email',
    message: 'Please update my store login email immediately.',
    requestedNewEmail: 'newowner@sharmakirana.in',
    currentEmail: 'sharma@snaporder.app',
  });
  assert.equal(okEmailReq.valid, true);

  const okFeedback = validateSupportTicketForm({
    type: 'General Feedback',
    subject: 'Love the QR standee',
    message: 'Customers scan it super fast at our counter.',
  });
  assert.equal(okFeedback.valid, true);
});

test('validateAdminEmailChangeForm rejects same email, invalid format, and duplicates', () => {
  assert.equal(
    validateAdminEmailChangeForm({
      storeId: 'shop-a',
      currentEmail: 'sharma@snaporder.app',
      newEmail: 'sharma@snaporder.app',
      existingShops: [mockShopA, mockShopB],
      existingUsers: mockUsers,
    }).valid,
    false
  );
  assert.equal(
    validateAdminEmailChangeForm({
      storeId: 'shop-a',
      currentEmail: 'sharma@snaporder.app',
      newEmail: 'spice@snaporder.app',
      existingShops: [mockShopA, mockShopB],
      existingUsers: mockUsers,
    }).valid,
    false
  );
  assert.equal(
    validateAdminEmailChangeForm({
      storeId: 'shop-a',
      currentEmail: 'sharma@snaporder.app',
      newEmail: 'fresh.owner@sharmakirana.in',
      existingShops: [mockShopA, mockShopB],
      existingUsers: mockUsers,
    }).valid,
    true
  );
});

test('filterSupportTickets filters by category chips, status chips, and search query', () => {
  const tickets: SupportTicket[] = [
    {
      id: 't-1',
      ticketCode: 'SUP-1042',
      storeId: 'shop-a',
      storeName: 'Sharma Kirana',
      storeSlug: 'sharma-kirana',
      ownerEmail: 'sharma@snaporder.app',
      ownerPhone: '9876543210',
      type: 'Email Change Request',
      priority: 'Urgent',
      subject: 'Switch login email',
      message: 'Move to new business Gmail.',
      requestedNewEmail: 'new@sharma.in',
      status: 'Open',
      adminReply: '',
      createdAt: '2026-12-23T00:00:00.000Z',
      updatedAt: '2026-12-23T00:00:00.000Z',
    },
    {
      id: 't-2',
      ticketCode: 'SUP-1088',
      storeId: 'shop-b',
      storeName: 'Spice Hub',
      storeSlug: 'spice-hub',
      ownerEmail: 'spice@snaporder.app',
      ownerPhone: '9876543211',
      type: 'Feature Suggestion',
      priority: 'Low',
      subject: 'Add combo pricing',
      message: 'Would love lunch combo bundles.',
      status: 'Resolved',
      adminReply: 'Added to roadmap!',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
  ];

  assert.equal(filterSupportTickets(tickets, 'Email Requests', '').length, 1);
  assert.equal(filterSupportTickets(tickets, 'Suggestions', '').length, 1);
  assert.equal(filterSupportTickets(tickets, 'Resolved', '').length, 1);
  assert.equal(filterSupportTickets(tickets, 'All', 'SUP-1042')[0]?.id, 't-1');
  assert.equal(filterSupportTickets(tickets, 'All', 'spice').length, 1);
});

test('buildSupportWhatsAppUrl includes store name and ticket code', () => {
  const url = buildSupportWhatsAppUrl({
    supportNumber: '+91 98765 00000',
    storeName: 'Sharma Kirana',
    storeSlug: 'sharma-kirana',
    ticketCode: 'SUP-1042',
    subject: 'Email Change Request',
  });
  assert.ok(url.startsWith('https://wa.me/919876500000?text='));
  const decoded = decodeURIComponent(url);
  assert.match(decoded, /Sharma Kirana/);
  assert.match(decoded, /SUP-1042/);
});
