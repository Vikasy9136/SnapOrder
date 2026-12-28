import type {
  Campaign,
  OfferTemplate,
  Promotion,
  PromotionDiscountType,
  PromotionTargetType,
  PromotionType,
  StoreBanner,
} from '../types';
import { isSafeBannerLink } from './adminStoreAnalytics';

export interface AutoCtaInput {
  type?: PromotionType;
  targetType: PromotionTargetType;
  storeSlug?: string;
  productId?: string;
  categoryName?: string;
  promoCode?: string;
  customUrl?: string;
  customCtaText?: string;
  overrideCtaText?: boolean;
}

export interface AutoCtaResult {
  ctaText: string;
  ctaLink: string;
  targetId: string;
}

/**
 * Generates CTA button label and destination link automatically so admins and
 * store owners never have to type raw URLs or button text manually.
 */
export function resolveAutoCta(input: AutoCtaInput): AutoCtaResult {
  const cleanSlug = (input.storeSlug || '').trim().replace(/^\/+|\/+$/g, '');
  const cleanProductId = (input.productId || '').trim();
  const cleanCategory = (input.categoryName || '').trim();
  const cleanPromo = (input.promoCode || '').trim().toUpperCase();
  const cleanCustomUrl = (input.customUrl || '').trim();
  const overrideLabel =
    input.overrideCtaText && input.customCtaText && input.customCtaText.trim()
      ? input.customCtaText.trim()
      : '';

  const isOfferType =
    input.type === 'offer' || input.type === 'promo_code' || Boolean(cleanPromo && input.targetType === 'none');

  // If a promo code is configured and target is none (or offer/promo_code with no specific target),
  // automatically wire the button to apply the promo code.
  if (
    cleanPromo &&
    (input.type === 'promo_code' || (isOfferType && input.targetType === 'none'))
  ) {
    const link = cleanSlug ? `/${cleanSlug}?promo=${encodeURIComponent(cleanPromo)}` : '';
    return {
      ctaText: overrideLabel || 'Apply Code',
      ctaLink: link,
      targetId: cleanPromo,
    };
  }

  switch (input.targetType) {
    case 'product': {
      const link =
        cleanSlug && cleanProductId
          ? `/${cleanSlug}?product=${encodeURIComponent(cleanProductId)}`
          : cleanProductId
            ? `?product=${encodeURIComponent(cleanProductId)}`
            : '';
      return {
        ctaText: overrideLabel || 'Order Now',
        ctaLink: link,
        targetId: cleanProductId,
      };
    }

    case 'category': {
      const label = cleanCategory ? `Explore ${cleanCategory}` : 'Explore Category';
      const link =
        cleanSlug && cleanCategory
          ? `/${cleanSlug}?category=${encodeURIComponent(cleanCategory)}`
          : cleanCategory
            ? `?category=${encodeURIComponent(cleanCategory)}`
            : '';
      return {
        ctaText: overrideLabel || label,
        ctaLink: link,
        targetId: cleanCategory,
      };
    }

    case 'store': {
      const link = cleanSlug ? `/${cleanSlug}` : '';
      return {
        ctaText: overrideLabel || 'Visit Store',
        ctaLink: link,
        targetId: cleanSlug,
      };
    }

    case 'referral': {
      return {
        ctaText: overrideLabel || 'Refer & Earn',
        ctaLink: '/dashboard/referrals',
        targetId: 'referrals',
      };
    }

    case 'custom_url': {
      const safeUrl = isSafeBannerLink(cleanCustomUrl) ? cleanCustomUrl : '';
      return {
        ctaText: overrideLabel || 'Learn More',
        ctaLink: safeUrl,
        targetId: safeUrl,
      };
    }

    case 'none':
    default: {
      if (cleanPromo) {
        const link = cleanSlug ? `/${cleanSlug}?promo=${encodeURIComponent(cleanPromo)}` : '';
        return {
          ctaText: overrideLabel || 'Apply Code',
          ctaLink: link,
          targetId: cleanPromo,
        };
      }
      return {
        ctaText: overrideLabel || '',
        ctaLink: '',
        targetId: '',
      };
    }
  }
}

export function isPromotionCurrentlyActive(
  promo: Pick<Promotion, 'isActive' | 'startsAt' | 'expiresAt'>,
  nowMs: number = Date.now()
): boolean {
  if (!promo.isActive) return false;
  if (promo.startsAt) {
    const startMs = Date.parse(promo.startsAt);
    if (Number.isFinite(startMs) && startMs > nowMs) return false;
  }
  if (promo.expiresAt) {
    const endMs = Date.parse(promo.expiresAt);
    if (Number.isFinite(endMs) && endMs < nowMs) return false;
  }
  return true;
}

export function filterActivePromotions(
  promotions: Promotion[],
  options: {
    scope?: Promotion['scope'];
    storeId?: string;
    includePlatformForStore?: boolean;
    nowMs?: number;
  } = {}
): Promotion[] {
  const { scope, storeId, includePlatformForStore = false, nowMs = Date.now() } = options;
  return promotions
    .filter((promo) => {
      if (!isPromotionCurrentlyActive(promo, nowMs)) return false;
      if (scope && promo.scope !== scope) return false;
      if (storeId) {
        if (includePlatformForStore) {
          if (promo.scope === 'platform') return true;
          return promo.storeId === storeId;
        }
        return promo.storeId === storeId;
      }
      return true;
    })
    .sort((a, b) => {
      const sortDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      if (sortDiff !== 0) return sortDiff;
      return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
    });
}

export function getPromotionBadgeText(
  promo: Pick<Promotion, 'badgeText' | 'discountType' | 'discountValue' | 'type'>
): string {
  if (promo.badgeText && promo.badgeText.trim()) return promo.badgeText.trim().toUpperCase();
  const val = Number(promo.discountValue ?? 0);
  if (val > 0) {
    if (promo.discountType === 'flat') return `FLAT ₹${Math.round(val)} OFF`;
    return `${Math.round(val)}% OFF`;
  }
  switch (promo.type) {
    case 'promo_code':
      return 'PROMO CODE';
    case 'offer':
      return 'SPECIAL OFFER';
    case 'ad':
      return 'FEATURED';
    case 'banner':
    default:
      return '';
  }
}

export interface PromoValidationResult {
  valid: boolean;
  code: string;
  discountAmount: number;
  reason?: string;
  promotionId?: string;
  title?: string;
}

/**
 * Validates promo schedule, active state, and minimum order amount, then
 * computes discount amount strictly capped at the item subtotal.
 */
export function validateAndCalculatePromoDiscount(
  promo: Pick<
    Promotion,
    | 'id'
    | 'title'
    | 'promoCode'
    | 'discountType'
    | 'discountValue'
    | 'minOrderAmount'
    | 'isActive'
    | 'startsAt'
    | 'expiresAt'
  > | null | undefined,
  subtotal: number,
  nowMs: number = Date.now()
): PromoValidationResult {
  const safeSubtotal = Math.max(0, Number.isFinite(subtotal) ? subtotal : 0);
  if (!promo) {
    return { valid: false, code: '', discountAmount: 0, reason: 'Promo code not found.' };
  }
  const code = (promo.promoCode || '').trim().toUpperCase();
  if (!code) {
    return { valid: false, code: '', discountAmount: 0, reason: 'This offer has no promo code.' };
  }
  if (!isPromotionCurrentlyActive(promo, nowMs)) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      reason: `Promo code ${code} is inactive or expired.`,
    };
  }
  const minOrder = Math.max(0, Number(promo.minOrderAmount || 0));
  if (safeSubtotal < minOrder) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      reason: `Add ₹${Math.ceil(minOrder - safeSubtotal)} more to use ${code} (min. ₹${Math.round(minOrder)}).`,
    };
  }

  const rawValue = Math.max(0, Number(promo.discountValue || 0));
  if (rawValue <= 0) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      reason: `Promo code ${code} has no discount configured.`,
    };
  }

  const dType: PromotionDiscountType = promo.discountType === 'flat' ? 'flat' : 'percent';
  const rawDiscount = dType === 'flat' ? rawValue : (safeSubtotal * Math.min(100, rawValue)) / 100;
  const discountAmount = Math.min(safeSubtotal, Math.round(rawDiscount));

  return {
    valid: true,
    code,
    discountAmount,
    promotionId: promo.id,
    title: promo.title,
  };
}

export function findApplicablePromoByCode(
  promotions: Promotion[],
  code: string
): Promotion | undefined {
  const normalized = (code || '').trim().toUpperCase();
  if (!normalized) return undefined;
  return promotions.find((p) => (p.promoCode || '').trim().toUpperCase() === normalized);
}

/* ------------------ Legacy Fallback Converters ------------------ */

export function legacyBannerToPromotion(banner: StoreBanner, storeSlug?: string): Promotion {
  const rawLink = (banner.ctaLink || '').trim();
  const safeLink = rawLink && isSafeBannerLink(rawLink) ? rawLink : '';
  const targetType: PromotionTargetType = safeLink
    ? safeLink.includes('?product=')
      ? 'product'
      : safeLink.includes('?category=')
        ? 'category'
        : safeLink.includes('?promo=')
          ? 'none'
          : safeLink.startsWith('/dashboard/referrals')
            ? 'referral'
            : 'custom_url'
    : 'none';
  return {
    id: `legacy-banner-${banner.id}`,
    scope: 'store',
    storeId: banner.storeId,
    type: 'banner',
    title: banner.headline,
    subtitle: banner.subtext || undefined,
    imageUrl: banner.imageUrl,
    targetType,
    targetId: safeLink || undefined,
    ctaText: banner.ctaText || (safeLink ? 'View Offer' : ''),
    ctaLink: safeLink || (storeSlug ? `/${storeSlug}` : ''),
    minOrderAmount: 0,
    isActive: banner.isActive,
    sortOrder: banner.sortOrder ?? 0,
    createdAt: banner.createdAt || new Date().toISOString(),
    updatedAt: banner.updatedAt,
    source: 'legacy_banner',
  };
}

export function legacyOfferToPromotion(offer: OfferTemplate, storeSlug?: string): Promotion {
  const discountType: PromotionDiscountType = offer.discountType === 'flat' ? 'flat' : 'percent';
  const discountValue = Number(offer.discountValue ?? offer.discountPercent ?? 0);
  const promoCode = (offer.promoCode || '').trim().toUpperCase();
  const cta = resolveAutoCta({
    type: 'promo_code',
    targetType: 'none',
    storeSlug,
    promoCode,
  });
  return {
    id: `legacy-offer-${offer.id}`,
    scope: 'store',
    storeId: offer.shopId,
    type: promoCode ? 'promo_code' : 'offer',
    title: offer.title,
    subtitle: offer.messageBody || undefined,
    badgeText:
      discountValue > 0
        ? discountType === 'flat'
          ? `FLAT ₹${Math.round(discountValue)} OFF`
          : `${Math.round(discountValue)}% OFF`
        : 'SPECIAL OFFER',
    targetType: 'none',
    targetId: promoCode || undefined,
    ctaText: cta.ctaText || (promoCode ? 'Apply Code' : ''),
    ctaLink: cta.ctaLink,
    promoCode: promoCode || undefined,
    discountType,
    discountValue: discountValue > 0 ? discountValue : undefined,
    minOrderAmount: Number(offer.minOrderAmount || 0),
    isActive: offer.isActive,
    sortOrder: 50,
    expiresAt: offer.expiresAt || null,
    createdAt: new Date().toISOString(),
    source: 'legacy_offer',
  };
}

export function legacyCampaignToPromotion(campaign: Campaign): Promotion {
  const cta = resolveAutoCta({
    type: 'ad',
    targetType: campaign.shopSlug ? 'store' : 'none',
    storeSlug: campaign.shopSlug,
    customCtaText: campaign.ctaText,
    overrideCtaText: Boolean(campaign.ctaText && campaign.ctaText.trim()),
  });
  return {
    id: `legacy-campaign-${campaign.id}`,
    scope: 'platform',
    storeId: campaign.shopId || null,
    type: 'ad',
    title: campaign.title,
    subtitle: campaign.subtitle || undefined,
    imageUrl: campaign.imageUrl,
    badgeText: campaign.label || 'FEATURED',
    targetType: campaign.shopSlug ? 'store' : 'none',
    targetId: campaign.shopSlug || undefined,
    ctaText: cta.ctaText || 'Visit Store',
    ctaLink: cta.ctaLink,
    minOrderAmount: 0,
    isActive: campaign.isActive,
    sortOrder: campaign.sortOrder ?? 100,
    startsAt: campaign.startDate ? `${campaign.startDate}T00:00:00.000Z` : null,
    expiresAt: campaign.endDate ? `${campaign.endDate}T23:59:59.999Z` : null,
    createdAt: campaign.createdAt || new Date().toISOString(),
    source: 'legacy_campaign',
  };
}
