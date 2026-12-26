import {
  getDefaultThemeForBusinessType,
  getThemeTemplateById,
  type ThemeCardStyle,
  type ThemeHeroStyle,
} from '../data/themes';
import type { Shop, ShopThemeConfig } from '../types';

export interface ResolvedShopTheme {
  id: string;
  name: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  cardStyle: ThemeCardStyle;
  heroStyle: ThemeHeroStyle;
  bannerStyle: 'classic' | 'gradient' | 'bold' | 'minimal';
  borderRadius: 'sharp' | 'rounded' | 'soft';
  bannerUrl?: string;
  bannerHeadline?: string;
  logoUrl?: string;
}

const SAFE_RASTER_DATA_URL_RE = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeHttpOrRelativeUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (SAFE_RASTER_DATA_URL_RE.test(trimmed)) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveShopTheme(
  shop: Pick<Shop, 'businessType' | 'themeColor' | 'heroImageUrl' | 'themeId' | 'themeConfig'>
): ResolvedShopTheme {
  const base =
    getThemeTemplateById(shop.themeId) || getDefaultThemeForBusinessType(shop.businessType);
  const cfg: ShopThemeConfig | undefined = shop.themeConfig;

  const primaryColor = cfg?.primaryColor || shop.themeColor || base.primaryColor;
  const accentColor = cfg?.accentColor || base.accentColor;
  const rawBanner = cfg?.bannerUrl || shop.heroImageUrl;
  const bannerUrl = isSafeHttpOrRelativeUrl(rawBanner) ? rawBanner : undefined;
  const logoUrl = isSafeHttpOrRelativeUrl(cfg?.logoUrl) ? cfg?.logoUrl : undefined;
  const bannerStyle =
    cfg?.bannerStyle === 'gradient' ||
    cfg?.bannerStyle === 'bold' ||
    cfg?.bannerStyle === 'minimal'
      ? cfg.bannerStyle
      : 'classic';

  return {
    id: base.id,
    name: base.name,
    primaryColor,
    accentColor,
    backgroundColor: base.backgroundColor,
    surfaceColor: base.surfaceColor,
    textColor: base.textColor,
    cardStyle: cfg?.cardStyle || base.cardStyle,
    heroStyle: base.heroStyle,
    bannerStyle,
    borderRadius: base.borderRadius,
    bannerUrl,
    bannerHeadline: cfg?.bannerHeadline?.trim() || undefined,
    logoUrl,
  };
}

export function getThemeRadiusClass(radius: ResolvedShopTheme['borderRadius']): string {
  if (radius === 'sharp') return 'rounded-md';
  if (radius === 'soft') return 'rounded-2xl';
  return 'rounded-xl';
}

export function getThemeButtonRadiusClass(radius: ResolvedShopTheme['borderRadius']): string {
  if (radius === 'sharp') return 'rounded-md';
  if (radius === 'soft') return 'rounded-xl';
  return 'rounded-lg';
}
