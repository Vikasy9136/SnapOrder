/**
 * Lightweight, zero-dependency bidirectional Hinglish / Indian regional language
 * synonym matcher for instant client-side product & marketplace search.
 */

export interface SearchableProduct {
  name?: string;
  description?: string;
  category?: string;
  brand?: string;
  searchTags?: string[] | string;
  localNames?: string[] | string;
}

const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  // Dairy
  ['doodh', 'dudh', 'milk', 'दूध'],
  ['dahi', 'curd', 'yogurt', 'yoghurt', 'दही'],
  ['makkhan', 'makhan', 'butter', 'मक्खन'],
  ['paneer', 'cottage cheese', 'पनीर'],
  ['ghee', 'clarified butter', 'घी'],
  ['chaas', 'chhas', 'buttermilk', 'मट्ठा', 'छाछ'],

  // Vegetables & Produce
  ['aloo', 'alu', 'batata', 'potato', 'potatoes', 'आलू'],
  ['pyaaz', 'pyaz', 'kanda', 'onion', 'onions', 'प्याज', 'प्याज़'],
  ['tamatar', 'tomato', 'tomatoes', 'टमाटर'],
  ['adrak', 'ginger', 'अदरक'],
  ['lehsun', 'lahsun', 'lasun', 'garlic', 'लहसुन'],
  ['mirchi', 'mirch', 'chilli', 'chili', 'chillies', 'मिर्च'],
  ['dhaniya', 'dhania', 'coriander', 'cilantro', 'धनिया'],
  ['nimbu', 'neebu', 'lemon', 'lime', 'नींबू'],
  ['palak', 'spinach', 'पालक'],
  ['gobhi', 'gobi', 'cauliflower', 'गोभी'],
  ['bhindi', 'okra', 'ladyfinger', 'lady finger', 'भिंडी'],
  ['baingan', 'brinjal', 'eggplant', 'aubergine', 'बैंगन'],

  // Staples & Grocery
  ['atta', 'aata', 'gehu', 'gehun', 'wheat flour', 'flour', 'आटा'],
  ['chawal', 'rice', 'चावल'],
  ['dal', 'daal', 'lentil', 'lentils', 'दाल'],
  ['cheeni', 'chini', 'sakkar', 'shakkar', 'sugar', 'चीनी', 'शक्कर'],
  ['namak', 'salt', 'नमक'],
  ['tel', 'oil', 'तेल'],
  ['chai', 'patti', 'tea', 'चाय'],
  ['haldi', 'turmeric', 'हल्दी'],
  ['jeera', 'jira', 'cumin', 'जीरा'],
  ['masala', 'spice', 'spices', 'मसाला'],

  // Bakery, Fruits & Common Items
  ['anda', 'ande', 'egg', 'eggs', 'अंडा', 'अंडे'],
  ['roti', 'chapati', 'chapathi', 'phulka', 'bread', 'रोटी', 'ब्रेड'],
  ['kela', 'banana', 'bananas', 'केला'],
  ['seb', 'apple', 'apples', 'सेब'],
  ['aam', 'mango', 'mangoes', 'आम'],
  ['paani', 'pani', 'water', 'पानी'],
  ['sabun', 'soap', 'साबुन'],
];

const TERM_TO_SYNONYMS = new Map<string, readonly string[]>();

for (const group of SYNONYM_GROUPS) {
  const normalizedGroup = Array.from(
    new Set(group.map((term) => normalizeSearchText(term)).filter(Boolean))
  );
  for (const term of normalizedGroup) {
    const existing = TERM_TO_SYNONYMS.get(term);
    if (existing) {
      TERM_TO_SYNONYMS.set(term, Array.from(new Set([...existing, ...normalizedGroup])));
    } else {
      TERM_TO_SYNONYMS.set(term, normalizedGroup);
    }
  }
}

export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeTagList(value?: string[] | string): string {
  if (!value) return '';
  if (Array.isArray(value)) return value.join(' ');
  return value;
}

export function buildSearchHaystack(product: SearchableProduct): string {
  return normalizeSearchText(
    [
      product.name,
      product.brand,
      product.category,
      product.description,
      normalizeTagList(product.searchTags),
      normalizeTagList(product.localNames),
    ]
      .filter(Boolean)
      .join(' ')
  );
}

/**
 * Returns all bidirectional synonyms for a single normalized token or phrase.
 */
export function expandSearchTerm(rawTerm: string): string[] {
  const term = normalizeSearchText(rawTerm);
  if (!term) return [];
  const direct = TERM_TO_SYNONYMS.get(term);
  return direct ? [...direct] : [term];
}

/**
 * Splits a query into AND-groups where each group is an OR-list of synonyms.
 * If the entire query matches a multi-word synonym phrase (e.g. "wheat flour"
 * or "cottage cheese"), returns that single synonym group so it matches "atta"
 * or "paneer" cleanly.
 */
export function buildQuerySynonymGroups(rawQuery: string): string[][] {
  const normalized = normalizeSearchText(rawQuery);
  if (!normalized) return [];

  const fullPhraseMatch = TERM_TO_SYNONYMS.get(normalized);
  if (fullPhraseMatch) {
    return [[...fullPhraseMatch]];
  }

  const tokens = normalized.split(' ').filter(Boolean);
  return tokens.map((token) => expandSearchTerm(token));
}

/**
 * Flattens all expanded terms for a query (useful for secondary matching/scoring).
 */
export function getExpandedQueryTerms(rawQuery: string): string[] {
  const groups = buildQuerySynonymGroups(rawQuery);
  return Array.from(new Set(groups.flat()));
}

/**
 * Returns true if the product matches the user's English, Hindi, or Hinglish query.
 * Empty/whitespace queries always match.
 */
export function matchesProductSearch(product: SearchableProduct, rawQuery: string): boolean {
  const groups = buildQuerySynonymGroups(rawQuery);
  if (groups.length === 0) return true;

  const haystack = buildSearchHaystack(product);
  if (!haystack) return false;

  return groups.every((synonyms) => synonyms.some((syn) => haystack.includes(syn)));
}

export const STOREFRONT_SEARCH_PLACEHOLDER =
  'Search products (e.g., milk, doodh, aloo, dahi, pyaaz)...';

export const MARKETPLACE_SEARCH_PLACEHOLDER =
  'Search stores or products (e.g., doodh, aloo, dahi, pyaaz)...';

export const NATIVE_SEARCH_EXAMPLES: readonly { local: string; english: string }[] = [
  { local: 'Doodh', english: 'Milk' },
  { local: 'Aloo', english: 'Potato' },
  { local: 'Dahi', english: 'Curd' },
  { local: 'Pyaaz', english: 'Onion' },
];
