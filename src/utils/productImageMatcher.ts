/**
 * Pure normalization, slugification, SSRF-safe URL validation, and strict
 * brand-matching utilities shared across SnapOrder's Master Product Image Library.
 */

export interface OpenFoodFactsCandidate {
  product_name?: string;
  brands?: string;
  image_front_url?: string;
  image_url?: string;
}

export interface ScoredCandidate {
  candidate: OpenFoodFactsCandidate;
  imageUrl: string;
  score: number;
  brandMatched: boolean;
}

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

/**
 * Collapses unit spacing so `"500 ml"` and `"500ml"` normalize identically,
 * preserves brand + variant + size, and avoids duplicating the brand if it is
 * already present in `productName`.
 */
export function buildNormalizedProductKey(productName: string, brand?: string | null): string {
  const cleanText = (input: string): string =>
    input
      .toLowerCase()
      .replace(/(\d+)\s+(ml|l|ltr|litre|litres|g|gm|gms|gram|grams|kg|kgs|pcs?|pack|tab|tabs|cap|caps)\b/gi, '$1$2')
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

  // Avoid duplicating brand if every token of brand already appears in product name
  const nameTokens = new Set(cleanedName.split(' '));
  const brandTokens = cleanedBrand.split(' ').filter(Boolean);
  const brandAlreadyInName =
    cleanedName.includes(cleanedBrand) || brandTokens.every((tok) => nameTokens.has(tok));

  return brandAlreadyInName ? cleanedName : `${cleanedBrand} ${cleanedName}`;
}

/**
 * Converts a normalized key into a safe Storage filename stem (no slashes or dots).
 */
export function slugifyProductKey(normalizedKey: string): string {
  const stem = normalizedKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return stem || 'product-image';
}

/**
 * Strict host allowlist for server-side Open Food Facts image downloads.
 * Only permits HTTPS images hosted on official Open Food Facts domains.
 */
export function isAllowedOpenFoodFactsImageUrl(rawUrl: string): boolean {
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

/**
 * Scores an Open Food Facts candidate strictly so that brand/company always
 * matches when specified (e.g., searching `"Amul Milk"` will reject `"Nestle Milk"`).
 * Returns `null` if the candidate has no valid HTTPS image or fails strict brand matching.
 */
export function scoreOpenFoodFactsCandidate(
  candidate: OpenFoodFactsCandidate,
  params: { productName: string; brand?: string | null }
): ScoredCandidate | null {
  const rawImage = (candidate.image_front_url || candidate.image_url || '').trim();
  if (!rawImage || !isAllowedOpenFoodFactsImageUrl(rawImage)) return null;

  const candidateName = String(candidate.product_name || '').trim();
  const candidateBrands = String(candidate.brands || '').trim();
  const candidateCombined = buildNormalizedProductKey(candidateName, candidateBrands);
  if (!candidateCombined) return null;

  const queryNameNorm = buildNormalizedProductKey(params.productName);
  const queryBrandNorm = buildNormalizedProductKey(params.brand || '');
  const queryCombinedNorm = buildNormalizedProductKey(params.productName, params.brand);

  const candidateTokens = new Set(tokenizeSignificant(candidateCombined));
  const candidateBrandNorm = buildNormalizedProductKey(candidateBrands);
  const candidateBrandTokens = new Set(tokenizeSignificant(candidateBrandNorm));

  // Derive required brand tokens from explicit `brand` field, or leading token heuristic
  // when user enters a known phrase like "Amul Taaza Milk 500ml".
  const explicitBrandTokens = tokenizeSignificant(queryBrandNorm);
  const brandMatched =
    explicitBrandTokens.length > 0
      ? explicitBrandTokens.every(
          (tok) => candidateBrandTokens.has(tok) || candidateTokens.has(tok)
        )
      : false;

  // Hard reject if an explicit brand was provided and the candidate does not contain it
  if (explicitBrandTokens.length > 0 && !brandMatched) {
    return null;
  }

  let score = 0;
  if (brandMatched) score += 50;

  // Prefer product_name matching exact normalized query
  if (candidateCombined === queryCombinedNorm) {
    score += 40;
  } else if (candidateCombined.includes(queryNameNorm) && queryNameNorm.length >= 4) {
    score += 20;
  }

  // Token overlap score (excluding noise words)
  const queryTokens = tokenizeSignificant(queryCombinedNorm);
  if (queryTokens.length === 0) return null;

  let matchedCount = 0;
  for (const tok of queryTokens) {
    if (candidateTokens.has(tok)) matchedCount += 1;
  }
  const overlapRatio = matchedCount / queryTokens.length;
  score += Math.round(overlapRatio * 35);

  // If no explicit brand was provided, require strong token overlap (and first token match
  // when user typed a multi-word branded product like "Amul Milk" or "Britannia Cake").
  if (explicitBrandTokens.length === 0) {
    const firstToken = queryTokens[0];
    const hasFirstToken = firstToken ? candidateTokens.has(firstToken) : false;
    if (queryTokens.length >= 2 && !hasFirstToken) {
      return null;
    }
    if (overlapRatio < 0.6) {
      return null;
    }
  } else if (overlapRatio < 0.5) {
    return null;
  }

  // Bonus for matching pack size (500ml, 1kg, etc.); slight penalty if sizes clearly conflict
  const querySizes = extractSizeTokens(queryCombinedNorm);
  const candSizes = extractSizeTokens(candidateCombined);
  if (querySizes.length > 0 && candSizes.length > 0) {
    const exactSizeHit = querySizes.some((s) => candSizes.includes(s));
    score += exactSizeHit ? 15 : -8;
  }

  // Prefer front-facing product photo over generic image
  if (candidate.image_front_url && isAllowedOpenFoodFactsImageUrl(candidate.image_front_url)) {
    score += 10;
  }

  // Minimum quality threshold so weak partial hits fall back cleanly
  const minThreshold = explicitBrandTokens.length > 0 ? 68 : 45;
  if (score < minThreshold) return null;

  return {
    candidate,
    imageUrl: rawImage,
    score,
    brandMatched: brandMatched || explicitBrandTokens.length === 0,
  };
}

/**
 * Selects the highest-scoring strictly brand-matched Open Food Facts candidate.
 */
export function pickBestOpenFoodFactsCandidate(
  candidates: OpenFoodFactsCandidate[],
  params: { productName: string; brand?: string | null }
): ScoredCandidate | null {
  let best: ScoredCandidate | null = null;
  for (const item of candidates) {
    const scored = scoreOpenFoodFactsCandidate(item, params);
    if (scored && (!best || scored.score > best.score)) {
      best = scored;
    }
  }
  return best;
}
