import type { CartItem, Order, OrderStatus, Shop } from '../types';
import { calculateDelivery, type DeliveryCalculation } from './commerce';
import { getShopDistanceKm, type CustomerLocation } from './geo';
import { getCartItemUnitPrice } from './variants';

export const SHARED_CART_STORAGE_KEY = 'snaporder_multi_cart_v1';
export const LAST_CUSTOMER_PHONE_STORAGE_KEY = 'snaporder_last_customer_phone_v1';

export interface StoreCartGroup {
  storeId: string;
  storeName: string;
  storeSlug: string;
  storeUpiId: string;
  storeWhatsapp: string;
  shop?: Shop;
  distanceKm: number | null;
  items: CartItem[];
  subtotal: number;
  deliveryCalc: DeliveryCalculation;
  grandTotal: number;
}

/**
 * Tags a cart item with its originating store metadata so a unified cart can
 * safely hold items from multiple stores.
 */
export function tagCartItemWithStore(
  product: CartItem['product'],
  shop: Pick<Shop, 'id' | 'name' | 'slug' | 'upiId' | 'phoneWhatsApp'>,
  quantity = 1,
  variant?: { variantId?: string; variantLabel?: string; unitPrice?: number }
): CartItem {
  return {
    product,
    quantity,
    ...(variant?.variantId ? { variantId: variant.variantId } : {}),
    ...(variant?.variantLabel ? { variantLabel: variant.variantLabel } : {}),
    ...(typeof variant?.unitPrice === 'number' && variant.unitPrice > 0
      ? { unitPrice: variant.unitPrice }
      : {}),
    storeId: shop.id,
    storeName: shop.name,
    storeSlug: shop.slug,
    storeUpiId: shop.upiId,
    storeWhatsapp: shop.phoneWhatsApp,
  };
}

/**
 * Groups unified cart items cleanly by store with per-store subtotals,
 * delivery calculations, and Haversine distances.
 */
export function groupCartByStore(
  cart: CartItem[],
  shops: Shop[],
  customerLocation?: CustomerLocation | null,
  fulfillmentMode: 'home_delivery' | 'self_pickup' | 'dine_in' = 'home_delivery'
): StoreCartGroup[] {
  const shopById = new Map(shops.map((s) => [s.id, s]));
  const buckets = new Map<string, CartItem[]>();

  for (const item of cart) {
    const sid = item.storeId || item.product.shopId;
    const list = buckets.get(sid) || [];
    list.push(item);
    buckets.set(sid, list);
  }

  const groups: StoreCartGroup[] = [];
  for (const [storeId, items] of buckets.entries()) {
    const shop = shopById.get(storeId);
    const first = items[0];
    const subtotal = items.reduce((sum, i) => sum + getCartItemUnitPrice(i) * i.quantity, 0);
    const deliverySettings = shop?.deliverySettings || {
      minOrderAmount: 0,
      freeDeliveryAbove: 499,
      deliveryFeeBelowThreshold: 30,
      homeDeliveryEnabled: true,
      selfPickupEnabled: true,
      dineInEnabled: false,
      estimatedTimeMinutes: 25,
    };
    const distanceKm = shop ? getShopDistanceKm(shop, customerLocation) : null;
    const deliveryCalc = calculateDelivery(subtotal, deliverySettings, fulfillmentMode, distanceKm);
    groups.push({
      storeId,
      storeName: shop?.name || first.storeName || 'Store',
      storeSlug: shop?.slug || first.storeSlug || '',
      storeUpiId: shop?.upiId || first.storeUpiId || '',
      storeWhatsapp: shop?.phoneWhatsApp || first.storeWhatsapp || '',
      shop,
      distanceKm,
      items,
      subtotal,
      deliveryCalc,
      grandTotal: subtotal + deliveryCalc.deliveryFee,
    });
  }

  return groups.sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
    if (a.distanceKm !== null) return -1;
    if (b.distanceKm !== null) return 1;
    return a.storeName.localeCompare(b.storeName);
  });
}

export function isCombinedMultiStoreCart(cart: CartItem[]): boolean {
  const unique = new Set(cart.map((item) => item.storeId || item.product.shopId));
  return unique.size >= 2;
}

const GROUP_ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates a readable, collision-resistant group order ID such as "SO-1082-7K4M".
 */
export function generateGroupOrderId(existingOrderCount: number, nowMs = Date.now()): string {
  const safeCount = Number.isFinite(existingOrderCount)
    ? Math.max(0, Math.floor(existingOrderCount))
    : 0;
  const seq = 1001 + safeCount + (Math.floor(nowMs / 1000) % 900);
  let suffix = '';
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i++) {
      suffix += GROUP_ID_ALPHABET[bytes[i] % GROUP_ID_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 4; i++) {
      suffix += GROUP_ID_ALPHABET[Math.floor(Math.random() * GROUP_ID_ALPHABET.length)];
    }
  }
  return `SO-${seq}-${suffix}`;
}

/**
 * Formats a linked sub-order code such as "SO-1082-A", "SO-1082-B", etc.
 */
export function buildSubOrderCode(groupOrderId: string, index: number): string {
  const letter =
    index >= 0 && index < 26
      ? String.fromCharCode(65 + index)
      : String(index + 1);
  return `${groupOrderId.replace(/^#/, '')}-${letter}`;
}

/**
 * Returns true when a store has a plausibly valid UPI VPA (e.g. "store@okaxis").
 * Rejects blank values, missing "@", empty local/domain parts, or whitespace.
 */
export function isStoreUpiConfigured(upiId?: string | null): boolean {
  const clean = (upiId || '').trim();
  if (!clean || /\s/.test(clean)) return false;
  const parts = clean.split('@');
  return parts.length === 2 && parts[0].length >= 2 && parts[1].length >= 2;
}

export function buildStoreUpiUri(params: {
  upiId: string;
  storeName: string;
  amount: number;
  orderCode: string;
}): string {
  const cleanAmount = Math.max(0, Number(params.amount) || 0).toFixed(2);
  // Keep "@" literal in pa= because several Indian UPI apps fail or display "%40" literally when percent-encoded.
  const safeUpiId = encodeURIComponent(params.upiId.trim()).replace(/%40/gi, '@');
  return `upi://pay?pa=${safeUpiId}&pn=${encodeURIComponent(
    params.storeName
  )}&am=${cleanAmount}&cu=INR&tn=${encodeURIComponent(`Order ${params.orderCode}`)}`;
}

export const TRACKING_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'new', label: 'Order Placed' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'out_for_delivery', label: 'Out for Delivery' },
  { status: 'delivered', label: 'Delivered' },
];

export function getOrderStepperIndex(status: OrderStatus): number {
  switch (status) {
    case 'new':
      return 0;
    case 'preparing':
      return 1;
    case 'out_for_delivery':
      return 2;
    case 'delivered':
      return 3;
    case 'cancelled':
    default:
      return -1;
  }
}

export function groupOrdersByGroupId(orders: Order[]): Array<{
  groupKey: string;
  groupOrderId?: string;
  createdAt: string;
  orders: Order[];
}> {
  const map = new Map<string, Order[]>();
  const sorted = [...orders].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  for (const ord of sorted) {
    const key = ord.groupOrderId ? `grp:${ord.groupOrderId}` : `ord:${ord.id}`;
    const list = map.get(key) || [];
    list.push(ord);
    map.set(key, list);
  }

  return Array.from(map.entries()).map(([groupKey, list]) => ({
    groupKey,
    groupOrderId: list[0]?.groupOrderId,
    createdAt: list[0]?.createdAt || new Date().toISOString(),
    orders: [...list].sort((a, b) => a.orderCode.localeCompare(b.orderCode)),
  }));
}

export function loadSharedCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SHARED_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

export function saveSharedCart(cart: CartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHARED_CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // Ignore storage errors
  }
}

export function loadLastCustomerPhone(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LAST_CUSTOMER_PHONE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLastCustomerPhone(phone: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (phone.trim()) {
      window.localStorage.setItem(LAST_CUSTOMER_PHONE_STORAGE_KEY, phone.trim());
    }
  } catch {
    // Ignore storage errors
  }
}
