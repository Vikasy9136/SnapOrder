import type { BannerPlacement, OfferTemplate, Order, StoreBanner } from '../types';

export interface TopSellingItem {
  key: string;
  name: string;
  unit: string;
  quantitySold: number;
  revenue: number;
}

export interface DailySalesPoint {
  dateKey: string; // YYYY-MM-DD (local/IST)
  label: string;   // e.g. "24 Dec"
  revenue: number;
  orders: number;
}

export interface StorePerformanceSummary {
  totalRevenue: number;
  totalOrders: number;
  cancelledOrders: number;
  avgOrderValue: number;
  topItems: TopSellingItem[];
  dailyTrend7d: DailySalesPoint[];
}

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toShortLabel(date: Date): string {
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/**
 * Pure read-only store performance aggregation for the Super Admin Manage view.
 * Excludes cancelled orders from revenue and top-selling item totals.
 */
export function computeStorePerformance(
  orders: Order[],
  nowMs: number = Date.now()
): StorePerformanceSummary {
  let totalRevenue = 0;
  let validOrders = 0;
  let cancelledOrders = 0;

  const itemMap = new Map<string, TopSellingItem>();

  // Prepare last 7 calendar days (oldest -> newest)
  const dailyMap = new Map<string, DailySalesPoint>();
  const dailyTrend7d: DailySalesPoint[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const dt = new Date(nowMs - i * 24 * 60 * 60 * 1000);
    const key = toDayKey(dt);
    const point: DailySalesPoint = {
      dateKey: key,
      label: toShortLabel(dt),
      revenue: 0,
      orders: 0,
    };
    dailyMap.set(key, point);
    dailyTrend7d.push(point);
  }

  for (const order of orders) {
    if (order.status === 'cancelled') {
      cancelledOrders += 1;
      continue;
    }
    const amt = Number.isFinite(order.totalAmount) ? Math.max(0, order.totalAmount) : 0;
    totalRevenue += amt;
    validOrders += 1;

    const createdMs = Date.parse(order.createdAt);
    if (Number.isFinite(createdMs)) {
      const point = dailyMap.get(toDayKey(new Date(createdMs)));
      if (point) {
        point.revenue += amt;
        point.orders += 1;
      }
    }

    for (const item of order.items || []) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (qty <= 0) continue;
      const lineRev = Math.max(0, Number(item.price) || 0) * qty;
      const mapKey = (item.productId || item.name).trim().toLowerCase();
      const existing = itemMap.get(mapKey);
      if (existing) {
        existing.quantitySold += qty;
        existing.revenue += lineRev;
      } else {
        itemMap.set(mapKey, {
          key: mapKey,
          name: item.name,
          unit: item.unit || '',
          quantitySold: qty,
          revenue: lineRev,
        });
      }
    }
  }

  const topItems = Array.from(itemMap.values())
    .sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue)
    .slice(0, 6);

  return {
    totalRevenue: Math.round(totalRevenue),
    totalOrders: validOrders,
    cancelledOrders,
    avgOrderValue: validOrders > 0 ? Math.round(totalRevenue / validOrders) : 0,
    topItems,
    dailyTrend7d: dailyTrend7d.map((d) => ({ ...d, revenue: Math.round(d.revenue) })),
  };
}

export function isOfferCurrentlyValid(
  offer: Pick<OfferTemplate, 'isActive' | 'expiresAt'>,
  nowMs: number = Date.now()
): boolean {
  if (!offer.isActive) return false;
  if (!offer.expiresAt) return true;
  const expMs = Date.parse(offer.expiresAt);
  if (!Number.isFinite(expMs)) return true;
  return expMs >= nowMs;
}

export function formatOfferBadge(
  offer: Pick<OfferTemplate, 'discountType' | 'discountValue' | 'discountPercent'>
): string {
  if (offer.discountType === 'flat') {
    const val = Math.round(Number(offer.discountValue ?? offer.discountPercent) || 0);
    return val > 0 ? `FLAT ₹${val} OFF` : 'SPECIAL OFFER';
  }
  const pct = Math.round(Number(offer.discountValue ?? offer.discountPercent) || 0);
  return pct > 0 ? `${pct}% OFF` : 'SPECIAL OFFER';
}

export function filterActiveBanners(
  banners: StoreBanner[] | undefined,
  placement?: BannerPlacement
): StoreBanner[] {
  if (!Array.isArray(banners) || banners.length === 0) return [];
  return banners
    .filter((b) => b.isActive && (!placement || b.placement === placement))
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function isSafeBannerLink(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
