import type { AuthUser, BusinessType, Shop } from '../types';
import { isValidEmail, normalizeEmail } from './auth';
import {
  getSlugValidationError,
  getUpiValidationError,
  normalizeSlug,
} from './commerce';
import { buildWaMeUrl } from './whatsapp';

const TEMP_PASSWORD_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TEMP_PASSWORD_LOWER = 'abcdefghjkmnpqrstuvwxyz';
const TEMP_PASSWORD_DIGITS = '23456789';
const TEMP_PASSWORD_ALL = `${TEMP_PASSWORD_UPPER}${TEMP_PASSWORD_LOWER}${TEMP_PASSWORD_DIGITS}`;

function secureRandomIndex(max: number): number {
  if (max <= 0) return 0;
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0xffffffff / max) * max;
    let value = 0;
    do {
      cryptoObj.getRandomValues(buf);
      value = buf[0];
    } while (value >= limit);
    return value % max;
  }
  throw new Error('Secure random number generator is unavailable in this environment.');
}

/**
 * Generates a strong temporary password like `Snap@A7kP9m` using CSPRNG.
 * Always contains uppercase, lowercase, digit, and special character (`@`).
 */
export function generateTempPassword(): string {
  const chars: string[] = [
    TEMP_PASSWORD_UPPER[secureRandomIndex(TEMP_PASSWORD_UPPER.length)],
    TEMP_PASSWORD_LOWER[secureRandomIndex(TEMP_PASSWORD_LOWER.length)],
    TEMP_PASSWORD_DIGITS[secureRandomIndex(TEMP_PASSWORD_DIGITS.length)],
  ];
  while (chars.length < 6) {
    chars.push(TEMP_PASSWORD_ALL[secureRandomIndex(TEMP_PASSWORD_ALL.length)]);
  }
  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return `Snap@${chars.join('')}`;
}

/**
 * Normalizes an Indian mobile number by stripping +91, leading 0, spaces, and punctuation.
 */
export function normalizeIndianMobile(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidIndianMobile(raw: string): boolean {
  const digits = normalizeIndianMobile(raw);
  return /^[6-9]\d{9}$/.test(digits);
}

export function normalizePincode(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 6);
}

export function isValidIndianPincode(raw: string): boolean {
  return /^[1-9]\d{5}$/.test(String(raw || '').trim());
}

export function formatFullShopAddress(parts: {
  streetAddress: string;
  area: string;
  city: string;
  pincode: string;
}): string {
  return [
    parts.streetAddress.trim(),
    parts.area.trim(),
    parts.city.trim(),
    parts.pincode.trim(),
  ]
    .filter(Boolean)
    .join(', ');
}

export interface PasswordRuleChecks {
  minLength: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  differsFromTemp: boolean;
}

export function getPasswordRuleChecks(
  newPassword: string,
  previousPassword?: string
): PasswordRuleChecks {
  const trimmedPrev = (previousPassword || '').trim();
  return {
    minLength: newPassword.length >= 8,
    hasUppercase: /[A-Z]/.test(newPassword),
    hasNumber: /\d/.test(newPassword),
    hasSpecial: /[^A-Za-z0-9]/.test(newPassword),
    differsFromTemp: trimmedPrev ? newPassword !== trimmedPrev : newPassword.length > 0,
  };
}

export function validateStrongPassword(input: {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
  tempPassword?: string;
  requireCurrentPassword?: boolean;
}): { valid: boolean; error?: string; checks: PasswordRuleChecks } {
  const compareAgainst = input.currentPassword || input.tempPassword || '';
  const checks = getPasswordRuleChecks(input.newPassword, compareAgainst);

  if (input.requireCurrentPassword && !String(input.currentPassword || '').trim()) {
    return {
      valid: false,
      error: 'Enter your current or temporary password.',
      checks,
    };
  }
  if (!checks.minLength) {
    return {
      valid: false,
      error: 'New password must be at least 8 characters long.',
      checks,
    };
  }
  if (!checks.hasUppercase) {
    return {
      valid: false,
      error: 'Include at least 1 uppercase letter (A–Z).',
      checks,
    };
  }
  if (!checks.hasNumber) {
    return {
      valid: false,
      error: 'Include at least 1 number (0–9).',
      checks,
    };
  }
  if (!checks.hasSpecial) {
    return {
      valid: false,
      error: 'Include at least 1 special character (e.g. @, #, $, !).',
      checks,
    };
  }
  if (compareAgainst && input.newPassword === compareAgainst) {
    return {
      valid: false,
      error: 'Your new password must be different from your temporary password.',
      checks,
    };
  }
  if (input.newPassword !== input.confirmPassword) {
    return {
      valid: false,
      error: 'New password and confirmation do not match.',
      checks,
    };
  }

  return { valid: true, checks };
}

export interface AdminNewStoreFormInput {
  id?: string;
  name: string;
  slug: string;
  businessType: BusinessType;
  phoneWhatsApp: string;
  upiId: string;
  streetAddress: string;
  area: string;
  city: string;
  pincode: string;
  ownerName: string;
  ownerEmail: string;
  tempPassword: string;
  consentChecked: boolean;
}

export type AdminStoreFieldErrors = Partial<
  Record<
    | 'name'
    | 'slug'
    | 'phoneWhatsApp'
    | 'upiId'
    | 'streetAddress'
    | 'area'
    | 'city'
    | 'pincode'
    | 'ownerName'
    | 'ownerEmail'
    | 'tempPassword'
    | 'consentChecked',
    string
  >
>;

export function validateAdminNewStoreForm(
  input: AdminNewStoreFormInput,
  existingShops: Shop[],
  existingUsers: AuthUser[]
): { valid: boolean; fieldErrors: AdminStoreFieldErrors } {
  const fieldErrors: AdminStoreFieldErrors = {};

  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    fieldErrors.name = 'Enter a store name (at least 2 characters).';
  }

  const cleanSlug = normalizeSlug(input.slug || cleanName);
  const slugErr = getSlugValidationError(cleanSlug);
  if (slugErr) {
    fieldErrors.slug = slugErr;
  } else {
    const dupSlug = existingShops.find((s) => s.slug === cleanSlug && s.id !== input.id);
    if (dupSlug) {
      fieldErrors.slug = `/${cleanSlug} is already used by ${dupSlug.name}.`;
    }
  }

  const cleanOwnerName = input.ownerName.trim();
  if (cleanOwnerName.length < 2) {
    fieldErrors.ownerName = 'Owner full name is required (min 2 characters).';
  }

  const cleanEmail = normalizeEmail(input.ownerEmail);
  if (!cleanEmail) {
    fieldErrors.ownerEmail = 'Owner email address is required.';
  } else if (!isValidEmail(cleanEmail)) {
    fieldErrors.ownerEmail = 'Enter a valid email address (e.g. owner@shop.in).';
  } else {
    const dupUser = existingUsers.find((u) => normalizeEmail(u.email) === cleanEmail);
    const dupShopEmail = existingShops.find(
      (s) => s.id !== input.id && normalizeEmail(s.ownerEmail || '') === cleanEmail
    );
    if (dupUser || dupShopEmail) {
      fieldErrors.ownerEmail = 'This email is already registered to another account or store.';
    }
  }

  const cleanPhone = normalizeIndianMobile(input.phoneWhatsApp);
  if (!input.phoneWhatsApp.trim()) {
    fieldErrors.phoneWhatsApp = 'Mobile / WhatsApp number is required.';
  } else if (!isValidIndianMobile(cleanPhone)) {
    fieldErrors.phoneWhatsApp = 'Enter a valid 10-digit Indian mobile number (starts with 6–9).';
  }

  const upiErr = getUpiValidationError(input.upiId, false);
  if (upiErr) {
    fieldErrors.upiId = upiErr;
  }

  if (input.streetAddress.trim().length < 4) {
    fieldErrors.streetAddress = 'Enter shop no. / street address.';
  }
  if (input.area.trim().length < 2) {
    fieldErrors.area = 'Enter locality or area.';
  }
  if (input.city.trim().length < 2) {
    fieldErrors.city = 'Enter city name.';
  }
  if (!input.pincode.trim()) {
    fieldErrors.pincode = '6-digit pincode is required.';
  } else if (!isValidIndianPincode(input.pincode)) {
    fieldErrors.pincode = 'Enter a valid 6-digit Indian pincode.';
  }

  const tempPassChecks = getPasswordRuleChecks(input.tempPassword);
  if (
    !input.tempPassword ||
    !tempPassChecks.minLength ||
    !tempPassChecks.hasUppercase ||
    !tempPassChecks.hasNumber ||
    !tempPassChecks.hasSpecial
  ) {
    fieldErrors.tempPassword =
      'Temporary password must be 8+ chars with uppercase, number, and special character.';
  }

  if (!input.consentChecked) {
    fieldErrors.consentChecked = 'Confirm owner consent before creating the store.';
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}

export interface WelcomeKitDetails {
  shopName: string;
  shopSlug: string;
  categoryLabel: string;
  ownerName: string;
  ownerEmail: string;
  mobileNumber: string;
  registeredAddress: string;
  tempPassword: string;
  storefrontUrl: string;
  ownerLoginUrl: string;
}

export function buildWelcomeCredentialsText(details: WelcomeKitDetails): string {
  return [
    `SnapOrder Store Onboarding — ${details.shopName}`,
    `Category: ${details.categoryLabel}`,
    `Registered Address: ${details.registeredAddress}`,
    `Mobile / WhatsApp: +91 ${normalizeIndianMobile(details.mobileNumber)}`,
    '',
    `Live Store URL: ${details.storefrontUrl}`,
    `Owner Login URL: ${details.ownerLoginUrl}`,
    `Email / Username: ${details.ownerEmail}`,
    `Temporary Password: ${details.tempPassword}`,
    '',
    'Security Note: For your security, you will be asked to set a new password immediately after your first login.',
  ].join('\n');
}

export function buildWelcomeWhatsAppMessage(details: WelcomeKitDetails): string {
  return [
    `🎉 *Welcome to SnapOrder, ${details.ownerName}!*`,
    '',
    `Your store *${details.shopName}* (${details.categoryLabel}) is now LIVE for zero-commission direct orders.`,
    '',
    `📍 *Address:* ${details.registeredAddress}`,
    `🔗 *Live Store Link:* ${details.storefrontUrl}`,
    '',
    `🔐 *Owner Login Credentials:*`,
    `• Login URL: ${details.ownerLoginUrl}`,
    `• Email: ${details.ownerEmail}`,
    `• Temp Password: ${details.tempPassword}`,
    '',
    `_For your security, you will be asked to set a new password immediately after your first login._`,
    '',
    `🚀 *Quick 3-Step Setup:*`,
    `1. Log in & update your password`,
    `2. Add your logo, products/menu & direct UPI ID`,
    `3. Download your QR standee from QR Studio`,
    '',
    `Need help? Email snaporder.support@gmail.com`,
  ].join('\n');
}

export function buildWelcomeWhatsAppUrl(details: WelcomeKitDetails): string {
  return buildWaMeUrl(details.mobileNumber, buildWelcomeWhatsAppMessage(details));
}

export function buildGmailComposeUrl(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const qs = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: params.to.trim(),
    su: params.subject,
    body: params.body,
  });
  return `https://mail.google.com/mail/?${qs.toString()}`;
}
