import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Shop } from '../types';
import { getSlugValidationError, isReservedSlug, normalizeSlug } from './commerce';
import { buildDisplayStoreUrl } from './url';

export type SlugAvailabilityStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'taken'
  | 'reserved'
  | 'invalid';

export interface SlugCheckResult {
  status: SlugAvailabilityStatus;
  slug: string;
  message: string;
}

/**
 * Pure helper to sanitize raw user typing into a URL-safe Duklo slug:
 * lowercase letters, digits, and single hyphens only (no spaces or special chars).
 * Keeps a trailing hyphen while typing so users can naturally enter multi-word slugs.
 */
export function sanitizeSlugTyping(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 50);
}

/**
 * Pure helper to check slug format, reserved names, and local shop list conflicts.
 */
export function evaluateLocalSlugAvailability(
  rawSlug: string,
  shops: Pick<Shop, 'id' | 'slug'>[] = [],
  currentStoreId?: string | null
): SlugCheckResult {
  const clean = normalizeSlug(rawSlug || '');
  if (!clean) {
    return {
      status: 'invalid',
      slug: '',
      message: 'Store slug is required.',
    };
  }
  if (isReservedSlug(clean)) {
    return {
      status: 'reserved',
      slug: clean,
      message: `✗ "${clean}" is reserved — try another slug`,
    };
  }
  const formatErr = getSlugValidationError(clean);
  if (formatErr) {
    return {
      status: 'invalid',
      slug: clean,
      message: formatErr,
    };
  }
  const conflict = shops.some(
    (s) =>
      s.slug.trim().toLowerCase() === clean &&
      (!currentStoreId || s.id !== currentStoreId)
  );
  if (conflict) {
    return {
      status: 'taken',
      slug: clean,
      message: '✗ Already in use — try another slug',
    };
  }
  return {
    status: 'available',
    slug: clean,
    message: `✓ Available (${buildDisplayStoreUrl(clean)})`,
  };
}

/**
 * Checks live availability against Supabase `shops` table (excluding `currentStoreId` when editing).
 * Falls back cleanly to local `shops` list when Supabase is offline or unconfigured.
 */
export async function checkStoreSlugAvailability(params: {
  slug: string;
  currentStoreId?: string | null;
  localShops?: Pick<Shop, 'id' | 'slug'>[];
}): Promise<SlugCheckResult> {
  const local = evaluateLocalSlugAvailability(
    params.slug,
    params.localShops || [],
    params.currentStoreId
  );
  if (local.status !== 'available') {
    return local;
  }

  if (!isSupabaseConfigured || !supabase) {
    return local;
  }

  try {
    let query = supabase
      .from('shops')
      .select('id')
      .eq('slug', local.slug)
      .limit(1);

    if (params.currentStoreId && /^[0-9a-f-]{36}$/i.test(params.currentStoreId)) {
      query = query.neq('id', params.currentStoreId);
    }

    const { data, error } = await query;
    if (error) {
      // Graceful fallback to local evaluation if query fails transiently
      return local;
    }
    if (Array.isArray(data) && data.length > 0) {
      return {
        status: 'taken',
        slug: local.slug,
        message: '✗ Already in use — try another slug',
      };
    }
    return {
      status: 'available',
      slug: local.slug,
      message: `✓ Available (${buildDisplayStoreUrl(local.slug)})`,
    };
  } catch {
    return local;
  }
}

export function getShopInitials(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'DK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

/**
 * Generates clean, valid, non-reserved candidate store slugs from a store name and optional city.
 * E.g. "Sharma Cafe", "Mumbai" -> ["sharma-cafe", "sharma-cafe-mumbai", "the-sharma-cafe", "sharma-cafe-1", ...]
 */
export function generateSlugCandidates(
  storeName: string,
  city?: string,
  excludeSlug?: string
): string[] {
  const base = normalizeSlug(storeName || '');
  if (!base || base.length < 2) return [];
  const cleanCity = normalizeSlug(city || '');
  const cleanExclude = normalizeSlug(excludeSlug || '');

  const rawPool: string[] = [
    base,
    ...(cleanCity && !base.includes(cleanCity) ? [`${base}-${cleanCity}`] : []),
    ...(base.startsWith('the-') ? [] : [`the-${base}`]),
    `${base}-1`,
    `${base}-2`,
    `${base}-online`,
    `my-${base}`,
    `${base}-store`,
    `${base}-hub`,
    `${base}-3`,
  ];

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawPool) {
    const clean = normalizeSlug(item).slice(0, 48).replace(/-+$/, '');
    if (!clean || clean === cleanExclude || seen.has(clean)) continue;
    if (isReservedSlug(clean) || getSlugValidationError(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Checks candidate slugs against both local store list and Supabase `public.shops`
 * (`SELECT slug FROM shops WHERE slug IN (...)`) so ONLY genuinely available slugs are returned.
 */
export async function fetchAvailableSlugSuggestions(params: {
  storeName: string;
  city?: string;
  currentSlug?: string;
  currentStoreId?: string | null;
  localShops?: Pick<Shop, 'id' | 'slug'>[];
  limit?: number;
}): Promise<string[]> {
  const {
    storeName,
    city,
    currentSlug,
    currentStoreId,
    localShops = [],
    limit = 4,
  } = params;

  const candidates = generateSlugCandidates(storeName, city, currentSlug);
  if (candidates.length === 0) return [];

  const takenLocal = new Set(
    localShops
      .filter((s) => !currentStoreId || s.id !== currentStoreId)
      .map((s) => normalizeSlug(s.slug || ''))
      .filter(Boolean)
  );

  let available = candidates.filter((c) => !takenLocal.has(c));
  if (available.length === 0) return [];

  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase
        .from('shops')
        .select('id, slug')
        .in('slug', available);
      if (currentStoreId && /^[0-9a-f-]{36}$/i.test(currentStoreId)) {
        query = query.neq('id', currentStoreId);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        const takenRemote = new Set(
          data
            .map((row) => normalizeSlug(String((row as { slug?: string }).slug || '')))
            .filter(Boolean)
        );
        available = available.filter((c) => !takenRemote.has(c));
      }
    } catch {
      // keep local-filtered list if transient network issue occurs
    }
  }

  return available.slice(0, limit);
}
