import type { FoodType } from '../types';

export type WebImageProvider = 'pexels' | 'pixabay' | 'unsplash' | 'wikimedia' | 'none';

export interface WebImageCandidate {
  id: string;
  thumb_url: string;
  full_url: string;
  alt: string;
  photographer: string;
  source_url?: string;
}

export interface SearchFreeImagesResponse {
  ok: boolean;
  provider: WebImageProvider;
  query: string;
  results: WebImageCandidate[];
  message?: string;
  fallbackUsed?: boolean;
}

const MAX_WEB_IMAGE_RESULTS = 6;

const BAD_IMAGE_KEYWORDS = /logo|flag|icon|map|seal|coat of arms|emblem|diagram|chart|vector/i;

/**
 * Validates that a candidate image URL uses strictly HTTPS and is not an SVG asset.
 */
export function sanitizeWebImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (/\.svg(\?|$)/i.test(parsed.pathname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isLikelyBadStockImage(titleOrAlt: string, url: string): boolean {
  return BAD_IMAGE_KEYWORDS.test(`${titleOrAlt} ${url}`);
}

/**
 * Normalizes a product/dish search query with gentle food_type context when helpful.
 */
export function buildFoodImageSearchQuery(rawQuery: string, foodType?: FoodType): string {
  const cleaned = rawQuery.replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();

  if (
    foodType === 'veg' &&
    !/\b(veg|vegetarian|paneer|dal|sabzi|dosa|idli|roti|naan|paratha)\b/.test(lower)
  ) {
    return `${cleaned} veg`;
  }
  if (foodType === 'egg' && !/\b(egg|omelette|omelet|anda|bhurji)\b/.test(lower)) {
    return `${cleaned} egg`;
  }
  if (
    foodType === 'non_veg' &&
    !/\b(chicken|mutton|fish|prawn|beef|pork|meat|lamb|keema|tikka|tandoori|biryani)\b/.test(lower)
  ) {
    return `${cleaned} non veg`;
  }
  return cleaned;
}

/**
 * Sanitizes and deduplicates raw candidate payloads returned from the Edge Function
 * or fallback search so the UI always receives up to 6 safe HTTPS image options.
 */
export function normalizeWebImageResults(
  rawList: unknown,
  fallbackQuery: string,
  maxItems: number = MAX_WEB_IMAGE_RESULTS
): WebImageCandidate[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const out: WebImageCandidate[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;

    const fullUrl = sanitizeWebImageUrl(item.full_url ?? item.fullUrl ?? item.url);
    const thumbUrl = sanitizeWebImageUrl(item.thumb_url ?? item.thumbUrl ?? fullUrl);
    if (!fullUrl || !thumbUrl) continue;
    if (seen.has(fullUrl)) continue;

    const alt = String(item.alt || fallbackQuery || 'Product photo').trim().slice(0, 140);
    if (isLikelyBadStockImage(alt, fullUrl)) continue;

    seen.add(fullUrl);
    out.push({
      id: String(item.id || `img-${i}-${out.length}`),
      thumb_url: thumbUrl,
      full_url: fullUrl,
      alt,
      photographer: String(item.photographer || 'Free Web Photo').trim().slice(0, 80),
      source_url: sanitizeWebImageUrl(item.source_url ?? item.sourceUrl) || undefined,
    });

    if (out.length >= maxItems) break;
  }

  return out;
}

export function getWebImageProviderLabel(provider: WebImageProvider): string {
  switch (provider) {
    case 'pexels':
      return 'Pexels';
    case 'pixabay':
      return 'Pixabay';
    case 'unsplash':
      return 'Unsplash';
    case 'wikimedia':
      return 'Wikimedia Commons';
    default:
      return 'Web Search';
  }
}
