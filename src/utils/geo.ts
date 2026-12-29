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
  shop: Pick<Shop, 'latitude' | 'longitude' | 'deliveryRadiusKm' | 'pincode' | 'area' | 'city'> &
    Partial<Pick<Shop, 'address'>>,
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

  // Soft fallback match by pincode, area, city, or address text when GPS coordinates aren't set
  const locPin = (location.pincode || '').trim();
  const shopPin = (shop.pincode || '').trim();
  if (locPin && shopPin) {
    return locPin === shopPin;
  }

  const locTerms = [location.area, location.city, location.label]
    .map((v) => (v || '').trim().toLowerCase())
    .flatMap((v) => v.split(/[,/|-]+/).map((part) => part.trim()))
    .filter((v) => v.length >= 3 && !v.startsWith('pin ') && v !== 'current location' && v !== 'saved location');

  const shopHaystack = [shop.area, shop.city, shop.address]
    .map((v) => (v || '').trim().toLowerCase())
    .filter(Boolean)
    .join(' ');

  if (locTerms.length > 0 && shopHaystack) {
    for (const term of locTerms) {
      if (shopHaystack.includes(term)) {
        return true;
      }
    }
    const shopArea = (shop.area || '').trim().toLowerCase();
    const shopCity = (shop.city || '').trim().toLowerCase();
    for (const term of locTerms) {
      if ((shopArea.length >= 3 && term.includes(shopArea)) || (shopCity.length >= 3 && term.includes(shopCity))) {
        return true;
      }
    }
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

export interface RadiusBucketResult<T extends ShopWithDistance = ShopWithDistance> {
  matched: T[];
  outsideRadius: T[];
  unlocated: T[];
}

/**
 * Splits distance-enriched stores into radius matches, beyond-radius stores,
 * and stores that haven't configured GPS coordinates or matching area text yet.
 */
export function filterShopsByLocationRadius<T extends ShopWithDistance>(
  entries: T[],
  radiusKm: number | 'all',
  location?: CustomerLocation | null
): RadiusBucketResult<T> {
  if (radiusKm === 'all' || !location) {
    return { matched: entries, outsideRadius: [], unlocated: [] };
  }

  const matched: T[] = [];
  const outsideRadius: T[] = [];
  const unlocated: T[] = [];

  for (const entry of entries) {
    if (entry.distanceKm !== null) {
      if (entry.distanceKm <= radiusKm) {
        matched.push(entry);
      } else {
        outsideRadius.push(entry);
      }
    } else if (entry.deliversHere === true) {
      matched.push(entry);
    } else {
      unlocated.push(entry);
    }
  }

  return { matched, outsideRadius, unlocated };
}

/**
 * Builds a clean, safe Google Maps URL from coordinates or an address fallback.
 */
export function buildGoogleMapsUrl(
  lat?: number,
  lng?: number,
  fallbackAddress?: string
): string | null {
  if (hasValidCoords(lat, lng)) {
    return `https://www.google.com/maps?q=${encodeURIComponent(`${lat!.toFixed(6)},${lng!.toFixed(6)}`)}`;
  }
  const cleanAddr = (fallbackAddress || '').trim();
  if (cleanAddr) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddr)}`;
  }
  return null;
}

/**
 * Formats browser Geolocation API errors into clear, helpful messages.
 */
export function formatGeolocationError(err?: { code?: number; message?: string } | null): string {
  if (!err) return 'Could not detect location. Please try again or enter address manually.';
  if (err.code === 1) {
    return 'Location permission denied. Please allow location access in your browser settings and tap Re-detect Location.';
  }
  if (err.code === 2) {
    return 'GPS signal unavailable. Move near a window or outdoors and try again, or enter the address manually.';
  }
  if (err.code === 3) {
    return 'Location detection timed out due to a weak GPS signal. Please try again or enter the address manually.';
  }
  return err.message || 'Could not detect location. Please enter the address manually.';
}

export interface ReverseGeocodeResult {
  fullAddress?: string;
  area?: string;
  city?: string;
  pincode?: string;
}

/**
 * Pure parser turning a Nominatim reverse-geocode JSON response into editable store address fields.
 */
export function parseNominatimReversePayload(data: {
  display_name?: string;
  address?: Record<string, string | undefined>;
} | null | undefined): ReverseGeocodeResult | null {
  const addr = data?.address;
  if (!addr && !data?.display_name) return null;

  const streetParts = [
    addr?.house_number,
    addr?.building,
    addr?.shop || addr?.amenity,
    addr?.road,
    addr?.neighbourhood || addr?.quarter,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);

  const dedupedStreet: string[] = [];
  for (const part of streetParts) {
    if (!dedupedStreet.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      dedupedStreet.push(part);
    }
  }

  const area =
    addr?.suburb ||
    addr?.neighbourhood ||
    addr?.quarter ||
    addr?.residential ||
    addr?.village ||
    addr?.town ||
    addr?.road;
  const city = addr?.city || addr?.town || addr?.state_district || addr?.county;
  const rawPin = (addr?.postcode || '').replace(/\D/g, '').slice(0, 6);

  const fullAddress =
    dedupedStreet.join(', ') ||
    (data?.display_name || '')
      .split(',')
      .slice(0, 3)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ') ||
    undefined;

  return {
    fullAddress,
    area: area || undefined,
    city: city && city !== area ? city : city || undefined,
    pincode: isValidIndianPincode(rawPin) ? rawPin : undefined,
  };
}

/**
 * Free zero-key OpenStreetMap Nominatim reverse lookup to turn GPS coords into
 * Full Address, Area/Locality, City, and Pincode. Fails cleanly with null if offline/rate-limited.
 */
export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult | null> {
  if (!hasValidCoords(lat, lng) || typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}&addressdetails=1`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };
    return parseNominatimReversePayload(data);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface DetectLocationResult {
  ok: boolean;
  latitude?: number;
  longitude?: number;
  fullAddress?: string;
  area?: string;
  city?: string;
  pincode?: string;
  geocodeFailed?: boolean;
  error?: string;
}

/**
 * Captures high-accuracy GPS coordinates via browser Geolocation API and reverse-geocodes
 * them via OpenStreetMap Nominatim into editable store address fields.
 */
export function detectAndReverseGeocodeLocation(): Promise<DetectLocationResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        ok: false,
        error: 'GPS location is not supported on this browser. Please enter the address manually.',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        void reverseGeocodeCoords(lat, lng).then((geo) => {
          resolve({
            ok: true,
            latitude: lat,
            longitude: lng,
            fullAddress: geo?.fullAddress,
            area: geo?.area,
            city: geo?.city,
            pincode: geo?.pincode,
            geocodeFailed: !geo,
          });
        });
      },
      (err) => {
        resolve({
          ok: false,
          error: formatGeolocationError(err),
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

/**
 * Free zero-key OpenStreetMap Nominatim forward lookup for manual Area/City/Pincode inputs.
 * Resolves real lat/lng so distance chips (Within 2/5/10/25 km) work even without browser GPS.
 */
export async function geocodeLocationQuery(params: {
  area?: string;
  city?: string;
  pincode?: string;
}): Promise<{ latitude: number; longitude: number; area?: string; city?: string; pincode?: string } | null> {
  const parts = [params.area?.trim(), params.city?.trim(), params.pincode?.trim(), 'India'].filter(Boolean);
  if (parts.length <= 1 || typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const q = parts.join(', ');
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&addressdetails=1&q=${encodeURIComponent(q)}`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      lat?: string;
      lon?: string;
      address?: Record<string, string | undefined>;
    }>;
    const first = rows?.[0];
    if (!first) return null;
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (!hasValidCoords(lat, lng)) return null;
    const addr = first.address || {};
    const rawPin = (addr.postcode || params.pincode || '').replace(/\D/g, '').slice(0, 6);
    return {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      area: params.area?.trim() || addr.suburb || addr.neighbourhood || addr.town || undefined,
      city: params.city?.trim() || addr.city || addr.state_district || addr.county || undefined,
      pincode: isValidIndianPincode(rawPin) ? rawPin : undefined,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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

/**
 * Builds a Google Maps turn-by-turn navigation deep link in two-wheeler mode.
 * Prefers exact GPS coordinates when both lat & lng are valid; falls back to text address.
 */
export function buildGoogleMapsNavigationUrl(params: {
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
}): string | null {
  if (hasValidCoords(params.lat, params.lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${params.lat},${params.lng}&travelmode=two-wheeler`;
  }
  const cleanAddress = (params.address || '').trim();
  if (!cleanAddress) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cleanAddress)}&travelmode=two-wheeler`;
}

