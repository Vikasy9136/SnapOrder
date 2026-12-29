import type { BusinessType, Product } from '../types';
import { formatStockWithUnit, getProductStockQuantity, roundStockNumber } from './unitStock';

export const GROCERY_CATEGORIES = [
  'Dairy & Milk',
  'Staples & Grains',
  'Snacks & Biscuits',
  'Beverages',
  'Fruits & Vegetables',
  'Personal Care',
  'Household',
  'Bakery & Bread',
  'Spices & Masala',
  'General',
] as const;

export const RESTAURANT_CATEGORIES = [
  'Starters',
  'Main Course',
  'Biryani & Rice',
  'Breads',
  'Beverages',
  'Desserts',
  'Combos',
  'Snacks & Quick Bites',
] as const;

export const UNIT_PRESETS = [
  '1 pc',
  '250 g',
  '500 g',
  '1 kg',
  '250 ml',
  '500 ml',
  '1 L',
  'Half Plate',
  'Full Plate',
  '1 Pack',
  '1 Box',
  '1 Dozen',
  'Custom...',
] as const;

export const RESTAURANT_UNIT_PRESETS = [
  'Half Plate',
  'Full Plate',
  'Quarter Plate',
  'Single',
  'Double',
  'Regular',
  'Medium',
  'Large',
  'Family Pack',
  '1 pc',
  '2 pcs',
  '4 pcs',
  'Bowl',
  'Glass',
  '250 ml',
  '500 ml',
  '1 L',
  '1 Plate',
  '1 Combo',
  '1 Thali',
  'Custom...',
] as const;

export function getUnitPresetsForBusinessType(businessType?: BusinessType): readonly string[] {
  return businessType === 'restaurant' ? RESTAURANT_UNIT_PRESETS : UNIT_PRESETS;
}

const MEAT_NON_VEG_KEYWORDS =
  /\b(chicken|mutton|fish|prawn|prawns|shrimp|keema|lamb|meat|beef|pork|crab|lobster|tandoori chicken|butter chicken|chicken tikka|chicken biryani|mutton biryani|chicken lollipop|wings|murgh|gosht|macchi|machli)\b/i;

const EGG_KEYWORDS = /\b(egg|eggs|anda|omelette|omelet|bhurji)\b/i;

const EXPLICIT_VEG_KEYWORDS = /\b(veg|vegetarian|paneer|soya|mock|plant)\b/i;

/**
 * Infers dietary type for restaurant dishes from dish name while respecting explicit veg terms.
 * Returns 'veg' | 'non_veg' | 'egg' to match FoodType and DietaryType constraints.
 */
export function detectDietaryType(name: string): 'veg' | 'non_veg' | 'egg' {
  const clean = String(name || '').trim();
  if (!clean) return 'veg';
  if (MEAT_NON_VEG_KEYWORDS.test(clean)) return 'non_veg';
  if (EGG_KEYWORDS.test(clean)) return 'egg';
  if (EXPLICIT_VEG_KEYWORDS.test(clean)) return 'veg';
  return 'veg';
}

export function getCategoryPresets(
  businessType: BusinessType,
  existingCategories: string[] = []
): string[] {
  const base: string[] =
    businessType === 'restaurant' ? [...RESTAURANT_CATEGORIES] : [...GROCERY_CATEGORIES];
  const seen = new Set(base.map((c) => c.toLowerCase()));
  for (const cat of existingCategories) {
    const clean = cat.trim();
    if (clean && clean.toLowerCase() !== 'all' && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      base.push(clean);
    }
  }
  return base;
}

const GROCERY_RULES: Array<{ category: string; keywords: RegExp }> = [
  {
    category: 'Dairy & Milk',
    keywords: /\b(milk|doodh|paneer|curd|dahi|butter|makkhan|ghee|cheese|amul|mother dairy|cream|lassi|chaas|yogurt|buttermilk)\b/i,
  },
  {
    category: 'Snacks & Biscuits',
    keywords: /\b(biscuit|biscuits|cookie|cookies|parle|britannia|chips|kurkure|lays|namkeen|bhujia|maggi|noodle|noodles|pasta|chocolate|dairy milk|cadbury|kitkat|wafer|mixture|popcorn|rusk)\b/i,
  },
  {
    category: 'Beverages',
    keywords: /\b(tea|chai|coffee|nescafe|bru|tata tea|juice|frooti|maaza|coke|pepsi|sprite|soda|cold drink|energy drink|water|bisleri|bournvita|horlicks|shake|sharbat)\b/i,
  },
  {
    category: 'Fruits & Vegetables',
    keywords: /\b(apple|banana|mango|orange|grape|grapes|potato|aloo|onion|pyaz|tomato|tamatar|ginger|garlic|spinach|palak|carrot|cucumber|lemon|nimbu|coriander|chilli|capsicum|bhindi|gobhi|broccoli|vegetable|fruit|sabzi)\b/i,
  },
  {
    category: 'Personal Care',
    keywords: /\b(soap|shampoo|toothpaste|colgate|pepsodent|brush|lotion|cream|face wash|hair oil|deodorant|perfume|sanitizer|dettol|lifebuoy|dove|nivea|powder|razor|pad|tissue)\b/i,
  },
  {
    category: 'Household',
    keywords: /\b(detergent|surf|ariel|tide|vim|dishwash|harpic|lizol|phenyl|cleaner|mop|broom|scrub|battery|agarbatti|matchbox|garbage bag|foil|napkin|paper)\b/i,
  },
  {
    category: 'Bakery & Bread',
    keywords: /\b(bread|bun|pav|toast|cake|pastry|croissant|muffin|donut)\b/i,
  },
  {
    category: 'Spices & Masala',
    keywords: /\b(masala|turmeric|haldi|mirch|dhania|jeera|cumin|garam|salt|namak|pepper|cardamom|elaichi|clove|mdh|everest|spice|pickle|achar)\b/i,
  },
  {
    category: 'Staples & Grains',
    keywords: /\b(rice|chawal|basmati|atta|flour|wheat|dal|lentil|toor|moong|chana|rajma|sugar|cheeni|oil|refined|mustard|fortune|aashirvaad|besan|maida|suji|rava|poha|oats|dry fruit|almond|cashew)\b/i,
  },
];

const RESTAURANT_RULES: Array<{ category: string; keywords: RegExp }> = [
  {
    category: 'Biryani & Rice',
    keywords: /\b(biryani|pulao|fried rice|jeera rice|khichdi|rice bowl|rice)\b/i,
  },
  {
    category: 'Breads',
    keywords: /\b(roti|naan|paratha|kulcha|chapati|bhakri|bhatura|tandoori roti|butter naan|garlic naan|poori|puri)\b/i,
  },
  {
    category: 'Beverages',
    keywords: /\b(tea|chai|coffee|latte|cappuccino|espresso|lassi|shake|milkshake|smoothie|juice|mojito|soda|coke|pepsi|sprite|mocktail|cold coffee|nimbu pani|water)\b/i,
  },
  {
    category: 'Desserts',
    keywords: /\b(gulab jamun|rasmalai|ice cream|brownie|cake|pastry|kulfi|halwa|kheer|pudding|waffle|dessert|sweet|sundae|tiramisu)\b/i,
  },
  {
    category: 'Combos',
    keywords: /\b(combo|thali|meal|platter|box|feast|family pack)\b/i,
  },
  {
    category: 'Starters',
    keywords: /\b(tikka|kebab|kabab|manchurian|chilli|pakora|samosa|fries|french fries|wings|lollipop|spring roll|nachos|bruschetta|soup|cutlet|momos|momo|starter|appetizer|tandoori)\b/i,
  },
  {
    category: 'Snacks & Quick Bites',
    keywords: /\b(burger|pizza|sandwich|wrap|roll|kathi|pav bhaji|vada pav|chaat|pani puri|dosa|idli|vada|maggi|pasta|noodles|chowmein)\b/i,
  },
  {
    category: 'Main Course',
    keywords: /\b(curry|masala|butter|kadai|kadhai|makhani|dal|korma|handi|gravy|palak paneer|paneer|chicken|mutton|fish|prawn|sabzi|chole|rajma)\b/i,
  },
];

/**
 * Auto-detects the best category for a product name + optional brand based on store type.
 * Returns `null` when no strong keyword match is found so existing selection stays untouched.
 */
export function detectProductCategory(
  name: string,
  brand: string | undefined,
  businessType: BusinessType
): string | null {
  const combined = `${brand || ''} ${name || ''}`.trim();
  if (combined.length < 2) return null;
  const rules = businessType === 'restaurant' ? RESTAURANT_RULES : GROCERY_RULES;
  for (const rule of rules) {
    if (rule.keywords.test(combined)) {
      return rule.category;
    }
  }
  return null;
}

/**
 * Extracts a normalized unit/pack size from a product name (e.g. "Amul Taaza Milk 500ml" -> "500 ml").
 */
export function extractUnitFromProductName(name: string): string | null {
  const text = String(name || '').trim();
  if (!text) return null;

  if (/\bhalf\s*plate\b/i.test(text)) return 'Half Plate';
  if (/\bfull\s*plate\b/i.test(text)) return 'Full Plate';
  if (/\b1?\s*dozen\b/i.test(text)) return '1 Dozen';

  const match = /\b(\d+(?:\.\d+)?)\s*(ml|l|ltr|litre|litres|g|gm|gms|gram|grams|kg|kgs|pcs?|pc|pieces?|pack|box)\b/i.exec(
    text
  );
  if (!match) return null;

  const qty = match[1];
  const rawUnit = match[2].toLowerCase();
  if (rawUnit === 'ml') return `${qty} ml`;
  if (rawUnit === 'l' || rawUnit === 'ltr' || rawUnit === 'litre' || rawUnit === 'litres') {
    return `${qty} L`;
  }
  if (rawUnit === 'g' || rawUnit === 'gm' || rawUnit === 'gms' || rawUnit === 'gram' || rawUnit === 'grams') {
    return `${qty} g`;
  }
  if (rawUnit === 'kg' || rawUnit === 'kgs') return `${qty} kg`;
  if (rawUnit === 'pc' || rawUnit === 'pcs' || rawUnit === 'piece' || rawUnit === 'pieces') {
    return `${qty} ${Number(qty) === 1 ? 'pc' : 'pcs'}`;
  }
  if (rawUnit === 'pack') return `${qty} Pack`;
  if (rawUnit === 'box') return `${qty} Box`;
  return null;
}

/**
 * Generates a crisp, customer-friendly 1–2 line product description from form metadata.
 */
export function generateProductDescription(params: {
  name: string;
  brand?: string;
  category?: string;
  unit?: string;
  businessType: BusinessType;
}): string {
  const name = params.name.trim();
  const brand = params.brand?.trim() || '';
  const category = params.category?.trim() || '';
  const unit = params.unit?.trim() || '';

  if (!name) return '';

  const displayName =
    brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  const packPhrase = unit ? ` (${unit})` : '';

  if (params.businessType === 'restaurant') {
    const catNote = category ? ` from our ${category} menu` : '';
    return `Freshly prepared ${displayName}${packPhrase}${catNote}, made to order with quality ingredients and authentic flavor.`;
  }

  const catLower = category.toLowerCase();
  if (catLower.includes('dairy')) {
    return `Fresh ${displayName}${packPhrase} — hygienic, quality-checked dairy delivered straight to your doorstep.`;
  }
  if (catLower.includes('fruit') || catLower.includes('veg')) {
    return `Handpicked fresh ${displayName}${packPhrase} sourced daily for crisp taste and everyday nutrition.`;
  }
  if (catLower.includes('snack') || catLower.includes('biscuit')) {
    return `Authentic ${displayName}${packPhrase} — crispy, fresh stock perfect for tea time and quick snacking.`;
  }
  if (catLower.includes('beverage')) {
    return `Refreshing ${displayName}${packPhrase} — sealed genuine pack ready to enjoy anytime.`;
  }
  const catPhrase = category && category !== 'General' ? ` in ${category}` : '';
  return `Genuine ${displayName}${packPhrase}${catPhrase} — fresh local store stock available for quick pickup or doorstep delivery.`;
}

/* ---------------- Inventory Status, Filtering & Sorting ---------------- */

export type StockStatusKind = 'in_stock' | 'low_stock' | 'out_of_stock' | 'untracked';
export type StockFilterOption = 'all' | 'low_stock' | 'out_of_stock' | 'in_stock';
export type StockSortOption = 'default' | 'low_first' | 'out_first' | 'highest_first' | 'category';

export function getStockStatus(product: Product): {
  kind: StockStatusKind;
  qty: number;
  threshold: number;
  label: string;
} {
  const threshold = Math.max(0, roundStockNumber(Number(product.lowStockThreshold ?? 5)));
  const tracked = Boolean(product.trackStock);
  const qty = getProductStockQuantity(product);
  const unitVal =
    typeof product.unitValue === 'number' && Number.isFinite(product.unitValue) && product.unitValue > 0
      ? product.unitValue
      : 1;
  const formattedQty = product.unitType ? formatStockWithUnit(qty, product.unitType) : String(qty);
  const available =
    typeof product.isInStock === 'boolean'
      ? product.isInStock
      : typeof product.isAvailable === 'boolean'
        ? product.isAvailable
        : product.inStock;

  if (!tracked) {
    return {
      kind: available ? 'untracked' : 'out_of_stock',
      qty,
      threshold,
      label: available ? 'In Stock' : 'Out of Stock',
    };
  }

  if (qty <= 0 || !available || (product.unitType && qty + 1e-9 < unitVal)) {
    return {
      kind: 'out_of_stock',
      qty: qty <= 0 ? 0 : qty,
      threshold,
      label: qty <= 0 ? 'Out of Stock (0)' : `Out of Stock (${formattedQty})`,
    };
  }

  if (qty <= threshold) {
    return {
      kind: 'low_stock',
      qty,
      threshold,
      label: `Low Stock: ${formattedQty} left`,
    };
  }

  return {
    kind: 'in_stock',
    qty,
    threshold,
    label: `In Stock: ${formattedQty}`,
  };
}

export function filterAndSortInventoryProducts(
  products: Product[],
  options: {
    categoryFilter?: string;
    stockFilter: StockFilterOption;
    sortBy: StockSortOption;
  }
): Product[] {
  let list = products.filter((p) => {
    if (options.categoryFilter && options.categoryFilter !== 'All' && p.category !== options.categoryFilter) {
      return false;
    }
    if (options.stockFilter === 'all') return true;
    const status = getStockStatus(p);
    if (options.stockFilter === 'out_of_stock') return status.kind === 'out_of_stock';
    if (options.stockFilter === 'low_stock') return status.kind === 'low_stock';
    if (options.stockFilter === 'in_stock') {
      return status.kind === 'in_stock' || status.kind === 'untracked';
    }
    return true;
  });

  if (options.sortBy === 'low_first') {
    const rank = (k: StockStatusKind) =>
      k === 'low_stock' ? 0 : k === 'out_of_stock' ? 1 : k === 'in_stock' ? 2 : 3;
    list = [...list].sort((a, b) => {
      const sa = getStockStatus(a);
      const sb = getStockStatus(b);
      if (rank(sa.kind) !== rank(sb.kind)) return rank(sa.kind) - rank(sb.kind);
      return sa.qty - sb.qty;
    });
  } else if (options.sortBy === 'out_first') {
    const rank = (k: StockStatusKind) =>
      k === 'out_of_stock' ? 0 : k === 'low_stock' ? 1 : k === 'in_stock' ? 2 : 3;
    list = [...list].sort((a, b) => {
      const sa = getStockStatus(a);
      const sb = getStockStatus(b);
      if (rank(sa.kind) !== rank(sb.kind)) return rank(sa.kind) - rank(sb.kind);
      return sa.qty - sb.qty;
    });
  } else if (options.sortBy === 'highest_first') {
    list = [...list].sort((a, b) => {
      const qa = a.trackStock ? Math.max(0, Number(a.stockQty ?? 0)) : -1;
      const qb = b.trackStock ? Math.max(0, Number(b.stockQty ?? 0)) : -1;
      return qb - qa;
    });
  } else if (options.sortBy === 'category') {
    list = [...list].sort((a, b) => {
      const cmp = a.category.localeCompare(b.category);
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
    });
  }

  return list;
}
