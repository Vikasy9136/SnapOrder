import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SubscriptionPlanRecord } from '../types';
import {
  buildNewShopRecord,
  checkSlugAvailability,
  inferCategoryFromThemeId,
  isValidIndianMobile,
  validateOnboardingForm,
} from './onboarding';
import {
  buildEffectiveBillingPlan,
  computePricingDisplay,
  computeTrialStatus,
  findShopPlan,
  isPlanCurrentlyActive,
  resolveDefaultTrialPlan,
} from './subscriptions';

const TRIAL_PLAN: SubscriptionPlanRecord = {
  id: 'plan-starter-trial',
  name: 'Starter Trial',
  description: 'Free 14-day trial',
  priceInr: 0,
  billingCycle: 'trial',
  durationDays: 14,
  maxProducts: 25,
  customThemesAllowed: false,
  features: ['Up to 25 items'],
  isActive: true,
  sortOrder: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const MONTHLY_PLAN: SubscriptionPlanRecord = {
  id: 'plan-pro-monthly',
  name: 'Pro Monthly',
  description: 'Monthly growth plan',
  priceInr: 500,
  billingCycle: 'monthly',
  durationDays: 30,
  maxProducts: 250,
  customThemesAllowed: true,
  features: ['Up to 250 items'],
  isActive: true,
  sortOrder: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const YEARLY_PLAN: SubscriptionPlanRecord = {
  id: 'plan-growth-yearly',
  name: 'Growth Yearly',
  description: 'Annual plan with 20% off',
  priceInr: 4800,
  billingCycle: 'yearly',
  durationDays: 365,
  maxProducts: 1000,
  customThemesAllowed: true,
  features: ['Up to 1000 items'],
  isActive: true,
  sortOrder: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('onboarding validation & slug availability', () => {
  const existingShops = [{ slug: 'sharma-kirana' }, { slug: 'spice-hub' }];

  it('blocks reserved slugs and existing store slugs while allowing fresh slugs', () => {
    for (const reserved of [
      'admin',
      'mai-hi-hun',
      'privacy',
      'terms',
      'refund-policy',
      'contact',
      'unsubscribe',
      'delete-data',
      'get-started',
    ]) {
      const res = checkSlugAvailability(reserved, existingShops);
      assert.equal(res.available, false, `Expected ${reserved} to be blocked`);
    }

    assert.equal(checkSlugAvailability('sharma-kirana', existingShops).available, false);
    assert.equal(checkSlugAvailability('Gupta Fresh Mart', existingShops).available, true);
    assert.equal(checkSlugAvailability('Gupta Fresh Mart', existingShops).slug, 'gupta-fresh-mart');
  });

  it('validates 10-digit Indian mobile numbers strictly', () => {
    assert.equal(isValidIndianMobile('9876543210'), true);
    assert.equal(isValidIndianMobile('+91 98765 43210'), true);
    assert.equal(isValidIndianMobile('1234567890'), false);
    assert.equal(isValidIndianMobile('98765'), false);
  });

  it('rejects incomplete onboarding forms and accepts complete valid forms', () => {
    const invalid = validateOnboardingForm(
      {
        ownerName: 'A',
        email: 'bad-email',
        phone: '12345',
        password: '123',
        shopName: '',
        shopSlug: 'mai-hi-hun',
        categoryId: 'bakery',
        consentAccepted: false,
      },
      existingShops
    );
    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.ownerName);
    assert.ok(invalid.errors.email);
    assert.ok(invalid.errors.phone);
    assert.ok(invalid.errors.password);
    assert.ok(invalid.errors.shopName);
    assert.ok(invalid.errors.shopSlug);
    assert.ok(invalid.errors.consentAccepted);

    const valid = validateOnboardingForm(
      {
        ownerName: 'Neha Gupta',
        email: 'neha@example.com',
        phone: '9876543210',
        password: 'securePassword123',
        shopName: 'Gupta Bakery House',
        shopSlug: 'gupta-bakery-house',
        categoryId: 'bakery',
        consentAccepted: true,
      },
      existingShops
    );
    assert.equal(valid.valid, true);
    assert.equal(valid.slug, 'gupta-bakery-house');
  });

  it('creates a new trial shop with matching category theme and 14-day expiry', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    const shop = buildNewShopRecord({
      input: {
        ownerName: 'Neha Gupta',
        email: 'neha@example.com',
        phone: '+91 98765 43210',
        password: 'secretPassword',
        shopName: 'Gupta Bakery',
        shopSlug: 'gupta-bakery',
        categoryId: 'bakery',
        consentAccepted: true,
      },
      selectedPlan: MONTHLY_PLAN,
      billingCycle: 'yearly',
      now,
    });

    assert.equal(shop.slug, 'gupta-bakery');
    assert.equal(shop.plan, 'trial');
    assert.equal(shop.planId, undefined);
    assert.equal(shop.billingCycle, 'yearly');
    assert.equal(shop.businessType, 'restaurant');
    assert.equal(shop.themeId, 'bakery-artisan-oven');
    assert.equal(shop.phoneWhatsApp, '9876543210');

    const trial = computeTrialStatus(shop, 14, now);
    assert.equal(trial.isTrial, true);
    assert.equal(trial.daysLeft, 14);
    assert.equal(trial.label, '14 days left in Free Trial');
  });

  it('infers onboarding category from themeId cleanly', () => {
    assert.equal(inferCategoryFromThemeId('medical-care-pharmacy'), 'pharmacy');
    assert.equal(inferCategoryFromThemeId('bakery-velvet-patisserie'), 'bakery');
    assert.equal(inferCategoryFromThemeId('restaurant-kulhad-cafe'), 'restaurant');
    assert.equal(inferCategoryFromThemeId('lifestyle-studio-minimal'), 'lifestyle');
    assert.equal(inferCategoryFromThemeId('retail-fresh-market'), 'kirana');
  });
});

describe('dynamic pricing toggle & trial countdown', () => {
  it('updates monthly and yearly displayed prices with 20% annual savings', () => {
    assert.equal(computePricingDisplay(TRIAL_PLAN, 'monthly').displayPriceInr, 0);
    assert.equal(computePricingDisplay(TRIAL_PLAN, 'yearly').displayPriceInr, 0);

    const mAsMonthly = computePricingDisplay(MONTHLY_PLAN, 'monthly');
    assert.equal(mAsMonthly.displayPriceInr, 500);
    assert.equal(mAsMonthly.periodLabel, '/mo');

    const mAsYearly = computePricingDisplay(MONTHLY_PLAN, 'yearly');
    assert.equal(mAsYearly.displayPriceInr, 4800);
    assert.equal(mAsYearly.originalPriceInr, 6000);
    assert.equal(mAsYearly.savingsInr, 1200);
    assert.equal(mAsYearly.periodLabel, '/yr');
    assert.equal(mAsYearly.savingsLabel, 'Save 20%');

    const yAsMonthly = computePricingDisplay(YEARLY_PLAN, 'monthly');
    assert.equal(yAsMonthly.displayPriceInr, 400);
    assert.equal(yAsMonthly.periodLabel, '/mo');

    const yAsYearly = computePricingDisplay(YEARLY_PLAN, 'yearly');
    assert.equal(yAsYearly.displayPriceInr, 4800);
    assert.equal(yAsYearly.periodLabel, '/yr');
  });

  it('builds effective checkout plan for selected billing toggle', () => {
    const yearlyCheckout = buildEffectiveBillingPlan(MONTHLY_PLAN, 'yearly');
    assert.equal(yearlyCheckout.priceInr, 4800);
    assert.equal(yearlyCheckout.billingCycle, 'yearly');
    assert.equal(yearlyCheckout.durationDays, 365);

    const monthlyCheckout = buildEffectiveBillingPlan(MONTHLY_PLAN, 'monthly');
    assert.equal(monthlyCheckout.priceInr, 500);
    assert.equal(monthlyCheckout.billingCycle, 'monthly');
    assert.equal(monthlyCheckout.durationDays, 30);
  });

  it('resolves the default trial plan and matches active plan strictly across trial and upgraded states', () => {
    const allPlans = [YEARLY_PLAN, MONTHLY_PLAN, TRIAL_PLAN];
    assert.equal(resolveDefaultTrialPlan(allPlans)?.id, 'plan-starter-trial');

    const trialShop = buildNewShopRecord({
      input: {
        ownerName: 'Amit',
        email: 'amit@example.com',
        phone: '9876543210',
        password: 'password123',
        shopName: 'Amit Mart',
        shopSlug: 'amit-mart',
        categoryId: 'kirana',
        consentAccepted: true,
      },
      selectedPlan: MONTHLY_PLAN,
      billingCycle: 'monthly',
      now: new Date('2026-12-01T10:00:00.000Z'),
    });

    // While on trial, even if planId somehow pointed to a paid plan, only the trial plan is active
    const legacyTrialShop = { ...trialShop, planId: 'plan-pro-monthly' };
    assert.equal(isPlanCurrentlyActive(legacyTrialShop, TRIAL_PLAN), true);
    assert.equal(isPlanCurrentlyActive(legacyTrialShop, MONTHLY_PLAN), false);
    assert.equal(isPlanCurrentlyActive(legacyTrialShop, YEARLY_PLAN), false);
    assert.equal(findShopPlan(legacyTrialShop, allPlans)?.id, 'plan-starter-trial');

    // After verified upgrade to Pro Monthly (yearly billing), only Pro Monthly is active
    const upgradedShop = {
      ...trialShop,
      plan: 'yearly' as const,
      planId: 'plan-pro-monthly',
      billingCycle: 'yearly' as const,
    };
    assert.equal(isPlanCurrentlyActive(upgradedShop, TRIAL_PLAN), false);
    assert.equal(isPlanCurrentlyActive(upgradedShop, MONTHLY_PLAN), true);
    assert.equal(isPlanCurrentlyActive(upgradedShop, YEARLY_PLAN), false);
    assert.equal(findShopPlan(upgradedShop, allPlans)?.id, 'plan-pro-monthly');
  });
});
