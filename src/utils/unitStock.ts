import type { DietaryType, FoodType, Product, ProductUnitType } from '../types';

export interface UnitTypeOption {
  value: ProductUnitType;
  label: string;
  shortLabel: string;
  pluralLabel: string;
  stockInputLabel: string;
  allowsDecimals: boolean;
  defaultUnitValue: number;
  quickAddSteps: Array<{ label: string; delta: number }>;
  group: 'weight' | 'volume' | 'count' | 'serving';
}

export const UNIT_TYPE_OPTIONS: readonly UnitTypeOption[] = [
  {
    value: 'kg',
    label: 'Kilogram (kg)',
    shortLabel: 'kg',
    pluralLabel: 'kg',
    stockInputLabel: 'Stock Quantity (in kg)',
    allowsDecimals: true,
    defaultUnitValue: 1,
    quickAddSteps: [
      { label: '+0.5 kg', delta: 0.5 },
      { label: '+1 kg', delta: 1 },
      { label: '+5 kg', delta: 5 },
      { label: '+10 kg', delta: 10 },
    ],
    group: 'weight',
  },
  {
    value: 'g',
    label: 'Gram (g)',
    shortLabel: 'g',
    pluralLabel: 'g',
    stockInputLabel: 'Stock Quantity (in grams)',
    allowsDecimals: false,
    defaultUnitValue: 500,
    quickAddSteps: [
      { label: '+250 g', delta: 250 },
      { label: '+500 g', delta: 500 },
      { label: '+1 kg', delta: 1000 },
    ],
    group: 'weight',
  },
  {
    value: 'litre',
    label: 'Litre (L)',
    shortLabel: 'L',
    pluralLabel: 'L',
    stockInputLabel: 'Stock Quantity (in Litres)',
    allowsDecimals: true,
    defaultUnitValue: 1,
    quickAddSteps: [
      { label: '+0.5 L', delta: 0.5 },
      { label: '+1 L', delta: 1 },
      { label: '+5 L', delta: 5 },
      { label: '+10 L', delta: 10 },
    ],
    group: 'volume',
  },
  {
    value: 'ml',
    label: 'Millilitre (ml)',
    shortLabel: 'ml',
    pluralLabel: 'ml',
    stockInputLabel: 'Stock Quantity (in ml)',
    allowsDecimals: false,
    defaultUnitValue: 500,
    quickAddSteps: [
      { label: '+250 ml', delta: 250 },
      { label: '+500 ml', delta: 500 },
      { label: '+1 L', delta: 1000 },
    ],
    group: 'volume',
  },
  {
    value: 'pack',
    label: 'Pack',
    shortLabel: 'pack',
    pluralLabel: 'packs',
    stockInputLabel: 'Stock Quantity (in Packs)',
    allowsDecimals: false,
    defaultUnitValue: 1,
    quickAddSteps: [
      { label: '+1', delta: 1 },
      { label: '+5', delta: 5 },
      { label: '+10', delta: 10 },
    ],
    group: 'count',
  },
  {
    value: 'piece',
    label: 'Piece (pc)',
    shortLabel: 'pc',
    pluralLabel: 'pcs',
    stockInputLabel: 'Stock Quantity (in Pieces)',
    allowsDecimals: false,
    defaultUnitValue: 1,
    quickAddSteps: [
      { label: '+1', delta: 1 },
      { label: '+5', delta: 5 },
      { label: '+10', delta: 10 },
    ],
    group: 'count',
  },
  {
    value: 'dozen',
    label: 'Dozen',
    shortLabel: 'dozen',
    pluralLabel: 'dozen',
    stockInputLabel: 'Stock Quantity (in Dozens)',
    allowsDecimals: true,
    defaultUnitValue: 1,
    quickAddSteps: [
      { label: '+1', delta: 1 },
      { label: '+5', delta: 5 },
      { label: '+10', delta: 10 },
    ],
    group: 'count',
  },
  {
    value: 'plate',
    label: 'Plate',
    shortLabel: 'plate',
    pluralLabel: 'plates',
    stockInputLabel: 'Stock Quantity (in Plates)',
    allowsDecimals: false,
    defaultUnitValue: 1,
    quickAddSteps: [
      { label: '+1', delta: 1 },
      { label: '+5', delta: 5 },
      { label: '+10', delta: 10 },
    ],
    group: 'serving',
  },
  {
    value: 'box',
    label: 'Box',
    shortLabel: 'box',
    pluralLabel: 'boxes',
    stockInputLabel: 'Stock Quantity (in Boxes)',
    allowsDecimals: false,
    defaultUnitValue: 1,
    quickAddSteps: [
      { label: '+1', delta: 1 },
      { label: '+5', delta: 5 },
      { label: '+10', delta: 10 },
    ],
    group: 'count',
  },
] as const;

const UNIT_META_MAP = new Map<ProductUnitType, UnitTypeOption>(
  UNIT_TYPE_OPTIONS.map((o) => [o.value, o])
);

const VALID_UNIT_TYPES = new Set<string>(UNIT_TYPE_OPTIONS.map((o) => o.value));

export function normalizeUnitType(raw: unknown, fallbackUnitLabel?: string): ProductUnitType {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'l' || clean === 'ltr' || clean === 'liter') return 'litre';
    if (clean === 'pc' || clean === 'pcs' || clean === 'pieces') return 'piece';
    if (clean === 'gm' || clean === 'gram' || clean === 'grams') return 'g';
    if (VALID_UNIT_TYPES.has(clean)) return clean as ProductUnitType;
  }
  if (fallbackUnitLabel) {
    return inferUnitFromLabel(fallbackUnitLabel).unitType;
  }
  return 'piece';
}

export function getUnitTypeMeta(unitType?: ProductUnitType | null): UnitTypeOption {
  return UNIT_META_MAP.get(unitType || 'piece') || UNIT_META_MAP.get('piece')!;
}

/**
 * Parses a human-readable unit string like "500 ml", "1.5 kg", "Full Plate", "12 pcs"
 * into normalized { unitType, unitValue }.
 */
export function inferUnitFromLabel(label: string): {
  unitType: ProductUnitType;
  unitValue: number;
} {
  const clean = String(label || '').trim().toLowerCase();
  if (!clean) return { unitType: 'piece', unitValue: 1 };

  const numMatch = /(\d+(?:\.\d+)?)\s*(ml|millilitre|milliliter|ltr|litre|litres|liter|liters|l|kgs|kg|kilogram|gms|gm|grams|gram|g|packs|pack|pkt|boxes|box|dozens|dozen|doz|plates|plate|pieces|piece|pcs|pc)\b/i.exec(
    clean
  );
  if (numMatch) {
    const parsedNum = Number(numMatch[1]);
    const val = Number.isFinite(parsedNum) && parsedNum > 0 ? roundStockNumber(parsedNum) : 1;
    const u = numMatch[2].toLowerCase();
    if (u.startsWith('ml') || u.startsWith('milli')) return { unitType: 'ml', unitValue: val };
    if (u === 'l' || u.startsWith('ltr') || u.startsWith('lit')) {
      return { unitType: 'litre', unitValue: val };
    }
    if (u.startsWith('kg') || u.startsWith('kilo')) return { unitType: 'kg', unitValue: val };
    if (u === 'g' || u.startsWith('gm') || u.startsWith('gram')) {
      return { unitType: 'g', unitValue: val };
    }
    if (u.startsWith('pack') || u === 'pkt') return { unitType: 'pack', unitValue: val };
    if (u.startsWith('box')) return { unitType: 'box', unitValue: val };
    if (u.startsWith('doz')) return { unitType: 'dozen', unitValue: val };
    if (u.startsWith('plate')) return { unitType: 'plate', unitValue: val };
    return { unitType: 'piece', unitValue: val };
  }

  if (/\b(plate|thali|bowl)\b/i.test(clean)) return { unitType: 'plate', unitValue: 1 };
  if (/\b(dozen|doz)\b/i.test(clean)) return { unitType: 'dozen', unitValue: 1 };
  if (/\b(box)\b/i.test(clean)) return { unitType: 'box', unitValue: 1 };
  if (/\b(pack|pkt|combo|family pack)\b/i.test(clean)) return { unitType: 'pack', unitValue: 1 };
  if (/\b(ml)\b/i.test(clean)) return { unitType: 'ml', unitValue: 1 };
  if (/\b(ltr|litre|litres|liter)\b/i.test(clean)) return { unitType: 'litre', unitValue: 1 };
  if (/\b(kg|kgs)\b/i.test(clean)) return { unitType: 'kg', unitValue: 1 };
  if (/\b(gm|gms|gram|grams)\b/i.test(clean)) return { unitType: 'g', unitValue: 1 };
  return { unitType: 'piece', unitValue: 1 };
}

export function roundStockNumber(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

export function formatStockNumber(value: number): string {
  const rounded = roundStockNumber(Math.max(0, value));
  if (Number.isInteger(rounded)) return String(rounded);
  return String(Number(rounded.toFixed(2)));
}

export function formatUnitLabel(unitType: ProductUnitType, qty: number): string {
  const meta = getUnitTypeMeta(unitType);
  const absQty = Math.abs(qty);
  if (meta.value === 'kg' || meta.value === 'g' || meta.value === 'litre' || meta.value === 'ml' || meta.value === 'dozen') {
    return meta.shortLabel;
  }
  return absQty === 1 ? meta.shortLabel : meta.pluralLabel;
}

export function formatStockWithUnit(qty: number, unitType?: ProductUnitType | null): string {
  const resolved = normalizeUnitType(unitType);
  const safe = roundStockNumber(Math.max(0, Number(qty) || 0));
  return `${formatStockNumber(safe)} ${formatUnitLabel(resolved, safe)}`;
}

export function formatSellingUnitBadge(unitType: ProductUnitType, unitValue: number): string {
  const safeVal = roundStockNumber(unitValue > 0 ? unitValue : 1);
  return `${formatStockNumber(safeVal)} ${formatUnitLabel(unitType, safeVal)}`;
}

export function getProductStockQuantity(product: Pick<Product, 'stockQuantity' | 'stockQty'>): number {
  if (typeof product.stockQuantity === 'number' && Number.isFinite(product.stockQuantity)) {
    return Math.max(0, roundStockNumber(product.stockQuantity));
  }
  return Math.max(0, roundStockNumber(Number(product.stockQty ?? 0)));
}

export function getProductUnitValue(
  product: Pick<Product, 'unitValue' | 'unit'>
): number {
  if (typeof product.unitValue === 'number' && Number.isFinite(product.unitValue) && product.unitValue > 0) {
    return roundStockNumber(product.unitValue);
  }
  return inferUnitFromLabel(product.unit).unitValue;
}

export function getProductUnitType(
  product: Pick<Product, 'unitType' | 'unit'>
): ProductUnitType {
  if (product.unitType) return normalizeUnitType(product.unitType);
  return inferUnitFromLabel(product.unit).unitType;
}

/**
 * Returns how many sellable packs/units of `product` can be ordered from current stock.
 */
export function getAvailableSellableUnits(
  product: Pick<Product, 'trackStock' | 'stockQuantity' | 'stockQty' | 'unitValue' | 'unit'>
): number {
  if (!product.trackStock) return Number.POSITIVE_INFINITY;
  const stock = getProductStockQuantity(product);
  const unitVal = Math.max(getProductUnitValue(product), 0.001);
  return Math.max(0, Math.floor((stock + 1e-9) / unitVal));
}

export function getQuickAddStepsForProduct(
  product: Pick<Product, 'unitType' | 'unitValue' | 'unit'>
): Array<{ label: string; delta: number }> {
  const unitType = getProductUnitType(product);
  const unitVal = getProductUnitValue(product);
  const meta = getUnitTypeMeta(unitType);

  if ((unitType === 'g' || unitType === 'ml') && unitVal > 1) {
    const unitTag = meta.shortLabel;
    const steps = [
      { label: `+${formatStockNumber(unitVal)}${unitTag}`, delta: unitVal },
      { label: `+${formatStockNumber(unitVal * 5)}${unitTag}`, delta: roundStockNumber(unitVal * 5) },
      {
        label: unitVal * 10 >= 1000
          ? `+${formatStockNumber((unitVal * 10) / 1000)}${unitType === 'g' ? 'kg' : 'L'}`
          : `+${formatStockNumber(unitVal * 10)}${unitTag}`,
        delta: roundStockNumber(unitVal * 10),
      },
    ];
    return steps;
  }

  return meta.quickAddSteps.map((s) => ({ ...s }));
}

export function computeStockProgressPercent(
  qty: number,
  threshold: number,
  unitValue = 1
): number {
  const safeQty = Math.max(0, qty);
  if (safeQty <= 0) return 0;
  const target = Math.max(threshold * 3, unitValue * 10, 10);
  return Math.min(100, Math.max(4, Math.round((safeQty / target) * 100)));
}

/* ---------------- Food Type Normalization ('veg' | 'non_veg' | 'egg' | 'none') ---------------- */

export function normalizeFoodType(
  rawFoodType: unknown,
  fallbackDietary?: unknown
): FoodType {
  if (typeof rawFoodType === 'string') {
    const clean = rawFoodType.trim().toLowerCase();
    if (clean === 'veg' || clean === 'non_veg' || clean === 'egg' || clean === 'none') {
      return clean;
    }
  }
  if (typeof fallbackDietary === 'string') {
    const clean = fallbackDietary.trim().toLowerCase();
    if (clean === 'veg') return 'veg';
    if (clean === 'non_veg') return 'non_veg';
    if (clean === 'egg') return 'egg';
  }
  return 'none';
}

export function foodTypeToDietary(foodType: FoodType): DietaryType {
  if (foodType === 'veg' || foodType === 'non_veg' || foodType === 'egg') {
    return foodType;
  }
  return 'na';
}

export function getProductFoodType(product: Pick<Product, 'foodType' | 'dietary'>): FoodType {
  return normalizeFoodType(product.foodType, product.dietary);
}

/* ---------------- Stock Analytics Aggregation ---------------- */

export interface StockAnalyticsSummary {
  totalProducts: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  trackedCount: number;
  untrackedCount: number;
  unitBreakdown: Array<{ unitType: ProductUnitType; label: string; count: number; totalQty: number }>;
  categoryBreakdown: Array<{ category: string; count: number; lowOrOut: number }>;
}

export function computeStockAnalytics(products: Product[]): StockAnalyticsSummary {
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let trackedCount = 0;
  let untrackedCount = 0;

  const unitMap = new Map<ProductUnitType, { count: number; totalQty: number }>();
  const catMap = new Map<string, { count: number; lowOrOut: number }>();

  for (const p of products) {
    const tracked = Boolean(p.trackStock);
    const qty = getProductStockQuantity(p);
    const threshold = Math.max(0, Number(p.lowStockThreshold ?? 5));
    const available =
      typeof p.isInStock === 'boolean'
        ? p.isInStock
        : typeof p.isAvailable === 'boolean'
          ? p.isAvailable
          : p.inStock;
    const unitVal = getProductUnitValue(p);
    const unitType = getProductUnitType(p);

    if (tracked) trackedCount += 1;
    else untrackedCount += 1;

    let isLowOrOut = false;
    if (!tracked) {
      if (available) inStockCount += 1;
      else {
        outOfStockCount += 1;
        isLowOrOut = true;
      }
    } else if (!available || qty <= 0 || qty < unitVal - 1e-9) {
      outOfStockCount += 1;
      isLowOrOut = true;
    } else if (qty <= threshold) {
      lowStockCount += 1;
      isLowOrOut = true;
    } else {
      inStockCount += 1;
    }

    const uEntry = unitMap.get(unitType) || { count: 0, totalQty: 0 };
    uEntry.count += 1;
    if (tracked) uEntry.totalQty = roundStockNumber(uEntry.totalQty + qty);
    unitMap.set(unitType, uEntry);

    const cat = p.category || 'General';
    const cEntry = catMap.get(cat) || { count: 0, lowOrOut: 0 };
    cEntry.count += 1;
    if (isLowOrOut) cEntry.lowOrOut += 1;
    catMap.set(cat, cEntry);
  }

  const unitBreakdown = Array.from(unitMap.entries())
    .map(([unitType, info]) => ({
      unitType,
      label: getUnitTypeMeta(unitType).pluralLabel,
      count: info.count,
      totalQty: info.totalQty,
    }))
    .sort((a, b) => b.count - a.count);

  const categoryBreakdown = Array.from(catMap.entries())
    .map(([category, info]) => ({
      category,
      count: info.count,
      lowOrOut: info.lowOrOut,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalProducts: products.length,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    trackedCount,
    untrackedCount,
    unitBreakdown,
    categoryBreakdown,
  };
}
