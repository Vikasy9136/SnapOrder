/**
 * Normalizes a Supabase Edge Function env var or name into a bare function slug
 * suitable for `supabase.functions.invoke(slug)`.
 *
 * Prevents double-URL requests when users paste a full endpoint URL such as
 * `https://<ref>.supabase.co/functions/v1/smooth-endpoint` instead of just `smooth-endpoint`.
 */
export function normalizeEdgeFunctionSlug(
  raw: string | undefined | null,
  fallback: string
): string {
  const safeFallback = fallback.trim().replace(/^\/+|\/+$/g, '');
  if (typeof raw !== 'string') return safeFallback;

  let trimmed = raw.trim();
  if (!trimmed) return safeFallback;

  // Strip query string and hash fragments if a full URL was pasted.
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      trimmed = parsed.pathname;
    } catch {
      trimmed = trimmed.split(/[?#]/)[0] || '';
    }
  } else {
    trimmed = trimmed.split(/[?#]/)[0] || '';
  }

  trimmed = trimmed.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return safeFallback;

  // Extract segment after `/functions/v1/` when present.
  const fnMarker = /(?:^|\/)functions\/v1\/([^/]+)/i.exec(trimmed);
  if (fnMarker?.[1]) {
    return fnMarker[1].trim() || safeFallback;
  }

  // Fallback to the final non-empty path segment.
  const segments = trimmed.split('/').filter(Boolean);
  const last = segments[segments.length - 1]?.trim();
  return last || safeFallback;
}
