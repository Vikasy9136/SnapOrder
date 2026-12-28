import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterActivePromotions,
  findApplicablePromoByCode,
  getPromotionBadgeText,
  isPromotionCurrentlyActive,
  resolveAutoCta,
  validateAndCalculatePromoDiscount,
} from './promotions';
import type { Promotion } from '../types';

function makePromo(overrides: Partial<Promotion> = {}): Promotion {
  return {
    id: 'p-1',
    scope: 'store',
    storeId: 's-1',
    type: 'banner',
    title: 'Weekend Feast',
    targetType: 'none',
    ctaText: '',
    ctaLink: '',
    minOrderAmount: 0,
    isActive: true,
    sortOrder: 0,
    createdAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('resolveAutoCta', () => {
  it('auto-generates Order Now CTA for product target', () => {
    const res = resolveAutoCta({
      targetType: 'product',
      storeSlug: 'deep-dairy-farm',
      productId: 'prod-123',
    });
    assert.equal(res.ctaText, 'Order Now');
    assert.equal(res.ctaLink, '/deep-dairy-farm?product=prod-123');
    assert.equal(res.targetId, 'prod-123');
  });

  it('auto-generates Explore <category> CTA for category target', () => {
    const res = resolveAutoCta({
      targetType: 'category',
      storeSlug: 'spice-hub',
      categoryName: 'Paneer & Dairy',
    });
    assert.equal(res.ctaText, 'Explore Paneer & Dairy');
    assert.equal(res.ctaLink, '/spice-hub?category=Paneer%20%26%20Dairy');
  });

  it('auto-generates Apply Code CTA for promo code offer', () => {
    const res = resolveAutoCta({
      type: 'promo_code',
      targetType: 'none',
      storeSlug: 'deep-dairy-farm',
      promoCode: 'save20',
    });
    assert.equal(res.ctaText, 'Apply Code');
    assert.equal(res.ctaLink, '/deep-dairy-farm?promo=SAVE20');
    assert.equal(res.targetId, 'SAVE20');
  });

  it('auto-generates Visit Store CTA for store target', () => {
    const res = resolveAutoCta({
      targetType: 'store',
      storeSlug: '/gupta-store/',
    });
    assert.equal(res.ctaText, 'Visit Store');
    assert.equal(res.ctaLink, '/gupta-store');
  });

  it('auto-generates Refer & Earn CTA for referral target', () => {
    const res = resolveAutoCta({
      targetType: 'referral',
    });
    assert.equal(res.ctaText, 'Refer & Earn');
    assert.equal(res.ctaLink, '/dashboard/referrals');
  });

  it('rejects unsafe custom URLs like javascript:', () => {
    const res = resolveAutoCta({
      targetType: 'custom_url',
      customUrl: 'javascript:alert(1)',
    });
    assert.equal(res.ctaLink, '');
    assert.equal(res.ctaText, 'Learn More');
  });

  it('respects optional custom CTA text override', () => {
    const res = resolveAutoCta({
      targetType: 'product',
      storeSlug: 'deep-dairy-farm',
      productId: 'p1',
      overrideCtaText: true,
      customCtaText: 'Grab Fresh Milk',
    });
    assert.equal(res.ctaText, 'Grab Fresh Milk');
    assert.equal(res.ctaLink, '/deep-dairy-farm?product=p1');
  });
});

describe('isPromotionCurrentlyActive & filterActivePromotions', () => {
  const now = Date.parse('2026-12-28T12:00:00.000Z');

  it('strictly enforces isActive and start/expiry window', () => {
    assert.equal(isPromotionCurrentlyActive(makePromo({ isActive: false }), now), false);
    assert.equal(
      isPromotionCurrentlyActive(makePromo({ startsAt: '2026-12-29T00:00:00.000Z' }), now),
      false
    );
    assert.equal(
      isPromotionCurrentlyActive(makePromo({ expiresAt: '2026-12-27T23:59:59.000Z' }), now),
      false
    );
    assert.equal(
      isPromotionCurrentlyActive(
        makePromo({
          startsAt: '2026-12-20T00:00:00.000Z',
          expiresAt: '2026-12-30T00:00:00.000Z',
        }),
        now
      ),
      true
    );
  });

  it('filters by store + platform and sorts by sortOrder asc then createdAt desc', () => {
    const list: Promotion[] = [
      makePromo({ id: 'old-other', scope: 'store', storeId: 's-2', sortOrder: 0 }),
      makePromo({ id: 'store-b', scope: 'store', storeId: 's-1', sortOrder: 2 }),
      makePromo({ id: 'plat-a', scope: 'platform', storeId: null, sortOrder: 1 }),
      makePromo({ id: 'expired', scope: 'store', storeId: 's-1', sortOrder: 0, expiresAt: '2026-12-01T00:00:00.000Z' }),
    ];
    const active = filterActivePromotions(list, {
      storeId: 's-1',
      includePlatformForStore: true,
      nowMs: now,
    });
    assert.deepEqual(
      active.map((p) => p.id),
      ['plat-a', 'store-b']
    );
  });
});

describe('validateAndCalculatePromoDiscount', () => {
  const now = Date.parse('2026-12-28T12:00:00.000Z');

  it('calculates flat discount capped at subtotal', () => {
    const promo = makePromo({
      promoCode: 'FLAT100',
      discountType: 'flat',
      discountValue: 100,
      minOrderAmount: 200,
    });
    assert.equal(validateAndCalculatePromoDiscount(promo, 150, now).valid, false);
    const ok = validateAndCalculatePromoDiscount(promo, 300, now);
    assert.equal(ok.valid, true);
    assert.equal(ok.discountAmount, 100);
  });

  it('calculates percent discount accurately and rounds cleanly', () => {
    const promo = makePromo({
      promoCode: 'SAVE20',
      discountType: 'percent',
      discountValue: 20,
      minOrderAmount: 100,
    });
    const ok = validateAndCalculatePromoDiscount(promo, 245, now);
    assert.equal(ok.valid, true);
    assert.equal(ok.discountAmount, 49);
  });

  it('rejects expired promo code', () => {
    const promo = makePromo({
      promoCode: 'OLD10',
      discountType: 'percent',
      discountValue: 10,
      expiresAt: '2026-12-20T00:00:00.000Z',
    });
    const res = validateAndCalculatePromoDiscount(promo, 500, now);
    assert.equal(res.valid, false);
    assert.match(res.reason || '', /expired/i);
  });

  it('derives badge text and finds promo case-insensitively', () => {
    const promo = makePromo({ promoCode: 'DIWALI50', discountType: 'flat', discountValue: 50 });
    assert.equal(getPromotionBadgeText(promo), 'FLAT ₹50 OFF');
    assert.equal(findApplicablePromoByCode([promo], 'diwali50')?.id, promo.id);
  });
});
