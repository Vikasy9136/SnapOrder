import type {
  DemoVideoSettings,
  SiteContactSettings,
  SiteSettings,
} from '../types';
import { normalizeIndianWhatsAppPhone } from './whatsapp';

export const DEFAULT_SITE_CONTACT: SiteContactSettings = {
  supportEmail: 'duklo.app+support@gmail.com',
  billingEmail: 'duklo.app+billing@gmail.com',
  privacyEmail: 'duklo.app+support@gmail.com',
  legalEmail: 'duklo.app+support@gmail.com',
  whatsappNumber: '+91 98765 00000',
  businessHours: 'Monday – Saturday, 10:00 AM – 7:00 PM',
  businessHoursNote: 'Closed on Sundays & Indian national holidays.',
  officeAddress: '[Your Business Address, City, State, PIN]',
  officeRegionNote: 'India · Operating nationwide online',
  grievanceOfficerName: '[Officer Full Name]',
  grievanceSla: 'Ack. 24h · Resolved ≤15 business days',
  supportHeadline: 'Contact Us',
  supportDescription:
    'Need help setting up your Duklo storefront, verifying a Razorpay subscription invoice, or submitting a privacy/grievance request? Reach our team using the details below.',
};

export const DEFAULT_DEMO_VIDEO: DemoVideoSettings = {
  url: '',
  title: 'How Duklo works in 60 seconds',
  description:
    'See how a local shop launches a QR storefront, accepts direct UPI payments, and manages live orders.',
  sourceType: '',
};

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  contact: DEFAULT_SITE_CONTACT,
  demoVideo: DEFAULT_DEMO_VIDEO,
};

function pickNonEmpty(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

const LEGACY_SITE_EMAILS = new Set([
  'support@snaporder.app',
  'billing@snaporder.app',
  'privacy@snaporder.app',
  'legal@snaporder.app',
  'support@duklo.in',
  'hello@duklo.com',
]);

function pickContactEmail(value: unknown, fallback: string): string {
  const picked = pickNonEmpty(value, fallback);
  return LEGACY_SITE_EMAILS.has(picked.toLowerCase()) ? fallback : picked;
}

/**
 * Merges saved dynamic site settings with static defaults so any empty or
 * unconfigured field seamlessly falls back to the built-in default copy.
 */
export function resolveSiteSettings(
  custom?: Partial<SiteSettings> | null
): SiteSettings {
  const c = custom?.contact;
  const d = custom?.demoVideo;

  const rawVideoUrl = typeof d?.url === 'string' ? d.url.trim() : '';
  const safeVideoUrl = isValidVideoUrl(rawVideoUrl) ? rawVideoUrl : '';

  return {
    contact: {
      supportEmail: pickContactEmail(c?.supportEmail, DEFAULT_SITE_CONTACT.supportEmail),
      billingEmail: pickContactEmail(c?.billingEmail, DEFAULT_SITE_CONTACT.billingEmail),
      privacyEmail: pickContactEmail(c?.privacyEmail, DEFAULT_SITE_CONTACT.privacyEmail),
      legalEmail: pickContactEmail(c?.legalEmail, DEFAULT_SITE_CONTACT.legalEmail),
      whatsappNumber: pickNonEmpty(c?.whatsappNumber, DEFAULT_SITE_CONTACT.whatsappNumber),
      businessHours: pickNonEmpty(c?.businessHours, DEFAULT_SITE_CONTACT.businessHours),
      businessHoursNote: pickNonEmpty(
        c?.businessHoursNote,
        DEFAULT_SITE_CONTACT.businessHoursNote
      ),
      officeAddress: pickNonEmpty(c?.officeAddress, DEFAULT_SITE_CONTACT.officeAddress),
      officeRegionNote: pickNonEmpty(c?.officeRegionNote, DEFAULT_SITE_CONTACT.officeRegionNote),
      grievanceOfficerName: pickNonEmpty(
        c?.grievanceOfficerName,
        DEFAULT_SITE_CONTACT.grievanceOfficerName
      ),
      grievanceSla: pickNonEmpty(c?.grievanceSla, DEFAULT_SITE_CONTACT.grievanceSla),
      supportHeadline: pickNonEmpty(c?.supportHeadline, DEFAULT_SITE_CONTACT.supportHeadline),
      supportDescription: pickNonEmpty(
        c?.supportDescription,
        DEFAULT_SITE_CONTACT.supportDescription
      ),
    },
    demoVideo: {
      url: safeVideoUrl,
      title: pickNonEmpty(d?.title, DEFAULT_DEMO_VIDEO.title),
      description: pickNonEmpty(d?.description, DEFAULT_DEMO_VIDEO.description),
      sourceType:
        safeVideoUrl && (d?.sourceType === 'upload' || d?.sourceType === 'url')
          ? d.sourceType
          : safeVideoUrl
            ? 'url'
            : '',
      updatedAt: d?.updatedAt,
    },
    updatedAt: custom?.updatedAt,
  };
}

/**
 * Returns true if the URL is a safe http/https URL or root-relative path.
 * Blocks javascript:, data:, vbscript:, and malformed protocols.
 */
export function isValidVideoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidEmailOrEmpty(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export type ParsedDemoVideo =
  | { kind: 'none' }
  | { kind: 'youtube'; embedUrl: string }
  | { kind: 'vimeo'; embedUrl: string }
  | { kind: 'video'; src: string };

/**
 * Safely classifies a demo video URL into a privacy-friendly YouTube/Vimeo
 * embed URL or a direct HTML5 video stream URL.
 */
export function parseDemoVideoEmbed(rawUrl?: string | null): ParsedDemoVideo {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || !isValidVideoUrl(trimmed)) {
    return { kind: 'none' };
  }

  if (trimmed.startsWith('/')) {
    return { kind: 'video', src: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    // YouTube links (watch?v=, youtu.be/, shorts/, embed/)
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      let id = '';
      if (parsed.pathname === '/watch') {
        id = parsed.searchParams.get('v') || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        id = parsed.pathname.split('/')[2] || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        id = parsed.pathname.split('/')[2] || '';
      }
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          kind: 'youtube',
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
        };
      }
    }

    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          kind: 'youtube',
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
        };
      }
    }

    // Vimeo links
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const id =
        host === 'player.vimeo.com' && parts[0] === 'video' ? parts[1] || '' : parts[0] || '';
      if (/^\d{5,15}$/.test(id)) {
        return {
          kind: 'vimeo',
          embedUrl: `https://player.vimeo.com/video/${id}`,
        };
      }
    }

    return { kind: 'video', src: trimmed };
  } catch {
    return { kind: 'none' };
  }
}

export function buildSupportWhatsAppUrl(phone: string, message?: string): string | null {
  const normalized = normalizeIndianWhatsAppPhone(phone);
  if (normalized.length < 10) return null;
  const text = message || 'Hi Duklo team, I need help with my storefront.';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
