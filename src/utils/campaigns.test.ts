import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCampaignBillingSummary,
  getActiveCampaigns,
  getDefaultQRDesign,
  resolveQRDesignForShop,
} from './campaigns';
import type { Campaign } from '../types';

const sampleCampaigns: Campaign[] = [
  {
    id: 'c1',
    shopId: 's1',
    shopSlug: 'sharma-kirana',
    shopName: 'Sharma Kirana',
    title: 'Active Promo',
    subtitle: 'Sub',
    label: 'Featured',
    ctaText: 'Shop Now',
    accentColor: '#0C831F',
    billingType: 'paid',
    amountCharged: 1499,
    paymentStatus: 'paid',
    durationDays: 14,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    isActive: true,
    sortOrder: 2,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'c2',
    shopId: 's2',
    shopSlug: 'spice-hub',
    shopName: 'Spice Hub',
    title: 'First Slot',
    subtitle: 'Sub',
    label: 'Trending',
    ctaText: 'Order Now',
    accentColor: '#C83E2B',
    billingType: 'paid',
    amountCharged: 999,
    paymentStatus: 'pending',
    durationDays: 7,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    isActive: true,
    sortOrder: 1,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'c3',
    shopId: 's1',
    shopSlug: 'sharma-kirana',
    shopName: 'Sharma Kirana',
    title: 'Paused',
    subtitle: 'Sub',
    label: 'Featured',
    ctaText: 'Shop',
    accentColor: '#0B6E4F',
    billingType: 'subscription',
    amountCharged: 0,
    paymentStatus: 'included',
    durationDays: 30,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    isActive: false,
    sortOrder: 0,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'c4',
    shopId: 's2',
    shopSlug: 'spice-hub',
    shopName: 'Spice Hub',
    title: 'Expired',
    subtitle: 'Sub',
    label: 'Old',
    ctaText: 'View',
    accentColor: '#C83E2B',
    billingType: 'subscription',
    amountCharged: 0,
    paymentStatus: 'included',
    durationDays: 7,
    startDate: '2026-11-01',
    endDate: '2026-11-10',
    isActive: true,
    sortOrder: 3,
    createdAt: '2026-11-01T00:00:00Z',
  },
];

test('getActiveCampaigns filters paused and expired campaigns and sorts by sortOrder', () => {
  const active = getActiveCampaigns(sampleCampaigns, new Date('2026-12-20T00:00:00Z'));
  assert.equal(active.length, 2);
  assert.equal(active[0].id, 'c2');
  assert.equal(active[1].id, 'c1');
});

test('computeCampaignBillingSummary calculates collected, pending, and subscription totals', () => {
  const summary = computeCampaignBillingSummary(sampleCampaigns);
  assert.equal(summary.totalCount, 4);
  assert.equal(summary.activeCount, 3);
  assert.equal(summary.collectedRevenue, 1499);
  assert.equal(summary.pendingRevenue, 999);
  assert.equal(summary.subscriptionCount, 2);
});

test('getDefaultQRDesign returns restaurant vs retail copy cleanly', () => {
  const rest = getDefaultQRDesign({ name: 'Spice Hub', themeColor: '#C83E2B', businessType: 'restaurant' });
  assert.equal(rest.headerText, 'SCAN FOR LIVE MENU');
  assert.equal(rest.logoStyle, 'icon');
  const retail = getDefaultQRDesign({ name: 'Sharma Kirana', themeColor: '#0C831F', businessType: 'retail' });
  assert.equal(retail.headerText, 'SCAN TO ORDER FRESH');
  assert.equal(retail.logoStyle, 'icon');
});

test('resolveQRDesignForShop syncs dynamic store logo above and inside QR code', () => {
  const logoUrl = 'https://cdn.example.com/spice-hub-logo.png';
  const withLogo = getDefaultQRDesign({
    name: 'Spice Hub',
    themeColor: '#C83E2B',
    businessType: 'restaurant',
    themeConfig: { logoUrl },
  });
  assert.equal(withLogo.logoStyle, 'image');
  assert.equal(withLogo.logoImageUrl, logoUrl);
  assert.equal(withLogo.showCenterLogo, true);

  // Saved icon-only design without a custom QR logo inherits the live store logo
  const resolved = resolveQRDesignForShop({
    name: 'Spice Hub',
    themeColor: '#C83E2B',
    businessType: 'restaurant',
    themeConfig: { logoUrl },
    qrDesign: {
      ...getDefaultQRDesign({ name: 'Spice Hub', themeColor: '#C83E2B', businessType: 'restaurant' }),
      logoStyle: 'icon',
      logoImageUrl: undefined,
    },
  });
  assert.equal(resolved.logoStyle, 'image');
  assert.equal(resolved.logoImageUrl, logoUrl);

  // Explicit custom QR image or monogram choice is preserved
  const customImg = resolveQRDesignForShop({
    name: 'Spice Hub',
    themeColor: '#C83E2B',
    businessType: 'restaurant',
    themeConfig: { logoUrl },
    qrDesign: {
      ...withLogo,
      logoImageUrl: 'https://cdn.example.com/custom-qr-logo.png',
    },
  });
  assert.equal(customImg.logoImageUrl, 'https://cdn.example.com/custom-qr-logo.png');

  const monogram = resolveQRDesignForShop({
    name: 'Spice Hub',
    themeColor: '#C83E2B',
    businessType: 'restaurant',
    themeConfig: { logoUrl },
    qrDesign: {
      ...withLogo,
      logoStyle: 'monogram',
      logoImageUrl: undefined,
    },
  });
  assert.equal(monogram.logoStyle, 'monogram');
});
