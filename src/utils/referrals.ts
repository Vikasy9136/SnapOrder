import type {
  ReferralRecord,
  ReferralSettings,
  ReferralStatus,
  Shop,
} from '../types';
import { getBaseUrl } from './url';

export const REFERRAL_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  id: 1,
  isEnabled: true,
  rewardType: 'both',
  referrerRewardAmount: 100,
  refereeRewardAmount: 50,
  rewardUnit: 'flat',
  minTrigger: 'first_paid_subscription',
};

export function normalizeReferralCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function generateStoreReferralCode(existingCodes: string[] = []): string {
  const taken = new Set(existingCodes.map((c) => normalizeReferralCode(c)).filter(Boolean));
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const len = attempt > 30 ? 6 : 4;
    let suffix = '';
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const bytes = new Uint8Array(len);
      globalThis.crypto.getRandomValues(bytes);
      for (let i = 0; i < len; i += 1) {
        suffix += REFERRAL_CODE_ALPHABET[bytes[i] % REFERRAL_CODE_ALPHABET.length];
      }
    } else {
      for (let i = 0; i < len; i += 1) {
        suffix += REFERRAL_CODE_ALPHABET[Math.floor(Math.random() * REFERRAL_CODE_ALPHABET.length)];
      }
    }
    const candidate = `DK${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `DK${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export function formatReferralRewardValue(amount: number, unit: 'flat' | 'percent'): string {
  const clean = Math.max(0, Number(amount) || 0);
  const formatted = Number.isInteger(clean) ? String(clean) : clean.toFixed(2);
  return unit === 'percent' ? `${formatted}%` : `₹${formatted}`;
}

export function describeReferralOffer(settings: ReferralSettings): {
  headline: string;
  subline: string;
} {
  if (!settings.isEnabled) {
    return {
      headline: 'Referral Program Currently Paused',
      subline: 'Share your store link anytime — referral rewards will resume when enabled by Admin.',
    };
  }
  const referrerVal = formatReferralRewardValue(settings.referrerRewardAmount, settings.rewardUnit);
  const refereeVal = formatReferralRewardValue(settings.refereeRewardAmount, settings.rewardUnit);
  const modeLabel =
    settings.rewardType === 'cashback'
      ? 'cashback'
      : settings.rewardType === 'discount'
        ? 'subscription discount'
        : 'cashback or subscription discount';
  const triggerLabel =
    settings.minTrigger === 'signup'
      ? 'when they launch their store'
      : 'when they activate their first paid plan';
  return {
    headline: `Refer a Store & Earn ${referrerVal} ${modeLabel}`,
    subline: `Your friend also gets ${refereeVal} off ${triggerLabel}.`,
  };
}

export function buildReferralSignupUrl(origin: string, referralCode: string): string {
  const cleanOrigin = String(origin || getBaseUrl()).trim().replace(/\/+$/, '');
  const code = normalizeReferralCode(referralCode);
  const path = `/get-started${code ? `?ref=${encodeURIComponent(code)}` : ''}`;
  return cleanOrigin ? `${cleanOrigin}${path}` : path;
}

export function buildReferralWhatsAppShareUrl(params: {
  origin: string;
  referralCode: string;
  storeName?: string;
  settings: ReferralSettings;
  brandName?: string;
}): string {
  const brand = params.brandName?.trim() || 'Duklo';
  const code = normalizeReferralCode(params.referralCode);
  const signupUrl = buildReferralSignupUrl(params.origin, code);
  const refereeReward = formatReferralRewardValue(
    params.settings.refereeRewardAmount,
    params.settings.rewardUnit
  );
  const storeIntro = params.storeName?.trim()
    ? `I use ${brand} for ${params.storeName.trim()} to get direct QR & UPI orders with 0% commission.`
    : `I use ${brand} to get direct QR & UPI orders with 0% commission.`;
  const rewardLine =
    params.settings.isEnabled && params.settings.refereeRewardAmount > 0
      ? ` Use my referral code ${code} to get ${refereeReward} reward!`
      : ` Use my referral code ${code} when signing up.`;
  const message = `${storeIntro}${rewardLine}\nLaunch your store here: ${signupUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export interface ReferralStats {
  totalReferred: number;
  pendingCount: number;
  eligibleCount: number;
  rewardedCount: number;
  rejectedCount: number;
  totalEarned: number;
}

export function computeReferralStats(
  storeId: string,
  referrals: ReferralRecord[]
): ReferralStats {
  const mine = referrals.filter((r) => r.referrerStoreId === storeId);
  let pendingCount = 0;
  let eligibleCount = 0;
  let rewardedCount = 0;
  let rejectedCount = 0;
  let totalEarned = 0;

  for (const row of mine) {
    if (row.status === 'pending') pendingCount += 1;
    else if (row.status === 'eligible') eligibleCount += 1;
    else if (row.status === 'paid' || row.status === 'applied_discount') {
      rewardedCount += 1;
      totalEarned += Math.max(0, Number(row.referrerRewardAmount) || 0);
    } else if (row.status === 'rejected') rejectedCount += 1;
  }

  return {
    totalReferred: mine.length,
    pendingCount,
    eligibleCount,
    rewardedCount,
    rejectedCount,
    totalEarned,
  };
}

export function getReferralStatusMeta(status: ReferralStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'eligible':
      return {
        label: 'Eligible',
        className: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'paid':
      return {
        label: 'Cashback Paid',
        className: 'bg-[#ECFDF5] text-[#065F46] border-emerald-200',
      };
    case 'applied_discount':
      return {
        label: 'Discount Applied',
        className: 'bg-violet-50 text-violet-700 border-violet-200',
      };
    case 'rejected':
      return {
        label: 'Rejected',
        className: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'pending':
    default:
      return {
        label: 'Pending',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
  }
}

export function validateLocalReferralCode(params: {
  code: string;
  shops: Shop[];
  settings: ReferralSettings;
  currentShopSlug?: string;
  currentShopName?: string;
}): { valid: boolean; referrer?: Shop; reason?: string } {
  const clean = normalizeReferralCode(params.code);
  if (!clean) return { valid: false };
  if (!params.settings.isEnabled) {
    return { valid: false, reason: 'Referral program is currently paused.' };
  }
  if (clean.length < 4) {
    return { valid: false, reason: 'Enter a valid 6–8 character referral code.' };
  }
  const match = params.shops.find(
    (s) => !s.isBanned && normalizeReferralCode(s.referralCode || '') === clean
  );
  if (!match) {
    return { valid: false, reason: 'Referral code not found.' };
  }
  const slugLower = String(params.currentShopSlug || '').trim().toLowerCase();
  const nameLower = String(params.currentShopName || '').trim().toLowerCase();
  if (slugLower && match.slug.toLowerCase() === slugLower) {
    return { valid: false, reason: 'Self-referral is not allowed.' };
  }
  if (nameLower && match.name.trim().toLowerCase() === nameLower) {
    return { valid: false, reason: 'Self-referral is not allowed.' };
  }
  return { valid: true, referrer: match };
}
