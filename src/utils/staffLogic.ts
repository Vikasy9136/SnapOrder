import type {
  Order,
  Shop,
  StaffRole,
  StoreStaff,
  SubscriptionPlanRecord,
  WaiterRequest,
} from '../types';
import { normalizePhone } from './commerce';
import { findShopPlan } from './subscriptions';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  chef: 'Chef (Kitchen)',
  waiter: 'Waiter',
  captain: 'Captain',
  cashier: 'Cashier',
  manager: 'Manager',
};

export const WAITER_QUICK_REQUESTS = [
  { id: 'water', emoji: '💧', label: 'Water' },
  { id: 'tissue', emoji: '🧻', label: 'Tissue / Napkin' },
  { id: 'cutlery', emoji: '🍽️', label: 'Extra Plate / Spoon' },
  { id: 'clean', emoji: '🧹', label: 'Clean Table' },
  { id: 'bill', emoji: '🧾', label: 'Bring Bill' },
  { id: 'help', emoji: '🙋', label: 'Need Help' },
] as const;

export const PREP_TIME_OPTIONS = [5, 10, 15, 20, 30] as const;

export function resolvePlanMaxStaff(plan?: SubscriptionPlanRecord | null): number {
  if (!plan) return 1;
  if (typeof plan.maxStaff === 'number' && Number.isFinite(plan.maxStaff) && plan.maxStaff >= 1) {
    return Math.floor(plan.maxStaff);
  }
  if (plan.billingCycle === 'trial' || plan.priceInr <= 0) return 1;
  const lowerName = (plan.name || '').toLowerCase();
  if (lowerName.includes('pro')) return 20;
  if (lowerName.includes('growth')) return 5;
  return plan.billingCycle === 'yearly' ? 20 : 5;
}

export function getStoreStaffQuota(
  shop: Shop,
  plans: SubscriptionPlanRecord[],
  staffList: StoreStaff[]
): {
  activeCount: number;
  maxAllowed: number;
  planName: string;
  canAddMore: boolean;
  isAtLimit: boolean;
} {
  const activePlan = findShopPlan(shop, plans);
  const maxAllowed = resolvePlanMaxStaff(activePlan);
  const activeCount = staffList.filter((s) => s.storeId === shop.id && s.isActive).length;
  const planName =
    activePlan?.name ||
    (shop.plan === 'trial' ? 'Free Trial' : shop.plan === 'yearly' ? 'Growth Yearly' : 'Pro Monthly');
  return {
    activeCount,
    maxAllowed,
    planName,
    canAddMore: activeCount < maxAllowed,
    isAtLimit: activeCount >= maxAllowed,
  };
}

export function validateStaffPin(raw: string): { valid: boolean; normalized: string; error?: string } {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!/^\d{4,6}$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'PIN must be 4 to 6 digits (numbers only).',
    };
  }
  return { valid: true, normalized: cleaned };
}

export function generateStaffPin(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
    return String(1000 + (arr[0] % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function matchStaffCredentials(
  staffList: StoreStaff[],
  storeId: string,
  identifier: string,
  pin: string
): StoreStaff | null {
  const cleanId = identifier.trim().toLowerCase();
  const cleanPhone = normalizePhone(identifier);
  const cleanPin = pin.trim();
  if (!cleanId || !/^\d{4,6}$/.test(cleanPin)) return null;

  return (
    staffList.find((member) => {
      if (member.storeId !== storeId || !member.isActive) return false;
      if (member.pinCode !== cleanPin) return false;
      const emailMatch = member.email && member.email.trim().toLowerCase() === cleanId;
      const phoneMatch =
        cleanPhone.length >= 10 && member.phone && normalizePhone(member.phone) === cleanPhone;
      const nameMatch = member.name.trim().toLowerCase() === cleanId;
      return Boolean(emailMatch || phoneMatch || nameMatch);
    }) || null
  );
}

export function getStaffLandingView(role: StaffRole): 'chef_kds' | 'waiter_panel' | 'dashboard' {
  if (role === 'chef') return 'chef_kds';
  if (role === 'waiter') return 'waiter_panel';
  return 'dashboard';
}

export function formatWaiterQueueCode(queuePosition?: number): string {
  if (!queuePosition || queuePosition < 1) return '#W-01';
  return `#W-${String(Math.floor(queuePosition)).padStart(2, '0')}`;
}

export function computeNextWaiterQueuePosition(requests: WaiterRequest[], storeId: string): number {
  const active = requests.filter(
    (r) => r.storeId === storeId && (r.status === 'pending' || r.status === 'accepted')
  );
  const maxPos = active.reduce((max, r) => Math.max(max, r.queuePosition || 0), 0);
  return Math.max(maxPos, active.length) + 1;
}

export function getWaiterQueuePositionForRequest(
  requests: WaiterRequest[],
  target: WaiterRequest
): number {
  const pendingSorted = requests
    .filter((r) => r.storeId === target.storeId && r.status === 'pending')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const idx = pendingSorted.findIndex((r) => r.id === target.id);
  return idx >= 0 ? idx + 1 : target.queuePosition || 1;
}

export function estimateWaiterEtaMins(pendingPosition: number): number {
  return Math.max(1, Math.min(20, Math.round(pendingPosition * 2)));
}

export function sortWaiterRequestsFifo(requests: WaiterRequest[]): WaiterRequest[] {
  const rank: Record<WaiterRequest['status'], number> = {
    pending: 0,
    accepted: 1,
    completed: 2,
    cancelled: 3,
  };
  return [...requests].sort((a, b) => {
    const rDiff = rank[a.status] - rank[b.status];
    if (rDiff !== 0) return rDiff;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

/**
 * Recalculates live estimated wait times across all active kitchen queue orders
 * using the Chef's per-order prep time adjustments plus busy mode buffer:
 *   ordersAhead * avgPrepMins + busyModeBuffer
 */
export function recalculateQueueEtas(
  orders: Order[],
  shopId: string,
  basePrepMins: number = 15,
  busyModeExtraMins: number = 0
): Map<string, number> {
  const safeBase = Math.max(5, Math.floor(basePrepMins || 15));
  const safeBusy = Math.max(0, Math.floor(busyModeExtraMins || 0));

  const active = orders
    .filter((o) => o.shopId === shopId && (o.status === 'new' || o.status === 'preparing'))
    .sort((a, b) => {
      if (a.queuePosition && b.queuePosition && a.queuePosition !== b.queuePosition) {
        return a.queuePosition - b.queuePosition;
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

  const etaMap = new Map<string, number>();
  if (active.length === 0) return etaMap;

  const avgPrepMins = Math.max(
    5,
    Math.round(
      active.reduce((sum, o) => sum + (o.prepTimeMins && o.prepTimeMins > 0 ? o.prepTimeMins : safeBase), 0) /
        active.length
    )
  );

  active.forEach((order, index) => {
    const ownPrep = order.prepTimeMins && order.prepTimeMins > 0 ? order.prepTimeMins : safeBase;
    const eta = Math.max(5, ownPrep + index * avgPrepMins + safeBusy);
    etaMap.set(order.id, eta);
  });

  return etaMap;
}

export function formatElapsedTime(createdAtIso: string, nowMs: number = Date.now()): string {
  const createdMs = new Date(createdAtIso).getTime();
  if (Number.isNaN(createdMs)) return '0m';
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

/* ---------------- Local Fallback Persistence (when Supabase isn't migrated) ---------------- */

const STAFF_KEY = 'snaporder_store_staff_v1';
const WAITER_REQ_KEY = 'snaporder_waiter_requests_v1';
const STAFF_SESSION_KEY = 'snaporder_staff_session_v1';

export function loadLocalStaff(storeId?: string): StoreStaff[] {
  try {
    const raw = localStorage.getItem(STAFF_KEY);
    const list: StoreStaff[] = raw ? JSON.parse(raw) : [];
    return storeId ? list.filter((s) => s.storeId === storeId) : list;
  } catch {
    return [];
  }
}

export function saveLocalStaff(staffList: StoreStaff[]): void {
  try {
    localStorage.setItem(STAFF_KEY, JSON.stringify(staffList));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalWaiterRequests(storeId?: string): WaiterRequest[] {
  try {
    const raw = localStorage.getItem(WAITER_REQ_KEY);
    const list: WaiterRequest[] = raw ? JSON.parse(raw) : [];
    return storeId ? list.filter((r) => r.storeId === storeId) : list;
  } catch {
    return [];
  }
}

export function saveLocalWaiterRequests(requests: WaiterRequest[]): void {
  try {
    localStorage.setItem(WAITER_REQ_KEY, JSON.stringify(requests));
  } catch {
    // ignore storage errors
  }
}

export function loadStaffSession(storeId: string): StoreStaff | null {
  try {
    const raw = sessionStorage.getItem(STAFF_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoreStaff;
    return parsed && parsed.storeId === storeId ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStaffSession(member: StoreStaff | null): void {
  try {
    if (!member) {
      sessionStorage.removeItem(STAFF_SESSION_KEY);
    } else {
      sessionStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(member));
    }
  } catch {
    // ignore storage errors
  }
}
