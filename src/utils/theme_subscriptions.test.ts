import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { THEME_TEMPLATES } from '../data/themes';
import {
  ADMIN_PATH,
  generateOrderCode,
  isReservedSlug,
  isValidPhone,
  isValidSlug,
  isValidUpiId,
  RESERVED_SLUGS,
  sanitizeAdminPath,
} from './commerce';
import {
  computeSubscriptionRevenueSummary,
  getPaymentStatusMeta,
  getRemainingPlanDays,
  isPlanExpired,
  validateUtrNumber,
} from './subscriptions';
import { isSafeHttpOrRelativeUrl, resolveShopTheme } from './theme';

describe('SnapOrder branding & security validation', () => {
  it('uses SO prefix fallback when slug is empty', () => {
    const code = generateOrderCode('', 0);
    assert.ok(code.startsWith('SO-'), `Expected SO- prefix, got ${code}`);
  });

  it('generates distinct order codes when anonymous shoppers all pass existingCount = 0', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generateOrderCode('deep-dairy-farm', 0);
      assert.match(code, /^DDF-1001-[2-9A-HJ-NP-Z]{4}$/);
      codes.add(code);
    }
    assert.equal(codes.size, 50);
  });

  it('blocks legal, support, default admin, and secret admin routes in RESERVED_SLUGS', () => {
    assert.ok(RESERVED_SLUGS.includes('refund-policy'));
    assert.ok(RESERVED_SLUGS.includes('contact'));
    assert.ok(RESERVED_SLUGS.includes('admin'));
    assert.ok(RESERVED_SLUGS.includes('mai-hi-hun'));
    assert.ok(RESERVED_SLUGS.includes(ADMIN_PATH));
    assert.equal(isReservedSlug('admin'), true);
    assert.equal(isReservedSlug('mai-hi-hun'), true);
    assert.equal(isReservedSlug(ADMIN_PATH), true);
    assert.equal(isValidSlug('admin'), false);
    assert.equal(isValidSlug('mai-hi-hun'), false);
    assert.equal(isValidSlug('refund-policy'), false);
    assert.equal(isValidSlug('contact'), false);
    assert.equal(isValidSlug('privacy'), false);
    assert.equal(isValidSlug('terms'), false);
    assert.equal(isValidSlug('sharma-kirana'), true);
  });

  it('sanitizes VITE_ADMIN_PATH safely with mai-hi-hun fallback', () => {
    assert.equal(sanitizeAdminPath(''), 'mai-hi-hun');
    assert.equal(sanitizeAdminPath(undefined), 'mai-hi-hun');
    assert.equal(sanitizeAdminPath('/My-Secret-Gate/'), 'my-secret-gate');
    assert.equal(sanitizeAdminPath('///ADMIN_BAD///'), 'mai-hi-hun');
    assert.equal(ADMIN_PATH, 'mai-hi-hun');
  });

  it('strictly validates UPI IDs and phone numbers', () => {
    assert.equal(isValidUpiId('sharmakirana@okaxis'), true);
    assert.equal(isValidUpiId('9876543210@ybl'), true);
    assert.equal(isValidUpiId('invalid-upi'), false);
    assert.equal(isValidUpiId('bad@123'), false);
    assert.equal(isValidUpiId('<script>@okaxis'), false);

    assert.equal(isValidPhone('9876543210'), true);
    assert.equal(isValidPhone('+91 98765 43210'), true);
    assert.equal(isValidPhone('12345'), false);
  });
});

describe('Theme template engine', () => {
  it('provides 2-3 templates for each required category', () => {
    const categories = ['retail', 'restaurant', 'bakery', 'medical', 'lifestyle'] as const;
    for (const cat of categories) {
      const count = THEME_TEMPLATES.filter((t) => t.category === cat).length;
      assert.ok(count >= 2 && count <= 3, `Expected 2-3 templates for ${cat}, got ${count}`);
    }
  });

  it('resolves shop overrides safely and rejects unsafe banner URLs', () => {
    assert.equal(isSafeHttpOrRelativeUrl('https://example.com/banner.jpg'), true);
    assert.equal(isSafeHttpOrRelativeUrl('/assets/banner.jpg'), true);
    assert.equal(isSafeHttpOrRelativeUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpOrRelativeUrl('data:image/svg+xml,<svg/>'), false);

    const resolved = resolveShopTheme({
      businessType: 'restaurant',
      themeColor: '#111111',
      heroImageUrl: 'https://example.com/hero.jpg',
      themeId: 'bistro-spice',
      themeConfig: {
        primaryColor: '#B45309',
        cardStyle: 'list',
        bannerUrl: 'javascript:alert(1)',
        bannerHeadline: 'Wood-Fired Specials',
      },
    });
    assert.equal(resolved.primaryColor, '#B45309');
    assert.equal(resolved.cardStyle, 'list');
    assert.equal(resolved.bannerUrl, undefined);
    assert.equal(resolved.bannerHeadline, 'Wood-Fired Specials');
  });
});

describe('UPI UTR validation & subscription helpers', () => {
  it('allows empty optional UTR, enforces required UTR, strips spaces/dashes, and validates 12 digits', () => {
    assert.deepEqual(validateUtrNumber(''), { valid: true, normalized: '' });
    assert.equal(validateUtrNumber('', { required: true }).valid, false);
    assert.equal(
      validateUtrNumber('', { required: true }).error,
      'Please enter the valid 12-digit UTR number from your UPI app'
    );
    assert.deepEqual(validateUtrNumber(' 4123-4567 8901 ', { required: true }), {
      valid: true,
      normalized: '412345678901',
    });
    assert.equal(validateUtrNumber('12345').valid, false);
    assert.equal(validateUtrNumber('41234567890A').valid, false);
    assert.equal(validateUtrNumber('4123456789012').valid, false);
  });

  it('computes payment status metadata labels', () => {
    assert.equal(getPaymentStatusMeta('pending_verification').label, 'Pending Verification');
    assert.equal(getPaymentStatusMeta('verified').label, 'Payment Verified');
    assert.equal(getPaymentStatusMeta('paid').label, 'Payment Verified');
    assert.equal(getPaymentStatusMeta('rejected').label, 'Payment Failed / Rejected');
    assert.equal(getPaymentStatusMeta('cod_pending').label, 'COD Pending');
  });

  it('calculates remaining days, expiry state, and revenue summary', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    assert.equal(getRemainingPlanDays('2026-12-11T00:00:00Z', now), 10);
    assert.equal(isPlanExpired('2026-11-30T23:59:59Z', now), true);
    assert.equal(isPlanExpired('2026-12-02T00:00:00Z', now), false);

    const summary = computeSubscriptionRevenueSummary([
      {
        id: '1',
        shopId: 's1',
        shopName: 'A',
        planId: 'p1',
        planName: 'Monthly',
        amountInr: 499,
        status: 'paid',
        provider: 'razorpay',
        periodStart: now.toISOString(),
        periodEnd: now.toISOString(),
        createdAt: now.toISOString(),
      },
      {
        id: '2',
        shopId: 's2',
        shopName: 'B',
        planId: 'p2',
        planName: 'Yearly',
        amountInr: 4999,
        status: 'simulated',
        provider: 'razorpay_sandbox',
        periodStart: now.toISOString(),
        periodEnd: now.toISOString(),
        createdAt: now.toISOString(),
      },
      {
        id: '3',
        shopId: 's3',
        shopName: 'C',
        planId: 'p1',
        planName: 'Monthly',
        amountInr: 499,
        status: 'pending',
        provider: 'manual',
        periodStart: now.toISOString(),
        periodEnd: now.toISOString(),
        createdAt: now.toISOString(),
      },
    ]);
    assert.equal(summary.totalCollected, 5498);
    assert.equal(summary.liveCount, 1);
    assert.equal(summary.simulatedCount, 1);
    assert.equal(summary.pendingCount, 1);
  });
});
