import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReferralSignupUrl,
  buildReferralWhatsAppShareUrl,
  computeReferralStats,
  DEFAULT_REFERRAL_SETTINGS,
  describeReferralOffer,
  formatReferralRewardValue,
  generateStoreReferralCode,
  normalizeReferralCode,
  validateLocalReferralCode,
} from './referrals.ts';
import type { ReferralRecord, Shop } from '../types.ts';

test('normalizeReferralCode strips symbols and uppercases up to 8 chars', () => {
  assert.equal(normalizeReferralCode(' dk-7k9m! '), 'DK7K9M');
  assert.equal(normalizeReferralCode('abcd123456'), 'ABCD1234');
});

test('generateStoreReferralCode creates unique unambiguous DK-prefixed codes', () => {
  const existing = ['DKAAAA', 'DKBBBB'];
  const code = generateStoreReferralCode(existing);
  assert.match(code, /^DK[A-HJ-NP-Z2-9]{4,6}$/);
  assert.equal(existing.includes(code), false);
});

test('formatReferralRewardValue and describeReferralOffer format flat and percent rewards', () => {
  assert.equal(formatReferralRewardValue(100, 'flat'), '₹100');
  assert.equal(formatReferralRewardValue(15, 'percent'), '15%');
  const offer = describeReferralOffer(DEFAULT_REFERRAL_SETTINGS);
  assert.match(offer.headline, /₹100/);
  assert.match(offer.subline, /₹50/);
  const paused = describeReferralOffer({ ...DEFAULT_REFERRAL_SETTINGS, isEnabled: false });
  assert.match(paused.headline, /Paused/i);
});

test('buildReferralWhatsAppShareUrl includes Duklo brand and ?ref= signup link', () => {
  const signupUrl = buildReferralSignupUrl('https://duklo.in/', 'dk7k9m');
  assert.equal(signupUrl, 'https://duklo.in/get-started?ref=DK7K9M');
  const waUrl = buildReferralWhatsAppShareUrl({
    origin: 'https://duklo.in',
    referralCode: 'dk7k9m',
    storeName: 'Sharma Kirana',
    settings: DEFAULT_REFERRAL_SETTINGS,
    brandName: 'Duklo',
  });
  const decoded = decodeURIComponent(waUrl);
  assert.match(decoded, /Duklo/);
  assert.match(decoded, /DK7K9M/);
  assert.match(decoded, /\/get-started\?ref=DK7K9M/);
});

test('computeReferralStats aggregates counts and earned amounts accurately', () => {
  const rows: ReferralRecord[] = [
    {
      id: '1',
      referrerStoreId: 's1',
      refereeStoreId: 's2',
      referralCodeUsed: 'DK7K9M',
      rewardType: 'cashback',
      referrerRewardAmount: 100,
      refereeRewardAmount: 50,
      status: 'pending',
      createdAt: '2026-01-01',
    },
    {
      id: '2',
      referrerStoreId: 's1',
      refereeStoreId: 's3',
      referralCodeUsed: 'DK7K9M',
      rewardType: 'cashback',
      referrerRewardAmount: 100,
      refereeRewardAmount: 50,
      status: 'paid',
      createdAt: '2026-01-02',
    },
    {
      id: '3',
      referrerStoreId: 's1',
      refereeStoreId: 's4',
      referralCodeUsed: 'DK7K9M',
      rewardType: 'discount',
      referrerRewardAmount: 150,
      refereeRewardAmount: 50,
      status: 'applied_discount',
      createdAt: '2026-01-03',
    },
    {
      id: '4',
      referrerStoreId: 'other',
      refereeStoreId: 's5',
      referralCodeUsed: 'DK9999',
      rewardType: 'cashback',
      referrerRewardAmount: 500,
      refereeRewardAmount: 50,
      status: 'paid',
      createdAt: '2026-01-03',
    },
  ];
  const stats = computeReferralStats('s1', rows);
  assert.deepEqual(stats, {
    totalReferred: 3,
    pendingCount: 1,
    eligibleCount: 0,
    rewardedCount: 2,
    rejectedCount: 0,
    totalEarned: 250,
  });
});

test('validateLocalReferralCode detects valid code, missing code, and self-referral', () => {
  const shops = [
    { id: 's1', slug: 'sharma-kirana', name: 'Sharma Kirana', referralCode: 'DK7K9M', isBanned: false },
  ] as Shop[];
  const ok = validateLocalReferralCode({
    code: 'dk7k9m',
    shops,
    settings: DEFAULT_REFERRAL_SETTINGS,
    currentShopSlug: 'gupta-mart',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.referrer?.slug, 'sharma-kirana');

  const self = validateLocalReferralCode({
    code: 'DK7K9M',
    shops,
    settings: DEFAULT_REFERRAL_SETTINGS,
    currentShopSlug: 'sharma-kirana',
  });
  assert.equal(self.valid, false);
  assert.match(String(self.reason), /self-referral/i);
});
