import type { AuthUser, QrCodeRecord, Shop } from '../types';

export type AdminStoreQuickFilter = 'all' | 'active' | 'no_qr' | 'restaurant' | 'kirana';

export type StoreCategoryBadge = 'Kirana' | 'Restaurant' | 'Cafe';

export type StoreDisplayStatusKey = 'active' | 'inactive' | 'pending' | 'banned' | 'rejected';

export interface StoreDisplayStatus {
  key: StoreDisplayStatusKey;
  label: string;
}

/**
 * Derives a clear human-friendly store category label for Admin Store cards.
 */
export function getStoreCategoryBadgeLabel(shop: Pick<Shop, 'businessType' | 'name' | 'tagline'>): StoreCategoryBadge {
  const text = `${shop.name || ''} ${shop.tagline || ''}`.toLowerCase();
  if (/\b(cafe|café|coffee|espresso|roastery|chai|tea house|bistro)\b/.test(text)) {
    return 'Cafe';
  }
  if (shop.businessType === 'restaurant') {
    return 'Restaurant';
  }
  return 'Kirana';
}

/**
 * Returns the unified live display status for a store card.
 */
export function getStoreDisplayStatus(
  shop: Pick<Shop, 'isBanned' | 'approvalStatus' | 'status'>
): StoreDisplayStatus {
  if (shop.isBanned) return { key: 'banned', label: 'Banned' };
  if (shop.approvalStatus === 'pending_approval') return { key: 'pending', label: 'Pending' };
  if (shop.approvalStatus === 'rejected') return { key: 'rejected', label: 'Rejected' };
  if (shop.status === 'active') return { key: 'active', label: 'Active' };
  return { key: 'inactive', label: 'Inactive' };
}

/**
 * Indexes active linked QR codes by storeId so store cards display assigned QR IDs instantly.
 */
export function buildActiveQrByStoreMap(qrCodes: QrCodeRecord[]): Map<string, QrCodeRecord[]> {
  const map = new Map<string, QrCodeRecord[]>();
  for (const qr of qrCodes) {
    if (qr.status !== 'active' || !qr.storeId) continue;
    const list = map.get(qr.storeId) || [];
    list.push(qr);
    map.set(qr.storeId, list);
  }
  return map;
}

/**
 * Formats a concise subscription summary for each Admin Store card.
 */
export function formatStoreSubscriptionSummary(
  shop: Pick<Shop, 'plan' | 'planExpiresAt'>,
  nowMs: number = Date.now()
): { label: string; isExpired: boolean } {
  const planName =
    shop.plan === 'yearly' ? 'Yearly' : shop.plan === 'monthly' ? 'Monthly' : 'Trial';

  if (!shop.planExpiresAt) {
    return { label: planName, isExpired: false };
  }
  const expiresMs = Date.parse(shop.planExpiresAt);
  if (Number.isNaN(expiresMs)) {
    return { label: planName, isExpired: false };
  }
  const daysLeft = Math.ceil((expiresMs - nowMs) / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) {
    return { label: `${planName} · Expired`, isExpired: true };
  }
  if (daysLeft <= 7) {
    return { label: `${planName} · ${daysLeft}d left`, isExpired: false };
  }
  return { label: `${planName} · Active`, isExpired: false };
}

/**
 * Filters Admin Store cards by quick filter chip and live search query
 * (matching store name, phone, slug, owner name/email, city/address, or linked QR code ID).
 */
export function filterAdminStoreCards(
  shops: Shop[],
  opts: {
    query: string;
    filter: AdminStoreQuickFilter;
    activeQrByStore: Map<string, QrCodeRecord[]>;
    ownerBySlug?: Map<string, AuthUser>;
  }
): Shop[] {
  const q = opts.query.trim().toLowerCase();

  return shops.filter((shop) => {
    const linkedQrs = opts.activeQrByStore.get(shop.id) || [];
    const status = getStoreDisplayStatus(shop);

    if (opts.filter === 'active' && status.key !== 'active') return false;
    if (opts.filter === 'no_qr' && linkedQrs.length > 0) return false;
    if (opts.filter === 'restaurant' && shop.businessType !== 'restaurant') return false;
    if (opts.filter === 'kirana' && shop.businessType !== 'retail') return false;

    if (!q) return true;

    const owner = opts.ownerBySlug?.get(shop.slug);
    const haystack = [
      shop.name,
      shop.slug,
      shop.phoneWhatsApp || '',
      shop.ownerPhone || '',
      shop.ownerEmail || '',
      owner?.name || '',
      owner?.email || '',
      shop.city || '',
      shop.area || '',
      shop.address || '',
      ...linkedQrs.map((qr) => qr.code),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

/**
 * Builds a concise city/address summary string for a store card.
 */
export function formatStoreLocationSummary(shop: Pick<Shop, 'area' | 'city' | 'address'>): string {
  const area = (shop.area || '').trim();
  const city = (shop.city || '').trim();
  if (area && city) return `${area}, ${city}`;
  if (city) return city;
  if (area) return area;
  return (shop.address || '').trim() || 'Address not set';
}
