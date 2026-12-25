import type { Product, Shop } from '../types';
import { getExpandedQueryTerms, matchesProductSearch } from './searchSynonyms';

export interface CustomerLocation {
  latitude?: number;
  longitude?: number;
  area?: string;
  city?: string;
  pincode?: string;
  label: string;
  updatedAt: string;
}

export const CUSTOMER_LOCATION_STORAGE_KEY = 'snaporder_customer_location_v1';
export const DEFAULT_DELIVERY_RADIUS_KM = 5;

const EARTH_RADIUS_KM = 6371;

export function hasValidCoords(
  lat?: number | null,
  lng?: number | null
): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Lightweight Haversine formula distance in kilometers (rounded to 1 decimal place).
 * No paid maps API key required.
 */
export function getDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const km = EARTH_RADIUS_KM * c;
  return Math.round(km * 10) / 10;
}

export function formatDistanceLabel(km?: number | null, suffix = 'away'): string {
  if (typeof km !== 'number' || !Number.isFinite(km)) return '';
  const rounded = km < 0.1 ? '0.1' : km.toFixed(1);
  return suffix ? `${rounded} km ${suffix}` : `${rounded} km`;
}

export function getShopDistanceKm(
  shop: Pick<Shop, 'latitude' | 'longitude'>,
  location?: CustomerLocation | null
): number | null {
  if (!location) return null;
  if (
    hasValidCoords(shop.latitude, shop.longitude) &&
    hasValidCoords(location.latitude, location.longitude)
  ) {
    return getDistanceKm(
      location.latitude!,
      location.longitude!,
      shop.latitude!,
      shop.longitude!
    );
  }
  return null;
}

export function doesShopDeliverToLocation(
  shop: Pick<Shop, 'latitude' | 'longitude' | 'deliveryRadiusKm' | 'pincode' | 'area' | 'city'>,
  location?: CustomerLocation | null,
  precomputedDistanceKm?: number | null
): boolean | null {
  if (!location) return null;
  const radius =
    typeof shop.deliveryRadiusKm === 'number' && shop.deliveryRadiusKm > 0
      ? shop.deliveryRadiusKm
      : DEFAULT_DELIVERY_RADIUS_KM;
  const dist =
    precomputedDistanceKm !== undefined
      ? precomputedDistanceKm
      : getShopDistanceKm(shop, location);

  if (dist !== null) {
    return dist <= radius;
  }

  // Soft fallback match by pincode, area, or city text when GPS coordinates aren't set
  const locPin = (location.pincode || '').trim();
  const shopPin = (shop.pincode || '').trim();
  if (locPin && shopPin) {
    return locPin === shopPin;
  }

  const locArea = (location.area || '').trim().toLowerCase();
  const shopArea = (shop.area || '').trim().toLowerCase();
  const shopCity = (shop.city || '').trim().toLowerCase();
  if (locArea && (shopArea.includes(locArea) || shopCity.includes(locArea))) {
    return true;
  }

  return null;
}

export interface ShopWithDistance {
  shop: Shop;
  distanceKm: number | null;
  deliversHere: boolean | null;
}

export function sortShopsByDistance(
  shops: Shop[],
  location?: CustomerLocation | null
): ShopWithDistance[] {
  const enriched = shops.map((shop) => {
    const distanceKm = getShopDistanceKm(shop, location);
    const deliversHere = doesShopDeliverToLocation(shop, location, distanceKm);
    return { shop, distanceKm, deliversHere };
  });

  if (!location) return enriched;

  return enriched.sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }
    if (a.distanceKm !== null) return -1;
    if (b.distanceKm !== null) return 1;
    if (a.deliversHere === true && b.deliversHere !== true) return -1;
    if (b.deliversHere === true && a.deliversHere !== true) return 1;
    return a.shop.name.localeCompare(b.shop.name);
  });
}

/**
 * Normalizes a product name for cross-store similarity matching
 * (strips punctuation, pack-size units like "500g", "1 kg", "1l").
 */
export function normalizeProductName(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/\b\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|ml|l|ltr|pc|pcs|pack|pkt)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface NearbyProductMatch {
  shop: Shop;
  product: Product;
  distanceKm: number | null;
  matchScore: number;
}

/**
 * Finds in-stock matching items from active nearby stores (excluding currentShop).
 */
export function findNearbyMatchingProducts(params: {
  targetProduct?: Pick<Product, 'name' | 'category'>;
  searchQuery?: string;
  currentShopId: string;
  allShops: Shop[];
  allProducts: Product[];
  customerLocation?: CustomerLocation | null;
  maxResults?: number;
}): NearbyProductMatch[] {
  const {
    targetProduct,
    searchQuery,
    currentShopId,
    allShops,
    allProducts,
    customerLocation,
    maxResults = 3,
  } = params;

  const targetNorm = targetProduct ? normalizeProductName(targetProduct.name) : '';
  const queryNorm = searchQuery ? normalizeProductName(searchQuery) : '';
  const lookupNorm = targetNorm || queryNorm;
  const targetCategory = (targetProduct?.category || '').trim().toLowerCase();

  if (!lookupNorm && !targetCategory) return [];

  const lookupTokens = lookupNorm.split(' ').filter((t) => t.length >= 2);
  const activeShopMap = new Map<string, { shop: Shop; distanceKm: number | null }>();
  for (const s of allShops) {
    if (s.id === currentShopId || s.status !== 'active' || !s.isOpen) continue;
    activeShopMap.set(s.id, {
      shop: s,
      distanceKm: getShopDistanceKm(s, customerLocation),
    });
  }

  const bestByShop = new Map<string, NearbyProductMatch>();

  for (const prod of allProducts) {
    if (!prod.inStock) continue;
    const entry = activeShopMap.get(prod.shopId);
    if (!entry) continue;

    const prodNorm = normalizeProductName(prod.name);
    const prodCategory = (prod.category || '').trim().toLowerCase();
    const prodTokens = prodNorm.split(' ').filter((t) => t.length >= 2);
    const expandedQueryTerms = searchQuery ? getExpandedQueryTerms(searchQuery) : [];

    let score = 0;
    if (lookupNorm && prodNorm === lookupNorm) {
      score = 100;
    } else if (
      lookupNorm &&
      (prodNorm.includes(lookupNorm) || lookupNorm.includes(prodNorm)) &&
      Math.min(prodNorm.length, lookupNorm.length) >= 3
    ) {
      score = 80;
    } else if (searchQuery && matchesProductSearch(prod, searchQuery)) {
      score = 72;
    } else if (expandedQueryTerms.length > 0 && expandedQueryTerms.some((t) => t.length >= 2 && prodNorm.includes(t))) {
      score = 62;
    } else if (lookupTokens.length > 0) {
      const overlap = lookupTokens.filter((t) => prodTokens.some((pt) => pt.includes(t) || t.includes(pt))).length;
      if (overlap > 0) {
        score = 40 + Math.round((overlap / lookupTokens.length) * 30);
      }
    }

    if (score === 0 && targetCategory && prodCategory === targetCategory) {
      score = 25;
    }

    if (score === 0) continue;

    const existing = bestByShop.get(prod.shopId);
    if (!existing || score > existing.matchScore || (score === existing.matchScore && prod.price < existing.product.price)) {
      bestByShop.set(prod.shopId, {
        shop: entry.shop,
        product: prod,
        distanceKm: entry.distanceKm,
        matchScore: score,
      });
    }
  }

  return Array.from(bestByShop.values())
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return a.product.price - b.product.price;
    })
    .slice(0, maxResults);
}

export function buildLocationLabel(loc: {
  area?: string;
  city?: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
}): string {
  const parts = [loc.area?.trim(), loc.city?.trim()].filter(Boolean);
  if (parts.length > 0) {
    return loc.pincode?.trim() ? `${parts.join(', ')} (${loc.pincode.trim()})` : parts.join(', ');
  }
  if (loc.pincode?.trim()) return `PIN ${loc.pincode.trim()}`;
  if (hasValidCoords(loc.latitude, loc.longitude)) {
    return `${loc.latitude!.toFixed(3)}, ${loc.longitude!.toFixed(3)}`;
  }
  return 'Saved Location';
}

export function loadCustomerLocation(): CustomerLocation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CUSTOMER_LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomerLocation;
    if (!parsed || typeof parsed !== 'object' || !parsed.label) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCustomerLocation(loc: CustomerLocation): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOMER_LOCATION_STORAGE_KEY, JSON.stringify(loc));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function clearCustomerLocation(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CUSTOMER_LOCATION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isValidIndianPincode(raw?: string | null): boolean {
  if (!raw) return false;
  return /^[1-9]\d{5}$/.test(raw.trim());
}
