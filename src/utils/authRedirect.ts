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
