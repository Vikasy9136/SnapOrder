export interface AuthCallbackState {
  isRecovery: boolean;
  errorMessage?: string;
}

function isLocalhostHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '0.0.0.0';
}

function isValidHttpOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('your_') ||
    lower.startsWith('my_') ||
    lower === 'undefined' ||
    lower === 'null'
  ) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function sanitizeInternalAuthPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/auth?mode=reset';
  }
  return trimmed;
}

/**
 * Resolves the absolute URL passed to Supabase `resetPasswordForEmail`.
 * Prefers `VITE_SITE_URL` when configured with a valid non-placeholder origin
 * (and avoids overriding a live public domain with a localhost env value).
 */
export function resolvePasswordResetRedirectUrl(options: {
  redirectPath?: string;
  configuredSiteUrl?: string;
  windowOrigin?: string;
}): string | undefined {
  const safePath = sanitizeInternalAuthPath(options.redirectPath || '/auth?mode=reset');
  const configuredOrigin = options.configuredSiteUrl
    ? isValidHttpOrigin(options.configuredSiteUrl)
    : null;
  const runtimeOrigin = options.windowOrigin ? isValidHttpOrigin(options.windowOrigin) : null;

  if (configuredOrigin) {
    const configuredIsLocal = isLocalhostHost(new URL(configuredOrigin).hostname);
    const runtimeIsLive =
      runtimeOrigin !== null && !isLocalhostHost(new URL(runtimeOrigin).hostname);
    if (!configuredIsLocal || !runtimeIsLive) {
      return `${configuredOrigin}${safePath}`;
    }
  }

  if (runtimeOrigin) {
    return `${runtimeOrigin}${safePath}`;
  }

  return undefined;
}

/**
 * Detects Supabase password recovery callback params or expired link errors
 * in URL hash/query strings (e.g., `#access_token=...&type=recovery` or `#error_code=otp_expired`).
 */
export function parseAuthCallbackState(search: string, hash: string): AuthCallbackState {
  const cleanSearch = search.startsWith('?') ? search.slice(1) : search;
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  // Ignore hash-route prefixes like `#/shop`
  const hashParamsString = rawHash.startsWith('/') ? '' : rawHash;

  const queryParams = new URLSearchParams(cleanSearch);
  const hashParams = new URLSearchParams(hashParamsString);

  const type = hashParams.get('type') || queryParams.get('type');
  const isRecovery = type === 'recovery';

  const errorCode = hashParams.get('error_code') || queryParams.get('error_code') || '';
  const error = hashParams.get('error') || queryParams.get('error') || '';
  const errorDesc =
    hashParams.get('error_description') || queryParams.get('error_description') || '';

  if (error || errorCode) {
    const normalized = `${errorCode} ${errorDesc}`.toLowerCase();
    if (normalized.includes('expired') || errorCode === 'otp_expired') {
      return {
        isRecovery: false,
        errorMessage:
          'This password reset link has expired or was already used. Please request a new reset email.',
      };
    }
    const readable = errorDesc.replace(/\+/g, ' ').trim();
    return {
      isRecovery: false,
      errorMessage:
        readable ||
        'This password reset link is invalid. Please request a new reset email.',
    };
  }

  return { isRecovery };
}

export const RESET_COOLDOWN_SECONDS = 60;

export function isRateLimitAuthError(error?: {
  message?: string;
  status?: number;
  code?: string;
} | null): boolean {
  if (!error) return false;
  if (error.status === 429) return true;
  if (error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') {
    return true;
  }
  const msg = (error.message || '').toLowerCase();
  return (
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('email rate limit') ||
    msg.includes('for security purposes, you can only request this after')
  );
}

export function extractRetryAfterSeconds(message?: string): number | undefined {
  if (!message) return undefined;
  const match = message.match(/after\s+(\d+)\s*seconds?/i);
  if (!match) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.min(parsed, 3600);
}

export function formatSupabasePasswordResetError(error?: {
  message?: string;
  status?: number;
  code?: string;
} | null): string {
  if (!error) return 'Could not send password reset email. Please try again.';
  if (isRateLimitAuthError(error)) {
    const waitSec = extractRetryAfterSeconds(error.message);
    if (waitSec) {
      return `Email limit reached for security. Please wait ${waitSec} seconds and check your inbox or spam folder before trying again.`;
    }
    return 'Email limit reached. Please check your inbox and spam folder for an earlier link, or wait up to an hour before requesting another reset email. (Admin tip: connect a Custom SMTP provider in your email auth settings for higher limits.)';
  }
  return error.message || 'Could not send password reset email. Please try again.';
}

export function getRemainingCooldownSeconds(
  cooldownUntilMs: number | null,
  nowMs = Date.now()
): number {
  if (!cooldownUntilMs || !Number.isFinite(cooldownUntilMs)) return 0;
  const diff = Math.ceil((cooldownUntilMs - nowMs) / 1000);
  return Math.max(0, diff);
}

