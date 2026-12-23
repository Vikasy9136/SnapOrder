import { getDefaultThemeForBusinessType, getThemeTemplateById, type StoreThemeTemplate } from '../data/themes';
import type { BusinessType, Shop, SubscriptionPlanRecord } from '../types';
import { isValidEmail, isStrongEnoughPassword, normalizeEmail } from './auth';
import { getSlugValidationError, isReservedSlug, normalizeSlug } from './commerce';
import { addDaysIso, type PricingBillingCycle } from './subscriptions';

export const DEFAULT_TRIAL_DAYS = 14;

export type OnboardingCategoryId =
  | 'kirana'
  | 'restaurant'
  | 'bakery'
  | 'dairy'
  | 'pharmacy'
  | 'lifestyle';

export interface OnboardingCategoryOption {
  id: OnboardingCategoryId;
  label: string;
  businessType: BusinessType;
  defaultThemeId: string;
  taglinePreset: string;
  freeDeliveryAbove: number;
  estimatedTimeMinutes: number;
  dineInEnabled: boolean;
}

export const ONBOARDING_CATEGORIES: OnboardingCategoryOption[] = [
  {
    id: 'kirana',
    label: 'Kirana / Grocery',
    businessType: 'retail',
    defaultThemeId: 'retail-fresh-market',
    taglinePreset: 'Fresh groceries & daily essentials delivered fast',
    freeDeliveryAbove: 499,
    estimatedTimeMinutes: 25,
    dineInEnabled: false,
  },
  {
    id: 'restaurant',
    label: 'Restaurant / Cafe',
    businessType: 'restaurant',
    defaultThemeId: 'restaurant-tandoor-craft',
    taglinePreset: 'Hot fresh meals for table dine-in, pickup & delivery',
    freeDeliveryAbove: 399,
    estimatedTimeMinutes: 30,
    dineInEnabled: true,
  },
  {
    id: 'bakery',
    label: 'Bakery',
    businessType: 'restaurant',
    defaultThemeId: 'bakery-artisan-oven',
    taglinePreset: 'Freshly baked cakes, breads & sweet treats daily',
    freeDeliveryAbove: 499,
    estimatedTimeMinutes: 35,
    dineInEnabled: false,
  },
  {
    id: 'dairy',
    label: 'Dairy',
    businessType: 'retail',
    defaultThemeId: 'retail-daily-bazaar',
    taglinePreset: 'Farm-fresh milk, paneer, curd & pure desi ghee',
    freeDeliveryAbove: 300,
    estimatedTimeMinutes: 20,
    dineInEnabled: false,
  },
  {
    id: 'pharmacy',
    label: 'Pharmacy',
    businessType: 'retail',
    defaultThemeId: 'medical-care-pharmacy',
    taglinePreset: 'Trusted medicines, wellness & healthcare essentials',
    freeDeliveryAbove: 500,
    estimatedTimeMinutes: 25,
    dineInEnabled: false,
  },
  {
    id: 'lifestyle',
    label: 'Lifestyle / Retail',
    businessType: 'retail',
    defaultThemeId: 'lifestyle-studio-minimal',
    taglinePreset: 'Curated lifestyle picks, gifts & everyday fashion',
    freeDeliveryAbove: 799,
    estimatedTimeMinutes: 45,
    dineInEnabled: false,
  },
];

export function getOnboardingCategoryById(id: OnboardingCategoryId): OnboardingCategoryOption {
  return ONBOARDING_CATEGORIES.find((c) => c.id === id) || ONBOARDING_CATEGORIES[0];
}

export function inferCategoryFromThemeId(themeId?: string | null): OnboardingCategoryId {
  if (!themeId) return 'kirana';
  const tpl = getThemeTemplateById(themeId);
  if (!tpl) return 'kirana';
  switch (tpl.category) {
    case 'restaurant':
      return 'restaurant';
    case 'bakery':
      return 'bakery';
    case 'medical':
      return 'pharmacy';
    case 'lifestyle':
      return 'lifestyle';
    case 'retail':
    default:
      return 'kirana';
  }
}

export function isValidIndianMobile(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
  if (digits.length === 12 && digits.startsWith('91')) {
    return /^[6-9]\d{9}$/.test(digits.slice(2));
  }
  return false;
}

export function normalizeIndianMobile10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.slice(0, 10);
}

export interface SlugAvailabilityResult {
  slug: string;
  available: boolean;
  reason?: string;
}

export function checkSlugAvailability(
  rawSlug: string,
  existingShops: Array<{ slug: string }>
): SlugAvailabilityResult {
  const slug = normalizeSlug(rawSlug);
  if (!slug) {
    return { slug: '', available: false, reason: 'Enter a store URL slug.' };
  }
  if (isReservedSlug(slug)) {
    return {
      slug,
      available: false,
      reason: `"/${slug}" is reserved by SnapOrder. Choose another store URL.`,
    };
  }
  const formatErr = getSlugValidationError(slug);
  if (formatErr) {
    return { slug, available: false, reason: formatErr };
  }
  const taken = existingShops.some((s) => s.slug.toLowerCase() === slug);
  if (taken) {
    return {
      slug,
      available: false,
      reason: `"/${slug}" is already taken. Try adding your area or city.`,
    };
  }
  return { slug, available: true };
}

export interface OnboardingFormInput {
  ownerName: string;
  email: string;
  phone: string;
  password: string;
  shopName: string;
  shopSlug: string;
  categoryId: OnboardingCategoryId;
  themeId?: string;
  consentAccepted: boolean;
}

export interface OnboardingFieldErrors {
  ownerName?: string;
  email?: string;
  phone?: string;
  password?: string;
  shopName?: string;
  shopSlug?: string;
  consentAccepted?: string;
}

export function validateOnboardingForm(
  input: OnboardingFormInput,
  existingShops: Array<{ slug: string }>
): { valid: boolean; errors: OnboardingFieldErrors; slug: string } {
  const errors: OnboardingFieldErrors = {};

  if (input.ownerName.trim().length < 2) {
    errors.ownerName = 'Enter the owner’s full name (at least 2 characters).';
  }
  if (!isValidEmail(normalizeEmail(input.email))) {
    errors.email = 'Enter a valid email address.';
  }
  if (!isValidIndianMobile(input.phone)) {
    errors.phone = 'Enter a valid 10-digit Indian mobile / WhatsApp number.';
  }
  if (!isStrongEnoughPassword(input.password)) {
    errors.password = 'Password must be at least 6 characters long.';
  }
  if (input.shopName.trim().length < 2) {
    errors.shopName = 'Enter your store or restaurant name.';
  }
  const slugCheck = checkSlugAvailability(input.shopSlug, existingShops);
  if (!slugCheck.available) {
    errors.shopSlug = slugCheck.reason || 'Choose an available store URL slug.';
  }
  if (!input.consentAccepted) {
    errors.consentAccepted = 'Please agree to the Privacy Policy and Terms to create your store.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    slug: slugCheck.slug,
  };
}

export function resolveOnboardingTheme(
  categoryId: OnboardingCategoryId,
  preferredThemeId?: string
): StoreThemeTemplate {
  if (preferredThemeId) {
    const chosen = getThemeTemplateById(preferredThemeId);
    if (chosen) return chosen;
  }
  const category = getOnboardingCategoryById(categoryId);
  return (
    getThemeTemplateById(category.defaultThemeId) ||
    getDefaultThemeForBusinessType(category.businessType)
  );
}

export function buildNewShopRecord(params: {
  input: OnboardingFormInput;
  selectedPlan?: SubscriptionPlanRecord;
  billingCycle: PricingBillingCycle;
  ownerId?: string;
  shopId?: string;
  now?: Date;
}): Shop {
  const now = params.now ?? new Date();
  const category = getOnboardingCategoryById(params.input.categoryId);
  const theme = resolveOnboardingTheme(params.input.categoryId, params.input.themeId);
  const slug = normalizeSlug(params.input.shopSlug);
  const isTrialPlan =
    !params.selectedPlan ||
    params.selectedPlan.billingCycle === 'trial' ||
    params.selectedPlan.priceInr <= 0;
  const trialDays = isTrialPlan
    ? Math.max(1, params.selectedPlan?.durationDays || DEFAULT_TRIAL_DAYS)
    : DEFAULT_TRIAL_DAYS;
  const trialEndsAt = addDaysIso(trialDays, now);
  const cleanPhone = normalizeIndianMobile10(params.input.phone);

  return {
    id: params.shopId || `shop-${slug}-${now.getTime()}`,
    ownerId: params.ownerId,
    slug,
    name: params.input.shopName.trim(),
    tagline: category.taglinePreset,
    businessType: category.businessType,
    themeColor: theme.primaryColor,
    themeId: theme.id,
    themeConfig: {
      primaryColor: theme.primaryColor,
      accentColor: theme.accentColor,
      cardStyle: theme.cardStyle,
    },
    phoneWhatsApp: cleanPhone,
    upiId: '',
    address: '',
    isOpen: true,
    status: 'active',
    plan: 'trial',
    planId: isTrialPlan ? params.selectedPlan?.id : undefined,
    billingCycle: params.billingCycle,
    planExpiresAt: trialEndsAt,
    enableTableOrdering: category.dineInEnabled,
    tableCount: category.dineInEnabled ? 8 : 0,
    tableLabels: [],
    deliverySettings: {
      minOrderAmount: 0,
      freeDeliveryAbove: category.freeDeliveryAbove,
      deliveryFeeBelowThreshold: 30,
      homeDeliveryEnabled: true,
      selfPickupEnabled: true,
      dineInEnabled: category.dineInEnabled,
      estimatedTimeMinutes: category.estimatedTimeMinutes,
    },
    loyaltySettings: {
      enabled: true,
      pointsPer100: 5,
      pointValueInr: 1,
      minPointsToRedeem: 20,
      maxRedeemPercent: 25,
    },
    createdAt: now.toISOString(),
  };
}
