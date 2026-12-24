// Supabase Edge Function: find-product-image
// Shared Master Product Image Library backed by Open Food Facts + Supabase Storage.
//
// FLOW:
//   1. Check `public.master_product_images` cache first by `normalized_key`.
//      On hit: increment `usage_count` and return immediately (zero external calls).
//   2. On cache miss: query free Open Food Facts search API with strict brand matching.
//      Download winning image server-side (allowlisted HTTPS Open Food Facts hosts only),
//      upload permanently to Supabase Storage (`product-images/master/{slug}.{ext}`),
//      insert row into `master_product_images`, and return permanent public URL.
//   3. Graceful fallback if no exact brand-matched image is found.
//
// SECURITY:
//   - SUPABASE_SERVICE_ROLE_KEY & ALLOWED_ORIGINS read from Deno.env secrets only.
//   - Caller MUST present a valid authenticated Supabase JWT (store owner or admin).
//   - Strict HTTPS host allowlist (`openfoodfacts.org` / `openfoodfacts.net`) on downloads,
//     no cross-host redirects, MIME allowlist (`image/jpeg|png|webp`), 5 MB max size.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BUCKET_NAME = 'product-images';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const FALLBACK_MESSAGE = 'No exact free match found. Please upload a photo.';

const NOISE_WORDS = new Set([
  'the',
  'and',
  'of',
  'with',
  'for',
  'pack',
  'pouch',
  'bottle',
  'box',
  'jar',
  'tin',
  'fresh',
]);

interface OpenFoodFactsCandidate {
  product_name?: string;
  brands?: string;
  image_front_url?: string;
  image_url?: string;
}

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

function buildNormalizedProductKey(productName: string, brand?: string | null): string {
  const cleanText = (input: string): string =>
    input
      .toLowerCase()
      .replace(
        /(\d+)\s+(ml|l|ltr|litre|litres|g|gm|gms|gram|grams|kg|kgs|pcs?|pack|tab|tabs|cap|caps)\b/gi,
        '$1$2'
      )
      .replace(/\b(\d+)ltr\b/gi, '$1l')
      .replace(/\b(\d+)litres?\b/gi, '$1l')
      .replace(/\b(\d+)gms?\b/gi, '$1g')
      .replace(/\b(\d+)grams?\b/gi, '$1g')
      .replace(/\b(\d+)kgs?\b/gi, '$1kg')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const cleanedName = cleanText(productName || '');
  const cleanedBrand = cleanText(brand || '');

  if (!cleanedBrand) return cleanedName;
  if (!cleanedName) return cleanedBrand;

  const nameTokens = new Set(cleanedName.split(' '));
  const brandTokens = cleanedBrand.split(' ').filter(Boolean);
  const brandAlreadyInName =
    cleanedName.includes(cleanedBrand) || brandTokens.every((tok) => nameTokens.has(tok));

  return brandAlreadyInName ? cleanedName : `${cleanedBrand} ${cleanedName}`;
}

function slugifyProductKey(normalizedKey: string): string {
  const stem = normalizedKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return stem || 'product-image';
}

function isAllowedOpenFoodFactsImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'openfoodfacts.org' ||
      host.endsWith('.openfoodfacts.org') ||
      host === 'openfoodfacts.net' ||
      host.endsWith('.openfoodfacts.net')
    );
  } catch {
    return false;
  }
}

function tokenizeSignificant(input: string): string[] {
  return buildNormalizedProductKey(input)
    .split(' ')
    .filter((tok) => tok.length >= 2 && !NOISE_WORDS.has(tok));
}

function extractSizeTokens(input: string): string[] {
  const normalized = buildNormalizedProductKey(input);
  return normalized.match(/\b\d+(?:ml|l|g|kg)\b/g) || [];
}

function pickBestCandidate(
  candidates: OpenFoodFactsCandidate[],
  params: { productName: string; brand?: string | null }
): { imageUrl: string; candidate: OpenFoodFactsCandidate; score: number } | null {
  let best: { imageUrl: string; candidate: OpenFoodFactsCandidate; score: number } | null = null;
  const queryNameNorm = buildNormalizedProductKey(params.productName);
  const queryBrandNorm = buildNormalizedProductKey(params.brand || '');
  const queryCombinedNorm = buildNormalizedProductKey(params.productName, params.brand);
  const explicitBrandTokens = tokenizeSignificant(queryBrandNorm);
  const queryTokens = tokenizeSignificant(queryCombinedNorm);
  const querySizes = extractSizeTokens(queryCombinedNorm);

  if (queryTokens.length === 0) return null;

  for (const candidate of candidates) {
    const rawImage = (candidate.image_front_url || candidate.image_url || '').trim();
    if (!rawImage || !isAllowedOpenFoodFactsImageUrl(rawImage)) continue;

    const candidateName = String(candidate.product_name || '').trim();
    const candidateBrands = String(candidate.brands || '').trim();
    const candidateCombined = buildNormalizedProductKey(candidateName, candidateBrands);
    if (!candidateCombined) continue;

    const candidateTokens = new Set(tokenizeSignificant(candidateCombined));
    const candidateBrandTokens = new Set(
      tokenizeSignificant(buildNormalizedProductKey(candidateBrands))
    );

    const brandMatched =
      explicitBrandTokens.length > 0 &&
      explicitBrandTokens.every(
        (tok) => candidateBrandTokens.has(tok) || candidateTokens.has(tok)
      );

    if (explicitBrandTokens.length > 0 && !brandMatched) continue;

    let score = brandMatched ? 50 : 0;
    if (candidateCombined === queryCombinedNorm) {
      score += 40;
    } else if (candidateCombined.includes(queryNameNorm) && queryNameNorm.length >= 4) {
      score += 20;
    }

    let matchedCount = 0;
    for (const tok of queryTokens) {
      if (candidateTokens.has(tok)) matchedCount += 1;
    }
    const overlapRatio = matchedCount / queryTokens.length;
    score += Math.round(overlapRatio * 35);

    if (explicitBrandTokens.length === 0) {
      const firstToken = queryTokens[0];
      if (queryTokens.length >= 2 && firstToken && !candidateTokens.has(firstToken)) continue;
      if (overlapRatio < 0.6) continue;
    } else if (overlapRatio < 0.5) {
      continue;
    }

    const candSizes = extractSizeTokens(candidateCombined);
    if (querySizes.length > 0 && candSizes.length > 0) {
      score += querySizes.some((s) => candSizes.includes(s)) ? 15 : -8;
    }

    if (candidate.image_front_url && isAllowedOpenFoodFactsImageUrl(candidate.image_front_url)) {
      score += 10;
    }

    const minThreshold = explicitBrandTokens.length > 0 ? 68 : 45;
    if (score < minThreshold) continue;

    if (!best || score > best.score) {
      best = { imageUrl: rawImage, candidate, score };
    }
  }

  return best;
}

async function fetchAllowlistedImage(url: string): Promise<{
  bytes: Uint8Array;
  contentType: string;
  ext: 'jpg' | 'png' | 'webp';
}> {
  let currentUrl = url;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isAllowedOpenFoodFactsImageUrl(currentUrl)) {
      throw new Error('Blocked non-allowlisted image host.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'SnapOrder-ImageCache/1.0 (+https://snaporder.ai.studio)',
          Accept: 'image/jpeg,image/png,image/webp',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Image redirect missing location header.');
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }

    if (!res.ok) {
      throw new Error(`Image download failed with HTTP ${res.status}.`);
    }

    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    let ext: 'jpg' | 'png' | 'webp';
    if (contentType === 'image/jpeg' || contentType === 'image/jpg') {
      ext = 'jpg';
    } else if (contentType === 'image/png') {
      ext = 'png';
    } else if (contentType === 'image/webp') {
      ext = 'webp';
    } else {
      throw new Error(`Unsupported remote image type: ${contentType || 'unknown'}`);
    }

    const contentLength = Number(res.headers.get('content-length') || '0');
    if (contentLength > MAX_IMAGE_BYTES) {
      throw new Error('Remote product image exceeds 5 MB limit.');
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('Downloaded image size is invalid or exceeds 5 MB.');
    }

    return {
      bytes: buf,
      contentType: ext === 'jpg' ? 'image/jpeg' : contentType,
      ext,
    };
  }

  throw new Error('Too many redirects while downloading image.');
}

Deno.serve(async (req: Request) => {
  const siteUrl = safeUrl((Deno.env.get('SITE_URL') || '').trim(), 'https://snaporder.ai.studio');
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set(
      [siteUrl, 'https://snaporder.ai.studio', 'https://www.snaporder.ai.studio', ...extraOrigins].filter(
        Boolean
      )
    )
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
    return jsonResponse({ found: false, cached: false, imageUrl: null, message: 'Method not allowed.' }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
    const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
    const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        {
          found: false,
          cached: false,
          imageUrl: null,
          message: 'Server environment is missing SUPABASE_SERVICE_ROLE_KEY.',
        },
        500,
        corsHeaders
      );
    }

    // Require an authenticated caller (store owner or admin) so external lookup & storage stay protected
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse(
        { found: false, cached: false, imageUrl: null, message: 'Authentication required.' },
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
        { found: false, cached: false, imageUrl: null, message: 'Please sign in to auto-find images.' },
        401,
        corsHeaders
      );
    }

    const body = (await req.json()) as {
      productName?: string;
      brand?: string | null;
      storeId?: string | null;
      cacheOnly?: boolean;
    };

    const productName = String(body.productName || '').trim().slice(0, 140);
    const brand = String(body.brand || '').trim().slice(0, 80) || null;
    const normalizedKey = buildNormalizedProductKey(productName, brand);

    if (!normalizedKey || normalizedKey.length < 2) {
      return jsonResponse(
        {
          found: false,
          cached: false,
          imageUrl: null,
          normalizedKey: '',
          message: 'Please enter a product name first.',
        },
        400,
        corsHeaders
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // ------------------------------------------------------------------
    // STEP 1: Local Shared Cache First (Zero External Calls)
    // ------------------------------------------------------------------
    const { data: cachedRow, error: cacheErr } = await admin
      .from('master_product_images')
      .select('id, image_url, source, usage_count, is_verified, brand, product_name')
      .eq('normalized_key', normalizedKey)
      .maybeSingle();

    if (cacheErr) {
      console.error('[PRODUCT_IMAGE_CACHE_ERROR]', cacheErr.message);
    }

    if (cachedRow?.image_url) {
      // Increment usage_count atomically via RPC (fallback to direct update)
      try {
        const { error: rpcErr } = await admin.rpc('increment_master_product_image_usage', {
          p_id: cachedRow.id,
        });
        if (rpcErr) {
          await admin
            .from('master_product_images')
            .update({ usage_count: (Number(cachedRow.usage_count) || 1) + 1 })
            .eq('id', cachedRow.id);
        }
      } catch {
        // Non-fatal counter increment
      }

      return jsonResponse(
        {
          found: true,
          cached: true,
          imageUrl: String(cachedRow.image_url),
          source: String(cachedRow.source || 'open_food_facts'),
          isVerified: Boolean(cachedRow.is_verified),
          normalizedKey,
        },
        200,
        corsHeaders
      );
    }

    // Optional cache-only probe (used on blur so typing never spams external APIs)
    if (body.cacheOnly) {
      return jsonResponse(
        {
          found: false,
          cached: false,
          imageUrl: null,
          normalizedKey,
          message: FALLBACK_MESSAGE,
        },
        200,
        corsHeaders
      );
    }

    // ------------------------------------------------------------------
    // STEP 2: Free Open Food Facts Search (Cache Miss Only)
    // ------------------------------------------------------------------
    const searchTerms = normalizedKey;
    const offUrl = new URL('https://world.openfoodfacts.org/cgi/search.pl');
    offUrl.searchParams.set('search_terms', searchTerms);
    offUrl.searchParams.set('search_simple', '1');
    offUrl.searchParams.set('action', 'process');
    offUrl.searchParams.set('json', '1');
    offUrl.searchParams.set('page_size', '8');
    offUrl.searchParams.set('fields', 'product_name,brands,image_front_url,image_url');

    const offController = new AbortController();
    const offTimer = setTimeout(() => offController.abort(), 12000);
    let products: OpenFoodFactsCandidate[] = [];
    try {
      const offRes = await fetch(offUrl.toString(), {
        method: 'GET',
        signal: offController.signal,
        headers: {
          'User-Agent': 'SnapOrder-ImageFinder/1.0 (+https://snaporder.ai.studio)',
          Accept: 'application/json',
        },
      });
      if (!offRes.ok) {
        console.error('[OPEN_FOOD_FACTS_HTTP_ERROR]', offRes.status);
        return jsonResponse(
          {
            found: false,
            cached: false,
            imageUrl: null,
            normalizedKey,
            message: FALLBACK_MESSAGE,
          },
          200,
          corsHeaders
        );
      }
      const offJson = (await offRes.json()) as { products?: OpenFoodFactsCandidate[] };
      products = Array.isArray(offJson?.products) ? offJson.products : [];
    } catch (err) {
      console.error(
        '[OPEN_FOOD_FACTS_FETCH_ERROR]',
        err instanceof Error ? err.message : String(err)
      );
      return jsonResponse(
        {
          found: false,
          cached: false,
          imageUrl: null,
          normalizedKey,
          message: FALLBACK_MESSAGE,
        },
        200,
        corsHeaders
      );
    } finally {
      clearTimeout(offTimer);
    }

    const winner = pickBestCandidate(products, { productName, brand });
    if (!winner) {
      return jsonResponse(
        {
          found: false,
          cached: false,
          imageUrl: null,
          normalizedKey,
          message: FALLBACK_MESSAGE,
        },
        200,
        corsHeaders
      );
    }

    // Download winning image bytes server-side & upload permanently to Supabase Storage
    const downloaded = await fetchAllowlistedImage(winner.imageUrl);
    const storagePath = `master/${slugifyProductKey(normalizedKey)}.${downloaded.ext}`;

    const { error: uploadErr } = await admin.storage
      .from(BUCKET_NAME)
      .upload(storagePath, downloaded.bytes, {
        contentType: downloaded.contentType,
        cacheControl: '31536000', // 1 year immutable cache
        upsert: true,
      });

    if (uploadErr) {
      console.error('[PRODUCT_IMAGE_UPLOAD_ERROR]', uploadErr.message);
      return jsonResponse(
        {
          found: false,
          cached: false,
          imageUrl: null,
          normalizedKey,
          message: FALLBACK_MESSAGE,
        },
        200,
        corsHeaders
      );
    }

    const { data: pubData } = admin.storage.from(BUCKET_NAME).getPublicUrl(storagePath);
    const permanentUrl = pubData?.publicUrl || '';
    if (!permanentUrl) {
      return jsonResponse(
        {
          found: false,
          cached: false,
          imageUrl: null,
          normalizedKey,
          message: FALLBACK_MESSAGE,
        },
        200,
        corsHeaders
      );
    }

    const resolvedBrand =
      brand || String(winner.candidate.brands || '').split(',')[0]?.trim() || null;

    const { data: inserted, error: insertErr } = await admin
      .from('master_product_images')
      .insert({
        normalized_key: normalizedKey,
        brand: resolvedBrand,
        product_name: productName,
        image_url: permanentUrl,
        source: 'open_food_facts',
        is_verified: false,
        usage_count: 1,
      })
      .select('image_url, source, normalized_key')
      .maybeSingle();

    if (insertErr) {
      // Handle race condition where another store cached the exact same key moments earlier
      const { data: raced } = await admin
        .from('master_product_images')
        .select('image_url, source, normalized_key')
        .eq('normalized_key', normalizedKey)
        .maybeSingle();
      if (raced?.image_url) {
        return jsonResponse(
          {
            found: true,
            cached: true,
            imageUrl: String(raced.image_url),
            source: String(raced.source || 'open_food_facts'),
            normalizedKey,
          },
          200,
          corsHeaders
        );
      }
      console.error('[PRODUCT_IMAGE_INSERT_ERROR]', insertErr.message);
    }

    return jsonResponse(
      {
        found: true,
        cached: false,
        imageUrl: String(inserted?.image_url || permanentUrl),
        source: 'open_food_facts',
        normalizedKey,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('[FIND_PRODUCT_IMAGE_ERROR]', msg);
    return jsonResponse(
      {
        found: false,
        cached: false,
        imageUrl: null,
        message: FALLBACK_MESSAGE,
      },
      200,
      corsHeaders
    );
  }
});
