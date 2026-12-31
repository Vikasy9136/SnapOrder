export interface PlatformSocialLinks {
  instagram?: string;
  youtube?: string;
  whatsapp_channel?: string;
  linkedin?: string;
}

export interface PlatformSettings {
  id: 1;
  brandName: string;
  brandTagline: string;
  logoUrl: string;
  supportEmail: string;
  supportPhone: string;
  supportWhatsapp: string;
  officeAddress: string;
  websiteUrl: string;
  socialLinks: PlatformSocialLinks;
  developerCreditText: string;
  developerCreditUrl: string;
  primaryColor: string;
  secondaryColor: string;
  updatedAt?: string;
}

export const DEFAULT_APP_LOGO_URL = '/brand/logo-icon.png';
export const DEFAULT_FULL_LOGO_URL = '/brand/logo-full.png';
export const DEFAULT_APP_ICON_URL = '/brand/app-icon-512.png';

export const OFFICIAL_BRAND_TAGLINE = 'Smart QR Ordering for Every Shop & Restaurant';
export const OFFICIAL_SHORT_TAGLINE = 'Scan. Order. Pay.';
export const OFFICIAL_SEO_DESCRIPTION =
  'Duklo is a 0% commission Smart QR Ordering platform for Indian kirana stores, cafes, and restaurants. Scan to order with live UPI checkout.';
export const OFFICIAL_STANDEE_TAGLINE = 'Smart QR Ordering • 0% Commission';

export const OFFICIAL_SUPPORT_EMAIL = 'duklo.app@gmail.com';
export const OFFICIAL_SUPPORT_ALIAS_EMAIL = 'duklo.app+support@gmail.com';
export const OFFICIAL_PARTNER_EMAIL = 'duklo.app+partner@gmail.com';
export const OFFICIAL_BILLING_EMAIL = 'duklo.app+billing@gmail.com';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  id: 1,
  brandName: 'Duklo',
  brandTagline: OFFICIAL_BRAND_TAGLINE,
  logoUrl: '',
  supportEmail: OFFICIAL_SUPPORT_EMAIL,
  supportPhone: '',
  supportWhatsapp: '',
  officeAddress: '',
  websiteUrl: '',
  socialLinks: {
    instagram: '',
    youtube: '',
    whatsapp_channel: '',
    linkedin: '',
  },
  developerCreditText: 'Developed by Vikas Yadav',
  developerCreditUrl: '',
  primaryColor: '#0C831F',
  secondaryColor: '#FF6B00',
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHexColor(value: unknown, fallback: string): string {
  const s = typeof value === 'string' ? value.trim() : '';
  return HEX_COLOR_RE.test(s) ? s.toUpperCase() : fallback;
}

export function sanitizeExternalUrl(value: unknown): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function cleanStr(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

const LEGACY_DEFAULT_TAGLINES = new Set([
  'smart qr menu & local ordering',
  'smart qr menu & ordering',
]);

function resolveTagline(raw: unknown, fallback: string): string {
  const s = cleanStr(raw);
  if (!s) return fallback;
  if (LEGACY_DEFAULT_TAGLINES.has(s.toLowerCase())) return fallback;
  return s;
}

const LEGACY_DEFAULT_SUPPORT_EMAILS = new Set([
  'vikashometv91@gmail.com',
  'support@duklo.in',
  'hello@duklo.com',
  'support@snaporder.app',
]);

function resolveSupportEmail(raw: unknown, fallback: string): string {
  const s = cleanStr(raw);
  if (!s) return fallback;
  if (LEGACY_DEFAULT_SUPPORT_EMAILS.has(s.toLowerCase())) return fallback;
  return s;
}

export function normalizePlatformSettings(
  input?: Partial<PlatformSettings> | null
): PlatformSettings {
  const d = DEFAULT_PLATFORM_SETTINGS;
  const rawSocial = input?.socialLinks || {};
  const rawPrimary = sanitizeHexColor(input?.primaryColor, d.primaryColor);
  const rawSecondary = sanitizeHexColor(input?.secondaryColor, d.secondaryColor);
  const isLegacyDefaultPalette = rawPrimary === '#FF6B00' && rawSecondary === '#0C831F';
  return {
    id: 1,
    brandName: cleanStr(input?.brandName) || d.brandName,
    brandTagline: resolveTagline(input?.brandTagline, d.brandTagline),
    logoUrl: sanitizeExternalUrl(input?.logoUrl),
    supportEmail: resolveSupportEmail(input?.supportEmail, d.supportEmail),
    supportPhone: cleanStr(input?.supportPhone),
    supportWhatsapp: cleanStr(input?.supportWhatsapp),
    officeAddress: cleanStr(input?.officeAddress),
    websiteUrl: sanitizeExternalUrl(input?.websiteUrl),
    socialLinks: {
      instagram: sanitizeExternalUrl(rawSocial.instagram),
      youtube: sanitizeExternalUrl(rawSocial.youtube),
      whatsapp_channel: sanitizeExternalUrl(rawSocial.whatsapp_channel),
      linkedin: sanitizeExternalUrl(rawSocial.linkedin),
    },
    developerCreditText: cleanStr(input?.developerCreditText) || d.developerCreditText,
    developerCreditUrl: sanitizeExternalUrl(input?.developerCreditUrl),
    primaryColor: isLegacyDefaultPalette ? d.primaryColor : rawPrimary,
    secondaryColor: isLegacyDefaultPalette ? d.secondaryColor : rawSecondary,
    updatedAt: input?.updatedAt,
  };
}

export function mapPlatformSettingsRow(row: Record<string, unknown>): PlatformSettings {
  const rawSocial =
    row.social_links && typeof row.social_links === 'object' && !Array.isArray(row.social_links)
      ? (row.social_links as Record<string, unknown>)
      : {};

  return normalizePlatformSettings({
    brandName: cleanStr(row.brand_name) || cleanStr(row.app_name),
    brandTagline: cleanStr(row.brand_tagline) || cleanStr(row.tagline),
    logoUrl: cleanStr(row.logo_url),
    supportEmail: cleanStr(row.support_email),
    supportPhone: cleanStr(row.support_phone),
    supportWhatsapp: cleanStr(row.support_whatsapp),
    officeAddress: cleanStr(row.office_address),
    websiteUrl: cleanStr(row.website_url),
    socialLinks: {
      instagram: cleanStr(rawSocial.instagram),
      youtube: cleanStr(rawSocial.youtube),
      whatsapp_channel: cleanStr(rawSocial.whatsapp_channel),
      linkedin: cleanStr(rawSocial.linkedin),
    },
    developerCreditText: cleanStr(row.developer_credit_text) || cleanStr(row.developer_credit),
    developerCreditUrl: cleanStr(row.developer_credit_url),
    primaryColor: cleanStr(row.primary_color),
    secondaryColor: cleanStr(row.secondary_color),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  });
}

export function toPlatformSettingsDbPayload(settings: PlatformSettings): Record<string, unknown> {
  const clean = normalizePlatformSettings(settings);
  return {
    id: 1,
    brand_name: clean.brandName,
    brand_tagline: clean.brandTagline,
    logo_url: clean.logoUrl || null,
    support_email: clean.supportEmail,
    support_phone: clean.supportPhone || null,
    support_whatsapp: clean.supportWhatsapp || null,
    office_address: clean.officeAddress || null,
    website_url: clean.websiteUrl || null,
    social_links: {
      instagram: clean.socialLinks.instagram || '',
      youtube: clean.socialLinks.youtube || '',
      whatsapp_channel: clean.socialLinks.whatsapp_channel || '',
      linkedin: clean.socialLinks.linkedin || '',
    },
    developer_credit_text: clean.developerCreditText,
    developer_credit_url: clean.developerCreditUrl || null,
    primary_color: clean.primaryColor,
    secondary_color: clean.secondaryColor,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Splits a brand name into two halves for the two-tone wordmark
 * (e.g. "Duklo" -> ["Duklo", ""], "Quick Menu" -> ["Quick ", "Menu"]).
 */
export function splitBrandWordmark(brandName: string): [string, string] {
  const clean = (brandName || 'Duklo').trim();
  if (clean.includes(' ')) {
    const idx = clean.lastIndexOf(' ');
    return [clean.slice(0, idx + 1), clean.slice(idx + 1)];
  }
  const camelIdx = clean.slice(1).search(/[A-Z]/);
  if (camelIdx >= 0) {
    return [clean.slice(0, camelIdx + 1), clean.slice(camelIdx + 1)];
  }
  return [clean, ''];
}
