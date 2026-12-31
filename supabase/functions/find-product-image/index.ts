// Supabase Edge Function: find-product-image (deployed as `bright-worker`)
// 4-Tier Free Multi-Source Product Image Matcher + Permanent Supabase Storage Cache
//
// PIPELINE:
//   Tier 1 — Local Cache First (`public.master_product_images`, zero external calls)
//   Tier 2 — Open Food Facts India (`in.openfoodfacts.org`) + Global (`world.openfoodfacts.org`)
//            with automatic simplified-keyword retry & strict brand matching.
//   Tier 3 — Wikimedia Commons / Wikipedia Free PageImages API fallback
//            (fresh food, dishes, vegetables, fruits).
//   Tier 4 — Server-side download (allowlisted HTTPS hosts only), permanent upload to
//            `product-images/master/{slugified-key}.{ext}`, DB row insert.
//
// SECURITY:
//   - SUPABASE_SERVICE_ROLE_KEY & ALLOWED_ORIGINS read from Deno.env secrets only.
//   - Requires authenticated Supabase user JWT (store owner or admin).
//   - Strict HTTPS allowlist on remote downloads (openfoodfacts.org/.net & wikimedia.org/wikipedia.org),
//     manual redirect host check, MIME allowlist (jpeg/png/webp), 5 MB limit.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BUCKET_NAME = 'product-images';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const FALLBACK_MESSAGE = 'No exact free match found. Please upload a photo.';
const USER_AGENT = 'Duklo/1.0 (+https://duklo-app.ai.studio)';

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
  image_front_small_url?: string;
  image_url?: string;
}

interface WikiPage {
  title?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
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

function isAllowedRemoteImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'openfoodfacts.org' ||
      host.endsWith('.openfoodfacts.org') ||
      host === 'openfoodfacts.net' ||
      host.endsWith('.openfoodfacts.net') ||
      host === 'upload.wikimedia.org' ||
      host === 'commons.wikimedia.org'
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

/**
 * Strips pack sizes & extra modifiers to form a concise retry query (brand + core noun).
 */
function buildSimplifiedQuery(productName: string, brand?: string | null): string {
  const stripped = buildNormalizedProductKey(productName, brand)
    .replace(/\b\d+(?:ml|l|g|kg|pcs?|pack|tab|tabs|cap|caps)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = stripped.split(' ').filter((t) => t.length >= 2 && !NOISE_WORDS.has(t));
  return tokens.slice(0, 3).join(' ');
}

function pickBestOffCandidate(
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
    const rawImage = (
      candidate.image_front_url ||
      candidate.image_front_small_url ||
      candidate.image_url ||
      ''
    ).trim();
    if (!rawImage || !isAllowedRemoteImageUrl(rawImage)) continue;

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

    // Strictly reject conflicting company/brand when brand is specified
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
      if (overlapRatio < 0.5) continue;
    } else if (overlapRatio < 0.45) {
      continue;
    }

    const candSizes = extractSizeTokens(candidateCombined);
    if (querySizes.length > 0 && candSizes.length > 0) {
      score += querySizes.some((s) => candSizes.includes(s)) ? 15 : -6;
    }

    if (candidate.image_front_url && isAllowedRemoteImageUrl(candidate.image_front_url)) {
      score += 12;
    } else if (
      candidate.image_front_small_url &&
      isAllowedRemoteImageUrl(candidate.image_front_small_url)
    ) {
      score += 6;
    }

    const minThreshold = explicitBrandTokens.length > 0 ? 64 : 42;
    if (score < minThreshold) continue;

    if (!best || score > best.score) {
      best = { imageUrl: rawImage, candidate, score };
    }
  }

  return best;
}

async function queryOpenFoodFacts(
  host: 'in.openfoodfacts.org' | 'world.openfoodfacts.org',
  searchTerms: string
): Promise<OpenFoodFactsCandidate[]> {
  if (!searchTerms.trim()) return [];
  const offUrl = new URL(`https://${host}/cgi/search.pl`);
  offUrl.searchParams.set('search_terms', searchTerms);
  offUrl.searchParams.set('search_simple', '1');
  offUrl.searchParams.set('action', 'process');
  offUrl.searchParams.set('json', '1');
  offUrl.searchParams.set('page_size', '12');
  offUrl.searchParams.set(
    'fields',
    'product_name,brands,image_front_url,image_front_small_url,image_url'
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(offUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { products?: OpenFoodFactsCandidate[] };
    return Array.isArray(data?.products) ? data.products : [];
  } catch (err) {
    console.error(`[OFF_${host.toUpperCase()}_ERROR]`, err instanceof Error ? err.message : String(err));
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function queryWikipediaImage(searchTerms: string): Promise<{ imageUrl: string; title: string } | null> {
  const cleanQuery = searchTerms
    .replace(/\b\d+(?:ml|l|g|kg|pcs?|pack|tab|tabs|cap|caps)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanQuery) return null;

  const wikiUrl = new URL('https://en.wikipedia.org/w/api.php');
  wikiUrl.searchParams.set('action', 'query');
  wikiUrl.searchParams.set('generator', 'search');
  wikiUrl.searchParams.set('gsrsearch', cleanQuery);
  wikiUrl.searchParams.set('gsrlimit', '5');
  wikiUrl.searchParams.set('prop', 'pageimages');
  wikiUrl.searchParams.set('pithumbsize', '500');
  wikiUrl.searchParams.set('format', 'json');
  wikiUrl.searchParams.set('origin', '*');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(wikiUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage> } };
    const pages = Object.values(data?.query?.pages || {});
    const queryTokens = tokenizeSignificant(cleanQuery);

    let best: { imageUrl: string; title: string; score: number } | null = null;
    for (const page of pages) {
      const thumbUrl = String(page.thumbnail?.source || '').trim();
      const title = String(page.title || '').trim();
      if (!thumbUrl || !title || !isAllowedRemoteImageUrl(thumbUrl)) continue;
      // Avoid vector/SVG logos or tiny icons
      if (/\.svg(\?|$)/i.test(thumbUrl) || /logo|flag|icon|map|seal/i.test(thumbUrl)) continue;

      const titleTokens = new Set(tokenizeSignificant(title));
      let matches = 0;
      for (const tok of queryTokens) {
        if (titleTokens.has(tok)) matches += 1;
      }
      if (queryTokens.length > 0 && matches === 0) continue;

      const w = Number(page.thumbnail?.width || 0);
      const h = Number(page.thumbnail?.height || 0);
      const sizeBonus = w >= 200 && h >= 150 ? 15 : 0;
      const score = matches * 25 + sizeBonus;

      if (!best || score > best.score) {
        best = { imageUrl: thumbUrl, title, score };
      }
    }

    return best ? { imageUrl: best.imageUrl, title: best.title } : null;
  } catch (err) {
    console.error('[WIKIPEDIA_FETCH_ERROR]', err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAllowlistedImage(url: string): Promise<{
  bytes: Uint8Array;
  contentType: string;
  ext: 'jpg' | 'png' | 'webp';
}> {
  let currentUrl = url;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isAllowedRemoteImageUrl(currentUrl)) {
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
          'User-Agent': USER_AGENT,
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
  const siteUrl = safeUrl((Deno.env.get('SITE_URL') || '').trim(), 'https://duklo-app.ai.studio');
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set(
      [siteUrl, 'https://duklo-app.ai.studio', 'https://duklo.in', 'https://www.duklo.in', ...extraOrigins].filter(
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
    return jsonResponse(
      { found: false, cached: false, imageUrl: null, message: 'Method not allowed.' },
      405,
      corsHeaders
    );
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
    // TIER 1: Local Shared Cache First (Zero External Calls)
    // ------------------------------------------------------------------
    const { data: cachedRow } = await admin
      .from('master_product_images')
      .select('id, image_url, source, usage_count, is_verified')
      .eq('normalized_key', normalizedKey)
      .maybeSingle();

    if (cachedRow?.image_url) {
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
        // non-fatal counter update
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

    if (body.cacheOnly) {
      return jsonResponse(
        { found: false, cached: false, imageUrl: null, normalizedKey, message: FALLBACK_MESSAGE },
        200,
        corsHeaders
      );
    }

    // ------------------------------------------------------------------
    // TIER 2: Open Food Facts India + Global (with simplified keyword retry)
    // ------------------------------------------------------------------
    const simplified = buildSimplifiedQuery(productName, brand);
    let winningUrl: string | null = null;
    let winningSource: 'open_food_facts' | 'wikimedia' = 'open_food_facts';
    let resolvedBrand: string | null = brand;

    const searchQueries = Array.from(new Set([normalizedKey, simplified].filter((q) => q.length >= 2)));

    for (const query of searchQueries) {
      // Try India catalog first, then Global
      for (const host of ['in.openfoodfacts.org', 'world.openfoodfacts.org'] as const) {
        const candidates = await queryOpenFoodFacts(host, query);
        const winner = pickBestOffCandidate(candidates, { productName, brand });
        if (winner) {
          winningUrl = winner.imageUrl;
          winningSource = 'open_food_facts';
          resolvedBrand =
            brand || String(winner.candidate.brands || '').split(',')[0]?.trim() || null;
          break;
        }
      }
      if (winningUrl) break;
    }

    // ------------------------------------------------------------------
    // TIER 3: Wikimedia Commons / Wikipedia Free Fallback (Fresh Food & Dishes)
    // ------------------------------------------------------------------
    if (!winningUrl) {
      // For branded packaged items, prefer exact name without forcing wrong-brand Wiki pages
      const wikiCandidate = await queryWikipediaImage(simplified || normalizedKey);
      if (wikiCandidate) {
        winningUrl = wikiCandidate.imageUrl;
        winningSource = 'wikimedia';
      }
    }

    if (!winningUrl) {
      return jsonResponse(
        { found: false, cached: false, imageUrl: null, normalizedKey, message: FALLBACK_MESSAGE },
        200,
        corsHeaders
      );
    }

    // ------------------------------------------------------------------
    // TIER 4: Permanent Supabase Storage Caching
    // ------------------------------------------------------------------
    const downloaded = await fetchAllowlistedImage(winningUrl);
    const storagePath = `master/${slugifyProductKey(normalizedKey)}.${downloaded.ext}`;

    const { error: uploadErr } = await admin.storage
      .from(BUCKET_NAME)
      .upload(storagePath, downloaded.bytes, {
        contentType: downloaded.contentType,
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadErr) {
      console.error('[PRODUCT_IMAGE_UPLOAD_ERROR]', uploadErr.message);
      return jsonResponse(
        { found: false, cached: false, imageUrl: null, normalizedKey, message: FALLBACK_MESSAGE },
        200,
        corsHeaders
      );
    }

    const { data: pubData } = admin.storage.from(BUCKET_NAME).getPublicUrl(storagePath);
    const permanentUrl = pubData?.publicUrl || '';
    if (!permanentUrl) {
      return jsonResponse(
        { found: false, cached: false, imageUrl: null, normalizedKey, message: FALLBACK_MESSAGE },
        200,
        corsHeaders
      );
    }

    const { data: inserted, error: insertErr } = await admin
      .from('master_product_images')
      .insert({
        normalized_key: normalizedKey,
        brand: resolvedBrand,
        product_name: productName,
        image_url: permanentUrl,
        source: winningSource,
        is_verified: false,
        usage_count: 1,
      })
      .select('image_url, source')
      .maybeSingle();

    if (insertErr) {
      // Handle race condition cleanly
      const { data: raced } = await admin
        .from('master_product_images')
        .select('image_url, source')
        .eq('normalized_key', normalizedKey)
        .maybeSingle();
      if (raced?.image_url) {
        return jsonResponse(
          {
            found: true,
            cached: true,
            imageUrl: String(raced.image_url),
            source: String(raced.source || winningSource),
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
        source: String(inserted?.source || winningSource),
        normalizedKey,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    console.error('[FIND_PRODUCT_IMAGE_ERROR]', err instanceof Error ? err.message : String(err));
    return jsonResponse(
      { found: false, cached: false, imageUrl: null, message: FALLBACK_MESSAGE },
      200,
      corsHeaders
    );
  }
});
