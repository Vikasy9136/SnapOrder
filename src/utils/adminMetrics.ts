import type { Campaign, Order, Shop, SubscriptionPlan } from '../types';
import { computeCampaignBillingSummary } from './campaigns';

export const PLAN_MONTHLY_INR: Record<SubscriptionPlan, number> = {
  trial: 0,
  monthly: 499,
  yearly: 399, // effective monthly rate (₹4,788/yr)
};

export interface AdminDailyPoint {
  dateKey: string;
  label: string;
  revenue: number;
  orders: number;
}

export interface AdminStorePerformance {
  shopId: string;
  name: string;
  shortName: string;
  slug: string;
  businessType: Shop['businessType'];
  themeColor: string;
  orders: number;
  revenue: number;
  plan: SubscriptionPlan;
  status: Shop['status'];
}

export interface AdminPlanSlice {
  plan: SubscriptionPlan;
  label: string;
  count: number;
  monthlyValue: number;
}

export interface AdminOverviewMetrics {
  totalStores: number;
  activeStores: number;
  pausedStores: number;
  retailCount: number;
  restaurantCount: number;
  totalOrders: number;
  pendingOrders: number;
  totalGMV: number;
  averageOrderValue: number;
  estimatedMRR: number;
  collectedAdRevenue: number;
  pendingAdRevenue: number;
  activeCampaigns: number;
  dailySeries: AdminDailyPoint[];
  storePerformance: AdminStorePerformance[];
  planBreakdown: AdminPlanSlice[];
}

function toLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toShortLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function computeAdminOverview(
  shops: Shop[],
  orders: Order[],
  campaigns: Campaign[],
  days = 7
): AdminOverviewMetrics {
  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const activeStores = shops.filter((s) => s.status === 'active').length;
  const pausedStores = shops.length - activeStores;
  const retailCount = shops.filter((s) => s.businessType === 'retail').length;
  const restaurantCount = shops.filter((s) => s.businessType === 'restaurant').length;
  const totalOrders = validOrders.length;
  const pendingOrders = validOrders.filter((o) => o.status === 'new' || o.status === 'preparing').length;
  const totalGMV = validOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const averageOrderValue = totalOrders > 0 ? Math.round(totalGMV / totalOrders) : 0;

  const estimatedMRR = shops.reduce(
    (sum, s) => (s.status === 'active' ? sum + PLAN_MONTHLY_INR[s.plan] : sum),
    0
  );

  const campSummary = computeCampaignBillingSummary(campaigns);

  // Build daily series covering last N days anchored to latest order or today
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayMap = new Map<string, { revenue: number; orders: number }>();
  const orderedKeys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(today);
    dt.setDate(today.getDate() - i);
    const key = toLocalDateKey(dt.toISOString());
    orderedKeys.push(key);
    dayMap.set(key, { revenue: 0, orders: 0 });
  }

  for (const o of validOrders) {
    const key = toLocalDateKey(o.createdAt);
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.revenue += o.totalAmount;
      bucket.orders += 1;
    }
  }

  const dailySeries: AdminDailyPoint[] = orderedKeys.map((key) => {
    const b = dayMap.get(key) || { revenue: 0, orders: 0 };
    return {
      dateKey: key,
      label: toShortLabel(key),
      revenue: Math.round(b.revenue),
      orders: b.orders,
    };
  });

  // Per-store revenue & order breakdown
  const statsByShop = new Map<string, { orders: number; revenue: number }>();
  for (const o of validOrders) {
    const cur = statsByShop.get(o.shopId) || { orders: 0, revenue: 0 };
    cur.orders += 1;
    cur.revenue += o.totalAmount;
    statsByShop.set(o.shopId, cur);
  }

  const storePerformance: AdminStorePerformance[] = shops
    .map((s) => {
      const st = statsByShop.get(s.id) || { orders: 0, revenue: 0 };
      return {
        shopId: s.id,
        name: s.name,
        shortName: s.name.length > 18 ? `${s.name.slice(0, 16)}…` : s.name,
        slug: s.slug,
        businessType: s.businessType,
        themeColor: s.themeColor,
        orders: st.orders,
        revenue: Math.round(st.revenue),
        plan: s.plan,
        status: s.status,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const plans: SubscriptionPlan[] = ['yearly', 'monthly', 'trial'];
  const planLabels: Record<SubscriptionPlan, string> = {
    yearly: 'Yearly',
    monthly: 'Monthly',
    trial: 'Trial',
  };
  const planBreakdown: AdminPlanSlice[] = plans.map((plan) => {
    const matching = shops.filter((s) => s.plan === plan);
    const activeMatching = matching.filter((s) => s.status === 'active');
    return {
      plan,
      label: planLabels[plan],
      count: matching.length,
      monthlyValue: activeMatching.length * PLAN_MONTHLY_INR[plan],
    };
  });

  return {
    totalStores: shops.length,
    activeStores,
    pausedStores,
    retailCount,
    restaurantCount,
    totalOrders,
    pendingOrders,
    totalGMV: Math.round(totalGMV),
    averageOrderValue,
    estimatedMRR,
    collectedAdRevenue: campSummary.collectedRevenue,
    pendingAdRevenue: campSummary.pendingRevenue,
    activeCampaigns: campSummary.activeCount,
    dailySeries,
    storePerformance,
    planBreakdown,
  };
}
