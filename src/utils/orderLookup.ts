import type { Order } from '../types';
import { normalizePhone } from './commerce';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Normalizes a customer Order ID lookup string:
 * - trims leading/trailing whitespace
 * - strips one or more leading `#` characters (e.g. "  #SO-1024 " -> "SO-1024")
 */
export function normalizeOrderLookupQuery(raw: string): string {
  return String(raw || '').trim().replace(/^#+/, '').trim();
}

export function isUuidString(value: string): boolean {
  return UUID_RE.test(normalizeOrderLookupQuery(value));
}

/**
 * Client-side order lookup matcher mirroring public.lookup_order_by_code.
 * Matches UUID exactly, or human-readable orderCode/groupOrderId case-insensitively
 * (exact or partial like "1024" -> "SO-1024"), with optional phone filtering.
 */
export function matchesOrderLookup(
  order: Pick<Order, 'id' | 'orderCode' | 'groupOrderId' | 'customerPhone'>,
  rawQuery: string,
  rawPhone?: string
): boolean {
  const query = normalizeOrderLookupQuery(rawQuery);
  const queryLower = query.toLowerCase();
  const phoneDigits = rawPhone ? normalizePhone(rawPhone) : '';
  const hasPhone = phoneDigits.length >= 10;

  if (!query && !hasPhone) return false;

  if (hasPhone) {
    const orderPhone = normalizePhone(order.customerPhone || '');
    if (orderPhone !== phoneDigits) return false;
  }

  if (!query) return true;

  if (isUuidString(query)) {
    return order.id.toLowerCase() === queryLower;
  }

  const orderCode = normalizeOrderLookupQuery(order.orderCode || '').toLowerCase();
  const groupId = normalizeOrderLookupQuery(order.groupOrderId || '').toLowerCase();

  return (
    orderCode === queryLower ||
    groupId === queryLower ||
    orderCode.includes(queryLower) ||
    groupId.includes(queryLower)
  );
}

export function buildOrderNotFoundMessage(query: string): string {
  const clean = String(query || '').trim();
  if (clean) {
    return `No order found for '${clean}'. Please check your Order ID (e.g., #SO-1024) from your receipt or email.`;
  }
  return 'No order found. Please check your Order ID (e.g., #SO-1024) or 10-digit mobile number.';
}
