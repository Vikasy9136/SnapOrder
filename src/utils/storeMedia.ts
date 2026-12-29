import type { Shop } from '../types';
import { isSafeHttpOrRelativeUrl } from './theme';

export interface StrictStoreMedia {
  logoUrl: string;
  bannerUrl: string;
}

function isLikelyLogoPath(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes('/logos/');
}

function isLikelyBannerPath(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes('/banners/') || lower.includes('/heroes/');
}

/**
 * Strictly separates a store's Logo URL and Banner URL so they can never be
 * swapped or fall back into each other's slot.
 */
export function resolveStrictStoreMedia(
  shop: Pick<Shop, 'logoUrl' | 'bannerUrl' | 'heroImageUrl' | 'themeConfig'> | null | undefined
): StrictStoreMedia {
  if (!shop) return { logoUrl: '', bannerUrl: '' };

  const rawLogoCandidate = (shop.logoUrl || shop.themeConfig?.logoUrl || '').trim();
  const rawBannerCandidate = (
    shop.bannerUrl ||
    shop.themeConfig?.bannerUrl ||
    shop.heroImageUrl ||
    ''
  ).trim();

  const logoUrl =
    rawLogoCandidate &&
    isSafeHttpOrRelativeUrl(rawLogoCandidate) &&
    !isLikelyBannerPath(rawLogoCandidate)
      ? rawLogoCandidate
      : '';

  const bannerUrl =
    rawBannerCandidate &&
    isSafeHttpOrRelativeUrl(rawBannerCandidate) &&
    !isLikelyLogoPath(rawBannerCandidate) &&
    rawBannerCandidate !== logoUrl
      ? rawBannerCandidate
      : '';

  return { logoUrl, bannerUrl };
}
