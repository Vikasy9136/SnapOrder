// Supabase Edge Function: fetch-product-image
// Free Web Image Finder — Pexels -> Pixabay -> Unsplash -> Wikimedia Commons fallback
//
// SECURITY:
//   - PEXELS_API_KEY, PIXABAY_API_KEY, UNSPLASH_ACCESS_KEY read exclusively from Deno.env secrets.
//   - Never exposes API keys to the frontend.
//   - Requires authenticated Supabase user JWT (store owner or admin).
//   - Restricts CORS to configured origins / preview *.run.app domains.
//   - Validates every returned image URL is strictly HTTPS and excludes SVG/logo/icon assets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const USER_AGENT = 'Duklo/1.0 (+https://duklo.in)';
const MAX_RESULTS = 6;
const REQUEST_TIMEOUT_MS = 9000;

export interface WebImageResult {
  id: string;
  thumb_url: string;
  full_url: string;
  alt: string;
  photographer: string;
  source_url?: string;
}

type ImageProvider = 'pexels' | 'pixabay' | 'unsplash' | 'wikimedia' | 'none';
type FoodTypeParam = 'veg' | 'non_veg' | 'egg' | 'none' | '';

function safeUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // ignore malformed URL
  }
  return fallback;
}

function sanitizeHttpsImageUrl(raw: unknown): string | null {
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

function isOriginAllowed(origin: string, allowedList: string[]): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedList.includes(normalized)) return true;

  for (const pattern of allowedList) {
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
      if (new RegExp(`^${escaped}$`, 'i').test(normalized)) {
        return true;
      }
    }
  }

  try {
    const parsed = new URL(normalized);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.run.app') &&
      (parsed.hostname.startsWith('ais-dev-') || parsed.hostname.startsWith('ais-pre-'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function buildSearchQuery(rawQuery: string, foodType: FoodTypeParam): string {
  const cleaned = rawQuery.replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();

  if (foodType === 'veg' && !/\b(veg|vegetarian|paneer|dal|sabzi|dosa|idli|roti|naan|paratha)\b/.test(lower)) {
    return `${cleaned} vegetarian food`;
  }
  if (foodType === 'egg' && !/\b(egg|omelette|omelet|anda|bhurji)\b/.test(lower)) {
    return `${cleaned} egg dish`;
  }
  if (foodType === 'non_veg' && !/\b(chicken|mutton|fish|prawn|beef|pork|meat|lamb|keema|tikka|tandoori|biryani)\b/.test(lower)) {
    return `${cleaned} non veg dish`;
  }
  return cleaned;
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string>): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('[FETCH_PRODUCT_IMAGE_HTTP_ERR]', err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchPexels(query: string, apiKey: string): Promise<WebImageResult[]> {
  const url = new URL('https://api.pexels.com/v1/search');
  url.searchParams.set('query', query);
  url.searchParams.set('per_page', String(MAX_RESULTS));
  url.searchParams.set('orientation', 'landscape');

  const data = (await fetchJsonWithTimeout(url.toString(), {
    Authorization: apiKey,
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
  })) as {
    photos?: Array<{
      id?: number | string;
      url?: string;
      alt?: string;
      photographer?: string;
      src?: { medium?: string; large?: string; landscape?: string; original?: string };
    }>;
  } | null;

  const photos = Array.isArray(data?.photos) ? data.photos : [];
  const results: WebImageResult[] = [];
  for (const p of photos) {
    const thumb = sanitizeHttpsImageUrl(p.src?.medium || p.src?.landscape || p.src?.large);
    const full = sanitizeHttpsImageUrl(p.src?.large || p.src?.landscape || p.src?.medium);
    if (!thumb || !full) continue;
    results.push({
      id: `pexels-${String(p.id ?? results.length)}`,
      thumb_url: thumb,
      full_url: full,
      alt: String(p.alt || query).trim().slice(0, 140),
      photographer: String(p.photographer || 'Pexels Contributor').trim().slice(0, 80),
      source_url: sanitizeHttpsImageUrl(p.url) || undefined,
    });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}

async function searchPixabay(query: string, apiKey: string): Promise<WebImageResult[]> {
  const url = new URL('https://pixabay.com/api/');
  url.searchParams.set('key', apiKey);
  url.searchParams.set('q', query);
  url.searchParams.set('image_type', 'photo');
  url.searchParams.set('orientation', 'horizontal');
  url.searchParams.set('safesearch', 'true');
  url.searchParams.set('per_page', String(MAX_RESULTS));

  const data = (await fetchJsonWithTimeout(url.toString(), {
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
  })) as {
    hits?: Array<{
      id?: number | string;
      previewURL?: string;
      webformatURL?: string;
      largeImageURL?: string;
      tags?: string;
      user?: string;
      pageURL?: string;
    }>;
  } | null;

  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const results: WebImageResult[] = [];
  for (const h of hits) {
    const thumb = sanitizeHttpsImageUrl(h.webformatURL || h.previewURL);
    const full = sanitizeHttpsImageUrl(h.largeImageURL || h.webformatURL);
    if (!thumb || !full) continue;
    results.push({
      id: `pixabay-${String(h.id ?? results.length)}`,
      thumb_url: thumb,
      full_url: full,
      alt: String(h.tags || query).trim().slice(0, 140),
      photographer: String(h.user || 'Pixabay Contributor').trim().slice(0, 80),
      source_url: sanitizeHttpsImageUrl(h.pageURL) || undefined,
    });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}

async function searchUnsplash(query: string, accessKey: string): Promise<WebImageResult[]> {
  const url = new URL('https://api.unsplash.com/search/photos');
  url.searchParams.set('query', query);
  url.searchParams.set('per_page', String(MAX_RESULTS));
  url.searchParams.set('orientation', 'landscape');
  url.searchParams.set('content_filter', 'high');

  const data = (await fetchJsonWithTimeout(url.toString(), {
    Authorization: `Client-ID ${accessKey}`,
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
  })) as {
    results?: Array<{
      id?: string;
      alt_description?: string | null;
      description?: string | null;
      urls?: { small?: string; regular?: string };
      user?: { name?: string };
      links?: { html?: string };
    }>;
  } | null;

  const items = Array.isArray(data?.results) ? data.results : [];
  const results: WebImageResult[] = [];
  for (const item of items) {
    const thumb = sanitizeHttpsImageUrl(item.urls?.small || item.urls?.regular);
    const full = sanitizeHttpsImageUrl(item.urls?.regular || item.urls?.small);
    if (!thumb || !full) continue;
    results.push({
      id: `unsplash-${String(item.id ?? results.length)}`,
      thumb_url: thumb,
      full_url: full,
      alt: String(item.alt_description || item.description || query).trim().slice(0, 140),
      photographer: String(item.user?.name || 'Unsplash Contributor').trim().slice(0, 80),
      source_url: sanitizeHttpsImageUrl(item.links?.html) || undefined,
    });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}

async function searchWikimediaCommons(query: string): Promise<WebImageResult[]> {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', query);
  url.searchParams.set('gsrlimit', '12');
  url.searchParams.set('prop', 'pageimages');
  url.searchParams.set('pithumbsize', '640');
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');

  const data = (await fetchJsonWithTimeout(url.toString(), {
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
  })) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          thumbnail?: { source?: string; width?: number; height?: number };
        }
      >;
    };
  } | null;

  const pages = Object.values(data?.query?.pages || {});
  const results: WebImageResult[] = [];
  for (const p of pages) {
    const src = sanitizeHttpsImageUrl(p.thumbnail?.source);
    const title = String(p.title || '').trim();
    if (!src || !title) continue;
    if (/logo|flag|icon|map|seal|coat of arms|emblem/i.test(`${title} ${src}`)) continue;
    if ((p.thumbnail?.width || 0) < 160) continue;

    results.push({
      id: `wiki-${String(p.pageid ?? results.length)}`,
      thumb_url: src,
      full_url: src,
      alt: title.slice(0, 140),
      photographer: 'Wikimedia Commons',
      source_url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
    });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}

Deno.serve(async (req: Request) => {
  const siteUrl = safeUrl((Deno.env.get('SITE_URL') || '').trim(), 'https://duklo.in');
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set([siteUrl, 'https://duklo.in', 'https://www.duklo.in', 'https://snaporder.ai.studio', ...extraOrigins].filter(Boolean))
  );
  const allowOriginHeader = isOriginAllowed(reqOrigin, allowedOrigins) ? reqOrigin : siteUrl;

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOriginHeader,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, provider: 'none', results: [], message: 'Method not allowed.' }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
    const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
    const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();

    if (!supabaseUrl || (!anonKey && !serviceRoleKey)) {
      return jsonResponse(
        { ok: false, provider: 'none', results: [], message: 'Supabase Auth environment is missing.' },
        500,
        corsHeaders
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse(
        { ok: false, provider: 'none', results: [], message: 'Please sign in to search free web photos.' },
        401,
        corsHeaders
      );
    }

    const callerClient = createClient(supabaseUrl, anonKey || serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !callerData?.user) {
      return jsonResponse(
        { ok: false, provider: 'none', results: [], message: 'Session expired. Please sign in again.' },
        401,
        corsHeaders
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      query?: unknown;
      food_type?: unknown;
    };

    const rawQuery = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
    if (rawQuery.length < 2) {
      return jsonResponse(
        { ok: false, provider: 'none', query: rawQuery, results: [], message: 'Enter at least 2 characters to search photos.' },
        400,
        corsHeaders
      );
    }

    const allowedFoodTypes = new Set(['veg', 'non_veg', 'egg', 'none']);
    const foodType: FoodTypeParam =
      typeof body.food_type === 'string' && allowedFoodTypes.has(body.food_type)
        ? (body.food_type as FoodTypeParam)
        : '';

    const searchQuery = buildSearchQuery(rawQuery, foodType);
    const pexelsKey = (Deno.env.get('PEXELS_API_KEY') || '').trim();
    const pixabayKey = (Deno.env.get('PIXABAY_API_KEY') || '').trim();
    const unsplashKey = (Deno.env.get('UNSPLASH_ACCESS_KEY') || '').trim();

    let results: WebImageResult[] = [];
    let provider: ImageProvider = 'none';

    if (pexelsKey) {
      results = await searchPexels(searchQuery, pexelsKey);
      if (results.length === 0 && searchQuery !== rawQuery) {
        results = await searchPexels(rawQuery, pexelsKey);
      }
      if (results.length > 0) provider = 'pexels';
    }

    if (results.length === 0 && pixabayKey) {
      results = await searchPixabay(searchQuery, pixabayKey);
      if (results.length === 0 && searchQuery !== rawQuery) {
        results = await searchPixabay(rawQuery, pixabayKey);
      }
      if (results.length > 0) provider = 'pixabay';
    }

    if (results.length === 0 && unsplashKey) {
      results = await searchUnsplash(searchQuery, unsplashKey);
      if (results.length === 0 && searchQuery !== rawQuery) {
        results = await searchUnsplash(rawQuery, unsplashKey);
      }
      if (results.length > 0) provider = 'unsplash';
    }

    // Zero-key free royalty-free fallback so owners still see real photos before adding secrets
    if (results.length === 0) {
      results = await searchWikimediaCommons(rawQuery);
      if (results.length > 0) provider = 'wikimedia';
    }

    const noProviderKeys = !pexelsKey && !pixabayKey && !unsplashKey;
    const message =
      results.length === 0
        ? noProviderKeys
          ? 'No photos found. Add PEXELS_API_KEY (or PIXABAY_API_KEY / UNSPLASH_ACCESS_KEY) in Supabase Edge Function Secrets for HD photo search.'
          : 'No free photos matched this keyword. Try simpler words like "Indian Curry" or "Milk Bottle".'
        : provider === 'wikimedia' && noProviderKeys
          ? 'Showing free Wikimedia photos. Add PEXELS_API_KEY in Supabase Secrets for richer HD food photography.'
          : undefined;

    return jsonResponse(
      {
        ok: true,
        provider,
        query: rawQuery,
        results: results.slice(0, MAX_RESULTS),
        message,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    console.error('[FETCH_PRODUCT_IMAGE_ERROR]', err instanceof Error ? err.message : String(err));
    return jsonResponse(
      {
        ok: false,
        provider: 'none',
        results: [],
        message: 'Could not search free web photos right now. Please try again or upload a photo.',
      },
      500,
      corsHeaders
    );
  }
});
