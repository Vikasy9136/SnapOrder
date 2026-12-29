import type { Order, StoreStaff, TableQrRecord } from '../types';

export interface TableBillSummary {
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  paymentStatus: 'paid' | 'pending' | 'mixed' | 'unbilled';
  itemCount: number;
}

/**
 * Normalizes a table label/number so "Table 4", "table-4", and "4" match identically.
 */
export function normalizeTableKey(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^table[\s_-]*/i, '')
    .replace(/\s+/g, '');
  return cleaned;
}

/**
 * Formats table display label consistently (e.g. "4" -> "Table 4").
 */
export function formatTableDisplayLabel(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'Table';
  if (/^table\b/i.test(trimmed)) return trimmed;
  return `Table ${trimmed}`;
}

/**
 * Counts how many occupied tables are currently assigned to a given waiter.
 */
export function countAssignedOccupiedTables(
  waiterId: string,
  tables: Pick<TableQrRecord, 'assignedWaiterId' | 'currentStatus'>[]
): number {
  if (!waiterId) return 0;
  return tables.filter(
    (t) => t.currentStatus === 'occupied' && t.assignedWaiterId === waiterId
  ).length;
}

/**
 * Smart Fair Auto-Assignment for Restaurant Dine-In Table QR Orders:
 * 1. Filters strictly to same storeId, role === 'waiter', isActive === true, isOnDuty !== false.
 * 2. Finds FREE waiters (0 active occupied tables).
 * 3. Picks fairly by oldest lastAssignedAt (random tie-breaker among equal / never-assigned waiters).
 * 4. Rush Fallback: returns null if all on-duty waiters are busy (never blocks order placement).
 */
export function pickFairWaiter(params: {
  storeId: string;
  staff: StoreStaff[];
  tables: Pick<TableQrRecord, 'storeId' | 'assignedWaiterId' | 'currentStatus'>[];
  randomFn?: () => number;
}): StoreStaff | null {
  const { storeId, staff, tables, randomFn = Math.random } = params;
  if (!storeId) return null;

  const storeTables = tables.filter((t) => !t.storeId || t.storeId === storeId);
  const eligible = staff.filter(
    (member) =>
      member.storeId === storeId &&
      member.role === 'waiter' &&
      member.isActive &&
      member.isOnDuty !== false
  );

  if (eligible.length === 0) return null;

  const freeWaiters = eligible.filter(
    (waiter) => countAssignedOccupiedTables(waiter.id, storeTables) === 0
  );

  if (freeWaiters.length === 0) {
    // Rush fallback: all on-duty waiters are currently busy
    return null;
  }

  // Sort by oldest lastAssignedAt first (never assigned = 0)
  const withTimestamp = freeWaiters.map((w) => ({
    waiter: w,
    ts: w.lastAssignedAt ? Date.parse(w.lastAssignedAt) || 0 : 0,
  }));
  const minTs = Math.min(...withTimestamp.map((x) => x.ts));
  const topCandidates = withTimestamp
    .filter((x) => x.ts === minTs)
    .map((x) => x.waiter);

  if (topCandidates.length === 1) return topCandidates[0];
  const rawIdx = Math.floor(randomFn() * topCandidates.length);
  const safeIdx = Math.min(Math.max(rawIdx, 0), topCandidates.length - 1);
  return topCandidates[safeIdx];
}

/**
 * Formats table occupancy duration from ISO timestamp (e.g. "<1m", "24m", "1h 12m").
 */
export function formatTableDuration(occupiedSince?: string | null, nowMs: number = Date.now()): string {
  if (!occupiedSince) return '0m';
  const startMs = Date.parse(occupiedSince);
  if (!Number.isFinite(startMs)) return '0m';
  const diffMins = Math.floor(Math.max(0, nowMs - startMs) / 60000);
  if (diffMins < 1) return '<1m';
  if (diffMins < 60) return `${diffMins}m`;
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/**
 * Filters dine-in orders belonging to a specific table since the table became occupied
 * (or all non-cancelled active orders if no occupiedSince is provided).
 */
export function getActiveOrdersForTable(params: {
  tableNumber: string;
  orders: Order[];
  occupiedSince?: string | null;
}): Order[] {
  const key = normalizeTableKey(params.tableNumber);
  if (!key) return [];
  const sinceMs = params.occupiedSince ? Date.parse(params.occupiedSince) - 5 * 60 * 1000 : 0;

  return params.orders
    .filter((o) => {
      if (o.fulfillmentType !== 'dine_in' && !o.tableNumber) return false;
      if (o.status === 'cancelled') return false;
      if (normalizeTableKey(o.tableNumber) !== key) return false;
      if (sinceMs > 0) {
        const createdMs = Date.parse(o.createdAt);
        if (Number.isFinite(createdMs) && createdMs < sinceMs) return false;
      }
      return true;
    })
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export function computeTableBillSummary(tableOrders: Order[]): TableBillSummary {
  if (tableOrders.length === 0) {
    return {
      subtotal: 0,
      deliveryFee: 0,
      discount: 0,
      total: 0,
      paymentStatus: 'unbilled',
      itemCount: 0,
    };
  }
  let subtotal = 0;
  let deliveryFee = 0;
  let discount = 0;
  let total = 0;
  let itemCount = 0;
  let paidCount = 0;

  for (const o of tableOrders) {
    subtotal += Number(o.subtotal || 0);
    deliveryFee += Number(o.deliveryFee || 0);
    discount += Number(o.discountAmount || 0) + Number(o.loyaltyDiscount || 0);
    total += Number(o.totalAmount || 0);
    for (const item of o.items || []) {
      itemCount += Number(item.quantity || 0);
    }
    if (o.paymentStatus === 'paid') paidCount += 1;
  }

  const paymentStatus: TableBillSummary['paymentStatus'] =
    paidCount === tableOrders.length ? 'paid' : paidCount > 0 ? 'mixed' : 'pending';

  return {
    subtotal: Math.round(subtotal),
    deliveryFee: Math.round(deliveryFee),
    discount: Math.round(discount),
    total: Math.round(total),
    paymentStatus,
    itemCount,
  };
}

/**
 * Returns only the tables currently assigned to a specific waiter.
 */
export function getWaiterAssignedTables(
  waiterId: string,
  tables: TableQrRecord[]
): TableQrRecord[] {
  if (!waiterId) return [];
  return tables.filter(
    (t) => t.currentStatus === 'occupied' && t.assignedWaiterId === waiterId
  );
}
