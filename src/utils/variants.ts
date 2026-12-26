import type { BusinessType, CartItem, Product, ProductVariant } from '../types';

export interface VariantTemplateGroup {
  id: 'plate' | 'weight' | 'volume' | 'piece';
  title: string;
  labels: string[];
}

export interface VariantQuickPreset {
  id: string;
  title: string;
  labels: string[];
}

export const VARIANT_TEMPLATE_GROUPS: VariantTemplateGroup[] = [
  {
    id: 'plate',
    title: 'Plate / Portion',
    labels: ['Half Plate', 'Full Plate', 'Single', 'Double', 'Family Pack'],
  },
  {
    id: 'weight',
    title: 'Weight (g / kg)',
    labels: ['100 g', '250 g', '500 g', '1 kg', '2 kg', '5 kg'],
  },
  {
    id: 'volume',
    title: 'Volume (ml / L)',
    labels: ['100 ml', '200 ml', '250 ml', '500 ml', '1 L', '2 L'],
  },
  {
    id: 'piece',
    title: 'Pieces / Pack',
    labels: ['1 pc', '2 pcs', '4 pcs', '6 pcs', '12 pcs', '1 Pack', '1 Box'],
  },
];

export const RESTAURANT_VARIANT_PRESETS: VariantQuickPreset[] = [
  { id: 'half-full', title: 'Half / Full Plate', labels: ['Half Plate', 'Full Plate'] },
  { id: 'q-h-f', title: 'Quarter / Half / Full', labels: ['Quarter Plate', 'Half Plate', 'Full Plate'] },
  { id: 's-m-l', title: 'Small / Medium / Large', labels: ['Small', 'Medium', 'Large'] },
  { id: 'reg-l-xl', title: 'Regular / Large / XL', labels: ['Regular', 'Large', 'Extra Large'] },
  { id: 'single-family', title: 'Single / Double / Family', labels: ['Single', 'Double', 'Family Pack'] },
  { id: 'pcs', title: '1 pc / 2 pcs / 4 pcs', labels: ['1 pc', '2 pcs', '4 pcs'] },
  { id: 'drinks', title: '250 ml / 500 ml / 1 L', labels: ['250 ml', '500 ml', '1 L'] },
  { id: 'weight', title: '250 g / 500 g / 1 kg', labels: ['250 g', '500 g', '1 kg'] },
];

export const RETAIL_VARIANT_PRESETS: VariantQuickPreset[] = [
  { id: 'wt-250', title: '250 g / 500 g / 1 kg', labels: ['250 g', '500 g', '1 kg'] },
  { id: 'wt-100', title: '100 g / 250 g / 500 g', labels: ['100 g', '250 g', '500 g'] },
  { id: 'vol', title: '250 ml / 500 ml / 1 L', labels: ['250 ml', '500 ml', '1 L'] },
  { id: 'pcs', title: '1 pc / 6 pcs / 12 pcs', labels: ['1 pc', '6 pcs', '12 pcs'] },
  { id: 'sml', title: 'Small / Medium / Large', labels: ['Small', 'Medium', 'Large'] },
  { id: 'half-full', title: 'Half / Full Plate', labels: ['Half Plate', 'Full Plate'] },
];

export function getVariantPresetsForBusinessType(
  businessType?: BusinessType
): VariantQuickPreset[] {
  return businessType === 'restaurant' ? RESTAURANT_VARIANT_PRESETS : RETAIL_VARIANT_PRESETS;
}

/**
 * Pure immutable reorder helper for arranging product variants (e.g., Half Plate before Full Plate).
 */
export function moveVariantInList<T>(list: T[], index: number, direction: 'up' | 'down'): T[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= list.length || targetIndex < 0 || targetIndex >= list.length) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function createVariantId(label: string, fallbackIndex = 0): string {
  const slug = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const rand = Math.random().toString(36).slice(2, 6);
  return `v-${slug || fallbackIndex}-${rand}`;
}

/**
 * Sanitizes and normalizes product variants (removes blank labels/invalid prices,
 * deduplicates IDs, and guarantees exactly one default when non-empty).
 */
export function normalizeProductVariants(raw: unknown): ProductVariant[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const cleaned: ProductVariant[] = [];

  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const label = String(obj.label || '').trim();
    const price = Number(obj.price);
    if (!label || !Number.isFinite(price) || price <= 0) continue;

    let id = String(obj.id || '').trim();
    if (!id || seenIds.has(id)) {
      id = createVariantId(label, i);
    }
    seenIds.add(id);

    const mrpNum = Number(obj.mrp);
    const stockNum = Number(obj.stockQty);
    const mrp = Number.isFinite(mrpNum) && mrpNum > price ? Math.round(mrpNum) : undefined;
    const stockQty =
      obj.stockQty !== undefined && obj.stockQty !== null && Number.isFinite(stockNum)
        ? Math.max(0, Math.floor(stockNum))
        : undefined;
    const inStock = typeof obj.inStock === 'boolean' ? obj.inStock : true;

    cleaned.push({
      id,
      label,
      price: Math.round(price),
      ...(mrp !== undefined ? { mrp } : {}),
      ...(stockQty !== undefined ? { stockQty } : {}),
      inStock,
      isDefault: Boolean(obj.isDefault),
    });
  }

  if (cleaned.length > 0) {
    let defaultIdx = cleaned.findIndex((v) => v.isDefault);
    if (defaultIdx < 0) {
      const firstAvailable = cleaned.findIndex((v) => v.inStock);
      defaultIdx = firstAvailable >= 0 ? firstAvailable : 0;
    }
    return cleaned.map((v, idx) => ({ ...v, isDefault: idx === defaultIdx }));
  }

  return cleaned;
}

export function hasProductVariants(product: Pick<Product, 'variants'>): boolean {
  return Array.isArray(product.variants) && product.variants.length > 0;
}

export function getDefaultVariant(product: Pick<Product, 'variants'>): ProductVariant | null {
  if (!hasProductVariants(product)) return null;
  const list = product.variants!;
  return list.find((v) => v.isDefault && v.inStock) || list.find((v) => v.inStock) || list[0] || null;
}

export function findProductVariant(
  product: Pick<Product, 'variants'>,
  variantId?: string | null
): ProductVariant | null {
  if (!hasProductVariants(product)) return null;
  if (variantId) {
    const found = product.variants!.find((v) => v.id === variantId);
    if (found) return found;
  }
  return getDefaultVariant(product);
}

export function isVariantAvailable(
  product: Pick<Product, 'inStock' | 'trackStock'>,
  variant?: ProductVariant | null
): boolean {
  if (!variant) return Boolean(product.inStock);
  if (!variant.inStock) return false;
  if (product.trackStock && typeof variant.stockQty === 'number') {
    return variant.stockQty > 0;
  }
  return true;
}

export function getEffectiveUnitPrice(
  product: Pick<Product, 'price' | 'variants'>,
  variantId?: string
): number {
  const variant = findProductVariant(product, variantId);
  if (variant) return Math.max(0, Number(variant.price) || 0);
  return Math.max(0, Number(product.price) || 0);
}

export function getEffectiveUnitLabel(
  product: Pick<Product, 'unit' | 'variants'>,
  variantId?: string
): string {
  const variant = findProductVariant(product, variantId);
  if (variant) return variant.label;
  return product.unit || '1 pc';
}

export function getProductPriceRange(product: Pick<Product, 'price' | 'variants'>): {
  min: number;
  max: number;
  hasRange: boolean;
} {
  if (!hasProductVariants(product)) {
    const p = Math.max(0, Number(product.price) || 0);
    return { min: p, max: p, hasRange: false };
  }
  const prices = product.variants!.map((v) => Math.max(0, Number(v.price) || 0)).filter((p) => p > 0);
  if (prices.length === 0) {
    const p = Math.max(0, Number(product.price) || 0);
    return { min: p, max: p, hasRange: false };
  }
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return { min, max, hasRange: max > min };
}

/**
 * Unique cart line key so different variants of the same product
 * (e.g., Half Plate & Full Plate, or 250g & 500g) live independently in cart.
 */
export function getCartItemKey(
  itemOrProductId: string | Pick<CartItem, 'product' | 'variantId'>,
  variantId?: string
): string {
  if (typeof itemOrProductId === 'string') {
    return variantId ? `${itemOrProductId}::${variantId}` : itemOrProductId;
  }
  const pid = itemOrProductId.product.id;
  const vid = itemOrProductId.variantId;
  return vid ? `${pid}::${vid}` : pid;
}

export function getCartItemUnitPrice(item: Pick<CartItem, 'product' | 'variantId' | 'unitPrice'>): number {
  if (typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice > 0) {
    return item.unitPrice;
  }
  return getEffectiveUnitPrice(item.product, item.variantId);
}

export function getCartItemDisplayLabel(item: Pick<CartItem, 'product' | 'variantLabel' | 'variantId'>): string {
  if (item.variantLabel) return item.variantLabel;
  return getEffectiveUnitLabel(item.product, item.variantId);
}

export function formatOrderItemDisplayName(item: {
  name: string;
  variantLabel?: string;
  unit?: string;
}): string {
  if (item.variantLabel && !item.name.toLowerCase().includes(item.variantLabel.toLowerCase())) {
    return `${item.name} (${item.variantLabel})`;
  }
  return item.name;
}

/**
 * Keeps a product's base `price`, `unit`, `inStock`, and `stockQty` fields
 * synchronized with its variants for legacy sorting, filtering, and directory cards.
 */
export function syncProductBaseFromVariants(
  variants: ProductVariant[],
  trackStock: boolean
): { price: number; unit: string; inStock: boolean; stockQty: number } {
  const normalized = normalizeProductVariants(variants);
  const def = normalized.find((v) => v.isDefault) || normalized[0];
  const anyAvailable = normalized.some((v) =>
    trackStock && typeof v.stockQty === 'number' ? v.inStock && v.stockQty > 0 : v.inStock
  );
  const totalStock = normalized.reduce(
    (sum, v) => sum + (v.inStock && typeof v.stockQty === 'number' ? v.stockQty : 0),
    0
  );
  return {
    price: def ? def.price : 0,
    unit: def ? def.label : '1 pc',
    inStock: anyAvailable,
    stockQty: totalStock,
  };
}
