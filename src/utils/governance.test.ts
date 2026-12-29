import assert from 'node:assert/strict';
import test from 'node:test';
import type { Shop, StoreImprovementNotice, StoreReview } from '../types';
import {
  buildApprovalWhatsAppUrl,
  buildResellerInviteMessage,
  buildResellerMailtoUrl,
  buildResellerWhatsAppUrl,
  computeAgentPerformance,
  computeStoreRatingSummary,
  evaluateSalesAgentAccess,
  filterNeedsAttentionStores,
  formatResellerEmailError,
  generateReferralCode,
  getOpenNoticesForStore,
  getVisibleStoresForAgent,
  isStaleResendSecretError,
  isStorePubliclyAvailable,
  mapResellerAuthError,
  sortShopsByLowestRating,
  validateAgentForm,
  validateBanReason,
  validateImprovementNotice,
  validateReviewSubmission,
} from './governance';

const baseShop = (overrides: Partial<Shop> = {}): Shop => ({
  id: 'shop-1',
  slug: 'test-shop',
  name: 'Test Shop',
  tagline: 'Fresh',
  businessType: 'restaurant',
  themeColor: '#FF6B00',
  phoneWhatsApp: '9876543210',
  upiId: 'test@upi',
  address: '1 Main Rd',
  isOpen: true,
  status: 'active',
  plan: 'trial',
  tableCount: 4,
  deliverySettings: {
    minOrderAmount: 0,
    freeDeliveryAbove: 500,
    deliveryFeeBelowThreshold: 30,
    homeDeliveryEnabled: true,
    selfPickupEnabled: true,
    dineInEnabled: true,
    estimatedTimeMinutes: 25,
  },
  loyaltySettings: {
    enabled: true,
    pointsPer100: 5,
    pointValueInr: 1,
    minPointsToRedeem: 20,
    maxRedeemPercent: 25,
  },
  createdAt: new Date().toISOString(),
  ...overrides,
});

test('generateReferralCode produces sequential unique codes', () => {
  assert.equal(generateReferralCode([]), 'SO-AGT-01');
  assert.equal(generateReferralCode(['SO-AGT-01', 'SO-AGT-02']), 'SO-AGT-03');
  const code = generateReferralCode(['SO-AGT-01', 'SO-AGT-03']);
  assert.match(code, /^SO-AGT-\d+$/);
  assert.notEqual(code, 'SO-AGT-01');
  assert.notEqual(code, 'SO-AGT-03');
});

test('computeAgentPerformance tracks total, pending, approved, and rejected stores', () => {
  const shops: Shop[] = [
    baseShop({ id: '1', onboardedByAgentId: 'agt-1', approvalStatus: 'pending_approval' }),
    baseShop({ id: '2', onboardedByAgentId: 'agt-1', approvalStatus: 'approved' }),
    baseShop({ id: '3', onboardedByAgentId: 'agt-1', approvalStatus: 'rejected' }),
    baseShop({ id: '4', onboardedByAgentId: 'agt-1' }), // defaults approved
    baseShop({ id: '5', onboardedByAgentId: 'agt-2', approvalStatus: 'pending_approval' }),
  ];
  assert.deepEqual(computeAgentPerformance('agt-1', shops), {
    total: 4,
    pending: 1,
    approved: 2,
    rejected: 1,
  });
});

test('isStorePubliclyAvailable hides pending, rejected, and banned stores', () => {
  assert.equal(isStorePubliclyAvailable(baseShop()), true);
  assert.equal(isStorePubliclyAvailable(baseShop({ approvalStatus: 'pending_approval' })), false);
  assert.equal(isStorePubliclyAvailable(baseShop({ approvalStatus: 'rejected' })), false);
  assert.equal(isStorePubliclyAvailable(baseShop({ isBanned: true })), false);
  assert.equal(isStorePubliclyAvailable(null), false);
});

test('computeStoreRatingSummary calculates avgRating and 5-to-1 breakdown', () => {
  const reviews: StoreReview[] = [
    { id: 'r1', storeId: 's1', orderId: 'o1', customerName: 'A', customerPhone: '9', rating: 5, comment: '', tags: [], createdAt: '' },
    { id: 'r2', storeId: 's1', orderId: 'o2', customerName: 'B', customerPhone: '9', rating: 4, comment: '', tags: [], createdAt: '' },
    { id: 'r3', storeId: 's1', orderId: 'o3', customerName: 'C', customerPhone: '9', rating: 3, comment: '', tags: [], createdAt: '' },
  ];
  const summary = computeStoreRatingSummary(reviews);
  assert.equal(summary.reviewCount, 3);
  assert.equal(summary.avgRating, 4);
  assert.deepEqual(summary.breakdown, { 5: 1, 4: 1, 3: 1, 2: 0, 1: 0 });
});

test('sortShopsByLowestRating & filterNeedsAttentionStores highlight stores under 3.5 stars', () => {
  const sLow = baseShop({ id: 'low', name: 'Low Store', avgRating: 2.8, reviewCount: 5 });
  const sHigh = baseShop({ id: 'high', name: 'High Store', avgRating: 4.8, reviewCount: 12 });
  const sNew = baseShop({ id: 'new', name: 'New Store', avgRating: 0, reviewCount: 0 });
  const sorted = sortShopsByLowestRating([sHigh, sNew, sLow], []);
  assert.equal(sorted[0].shop.id, 'low');
  assert.equal(sorted[1].shop.id, 'high');
  assert.equal(sorted[2].shop.id, 'new');
  const attention = filterNeedsAttentionStores(sorted);
  assert.equal(attention.length, 1);
  assert.equal(attention[0].shop.id, 'low');
});

test('validation helpers reject bad inputs and pass valid data', () => {
  assert.equal(validateReviewSubmission({ orderId: 'o1', rating: 0 }).valid, false);
  assert.equal(validateReviewSubmission({ orderId: 'o1', rating: 5, comment: 'Great!' }).valid, true);
  assert.equal(validateBanReason('no').valid, false);
  assert.equal(validateBanReason('Repeated fake orders').valid, true);
  assert.equal(validateImprovementNotice({ title: 'Hi', message: 'short', priority: 'warning' }).valid, false);
  assert.equal(
    validateImprovementNotice({
      title: 'Improve Delivery',
      message: 'Please reduce late deliveries within 7 days.',
      priority: 'warning',
    }).valid,
    true
  );
  assert.equal(
    validateAgentForm({
      name: 'Ravi Kumar',
      email: 'ravi@example.com',
      phone: '9876543210',
      password: 'password1',
      existingAgents: [],
    }).valid,
    true
  );
  assert.equal(
    validateAgentForm({
      name: 'R',
      email: 'bad',
      phone: '123',
      password: '12',
      existingAgents: [],
    }).valid,
    false
  );
});

test('getOpenNoticesForStore sorts critical before warning before info', () => {
  const notices: StoreImprovementNotice[] = [
    { id: '1', storeId: 's1', title: 'Info', message: 'm', priority: 'info', status: 'open', createdBy: 'admin', createdAt: '2026-01-01T00:00:00Z' },
    { id: '2', storeId: 's1', title: 'Crit', message: 'm', priority: 'critical', status: 'open', createdBy: 'admin', createdAt: '2026-01-01T00:00:00Z' },
    { id: '3', storeId: 's1', title: 'Done', message: 'm', priority: 'critical', status: 'acknowledged', createdBy: 'admin', createdAt: '2026-01-01T00:00:00Z' },
    { id: '4', storeId: 's1', title: 'Warn', message: 'm', priority: 'warning', status: 'open', createdBy: 'admin', createdAt: '2026-01-01T00:00:00Z' },
  ];
  const open = getOpenNoticesForStore(notices, 's1');
  assert.deepEqual(open.map((n) => n.id), ['2', '4', '1']);
});

test('buildApprovalWhatsAppUrl produces valid wa.me link with slug and login url', () => {
  const url = buildApprovalWhatsAppUrl({
    phone: '9876543210',
    shopName: 'Spicy Bite',
    shopSlug: 'spicy-bite',
    ownerEmail: 'owner@spicy.com',
    tempPassword: 'Snap@123',
    origin: 'https://snaporder.ai.studio',
  });
  assert.ok(url.startsWith('https://wa.me/919876543210?text='));
  const decoded = decodeURIComponent(url.split('text=')[1]);
  assert.ok(decoded.includes('spicy-bite'));
  assert.ok(decoded.includes('Snap@123'));
  assert.ok(decoded.includes('APPROVED'));
});

test('isStaleResendSecretError detects outdated RESEND_API_KEY Edge Function error only', () => {
  assert.equal(
    isStaleResendSecretError('Missing Supabase Edge Function secret: RESEND_API_KEY.'),
    true
  );
  assert.equal(
    isStaleResendSecretError(
      'Missing Supabase Edge Function secret(s): SMTP_USER, SMTP_PASS. Configure Gmail SMTP secrets (no RESEND_API_KEY needed).'
    ),
    false
  );
  assert.equal(isStaleResendSecretError('SMTP AUTH PASS failed'), false);
  assert.equal(isStaleResendSecretError(undefined), false);
});

test('formatResellerEmailError translates stale RESEND_API_KEY error to clear redeploy guidance', () => {
  const msg = formatResellerEmailError(
    'Missing Supabase Edge Function secret: RESEND_API_KEY.',
    'clever-function'
  );
  assert.ok(msg.includes('clever-function'));
  assert.ok(msg.includes('SMTP_USER / SMTP_PASS'));
  assert.ok(msg.includes('create-reseller'));

  assert.equal(
    formatResellerEmailError('SMTP AUTH failed', 'clever-function'),
    'SMTP AUTH failed'
  );
});

test('buildResellerInviteMessage, WhatsApp URL, and mailto URL include portal details', () => {
  const text = buildResellerInviteMessage({
    name: 'Vikas Yadav',
    email: 'vsyadav67887@gmail.com',
    referralCode: 'so-agt-01',
    portalUrl: 'https://snaporder.ai.studio/sales',
  });
  assert.ok(text.includes('Vikas Yadav'));
  assert.ok(text.includes('SO-AGT-01'));
  assert.ok(text.includes('https://snaporder.ai.studio/sales'));
  assert.ok(text.includes('Forgot Password'));

  const wa = buildResellerWhatsAppUrl({
    phone: '7700057018',
    name: 'Vikas Yadav',
    email: 'vsyadav67887@gmail.com',
    referralCode: 'SO-AGT-01',
    portalUrl: 'https://snaporder.ai.studio/sales',
  });
  assert.ok(wa.startsWith('https://wa.me/917700057018?text='));

  const mailto = buildResellerMailtoUrl({
    name: 'Vikas Yadav',
    email: 'vsyadav67887@gmail.com',
    referralCode: 'SO-AGT-01',
    portalUrl: 'https://snaporder.ai.studio/sales',
  });
  assert.ok(mailto.startsWith('mailto:vsyadav67887%40gmail.com?subject='));
  assert.ok(mailto.includes('Duklo'));
});

test('evaluateSalesAgentAccess handles missing, banned, inactive, and active agents', () => {
  assert.equal(evaluateSalesAgentAccess(null).allowed, false);
  assert.ok(evaluateSalesAgentAccess(null).error?.includes('No sales agent account found'));

  const baseAgent = {
    id: 'agt-1',
    name: 'Vikas Yadav',
    email: 'vikas@example.com',
    phone: '7700057018',
    referralCode: 'SO-AGT-01',
    passwordHash: '',
    isActive: true,
    isBanned: false,
    banReason: '',
    totalLeads: 0,
    totalApproved: 0,
    createdAt: '',
  };
  assert.equal(evaluateSalesAgentAccess(baseAgent).allowed, true);
  assert.equal(
    evaluateSalesAgentAccess({ ...baseAgent, isActive: false }).allowed,
    false
  );
  const banned = evaluateSalesAgentAccess({
    ...baseAgent,
    isBanned: true,
    banReason: 'Policy violation',
  });
  assert.equal(banned.allowed, false);
  assert.ok(banned.error?.includes('Policy violation'));
});

test('mapResellerAuthError maps Supabase Auth errors into clear reseller messages', () => {
  assert.ok(
    mapResellerAuthError('Invalid login credentials').includes('Incorrect email or password')
  );
  assert.ok(
    mapResellerAuthError('Email not confirmed').includes('confirm your email')
  );
  assert.ok(
    mapResellerAuthError('Too many requests').includes('Too many login attempts')
  );
  assert.equal(mapResellerAuthError('Network timeout'), 'Network timeout');
});

test('getVisibleStoresForAgent enforces Single Sales Partner Visibility Rule', () => {
  const agent1 = {
    id: 'agt-1',
    name: 'Sole Partner',
    email: 'a1@test.com',
    phone: '9876543210',
    referralCode: 'SO-AGT-01',
    passwordHash: '',
    isActive: true,
    isBanned: false,
    banReason: '',
    totalLeads: 0,
    totalApproved: 0,
    createdAt: '',
  };
  const agent2 = { ...agent1, id: 'agt-2', email: 'a2@test.com', referralCode: 'SO-AGT-02' };
  const bannedAgent = { ...agent1, id: 'agt-3', email: 'a3@test.com', isBanned: true };

  const shops = [
    baseShop({ id: 's-admin', name: 'Admin Store' }),
    baseShop({ id: 's-1', name: 'Agent 1 Store', onboardedByAgentId: 'agt-1' }),
    baseShop({ id: 's-2', name: 'Agent 2 Store', onboardedByAgentId: 'agt-2' }),
  ];

  // Sole active partner (even if another agent is banned) sees ALL stores
  const sole = getVisibleStoresForAgent(agent1, shops, [agent1, bannedAgent]);
  assert.equal(sole.isSoleActivePartner, true);
  assert.equal(sole.stores.length, 3);

  // When >1 active partners exist, each sees only their assigned/onboarded stores
  const multi = getVisibleStoresForAgent(agent1, shops, [agent1, agent2]);
  assert.equal(multi.isSoleActivePartner, false);
  assert.deepEqual(multi.stores.map((s) => s.id), ['s-1']);
});
