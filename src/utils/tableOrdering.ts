import type { Order, Shop } from '../types';

export const MAX_TABLES = 24;
export const MAX_TABLE_LABEL_LENGTH = 16;

/**
 * Sanitizes a raw table number/label from URL query params or owner input.
 * Allows letters, digits, spaces, hyphens, and underscores; strips leading `#`.
 */
export function sanitizeTableNumber(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/^#+/, '')
    .replace(/[^a-zA-Z0-9\s\-_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TABLE_LABEL_LENGTH);
}

/**
 * Determines whether table / dine-in QR ordering is enabled for a shop.
 * Uses explicit `enableTableOrdering` flag when set, otherwise defaults to
 * `true` for restaurants/cafes and `false` for retail shops.
 */
export function resolveEnableTableOrdering(
  shop: Pick<Shop, 'businessType' | 'enableTableOrdering'>
): boolean {
  if (typeof shop.enableTableOrdering === 'boolean') {
    return shop.enableTableOrdering;
  }
  return shop.businessType === 'restaurant';
}

/**
 * Parses comma- or newline-separated custom table labels (e.g. "T1, AC-2, Roof-1").
 * Deduplicates case-insensitively and caps at MAX_TABLES.
 */
export function parseCustomTableLabels(raw: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,\n]+/)) {
    const clean = sanitizeTableNumber(part);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= MAX_TABLES) break;
  }
  return result;
}

export function formatCustomTableLabels(labels?: string[]): string {
  if (!labels || labels.length === 0) return '';
  return labels
    .map((l) => sanitizeTableNumber(l))
    .filter(Boolean)
    .join(', ');
}

/**
 * Returns the active ordered list of table labels for QR generation and checkout selection.
 * Prefers custom labels when provided, otherwise builds numeric labels "1".."N".
 */
export function buildTableList(tableCount: number, customLabels?: string[]): string[] {
  const cleanedCustom = (customLabels || [])
    .map((label) => sanitizeTableNumber(label))
    .filter(Boolean)
    .slice(0, MAX_TABLES);
  if (cleanedCustom.length > 0) {
    return cleanedCustom;
  }
  const count = Math.min(MAX_TABLES, Math.max(0, Math.floor(Number.isFinite(tableCount) ? tableCount : 0)));
  return Array.from({ length: count }, (_, idx) => String(idx + 1));
}

export function formatTableBadgeLabel(tableNumber: string): string {
  const clean = sanitizeTableNumber(tableNumber);
  return clean ? `Table #${clean}` : '';
}

/**
 * Returns true only for dine-in orders carrying a non-empty table number.
 * Ensures Table badges and waiter call widgets never leak onto retail, pickup, or delivery orders.
 */
export function isTableOrder(order: Pick<Order, 'fulfillmentType' | 'tableNumber'>): boolean {
  return order.fulfillmentType === 'dine_in' && Boolean(sanitizeTableNumber(order.tableNumber));
}

export function getTableStorageKey(shopSlug: string): string {
  return `snaporder_table_${(shopSlug || '').trim().toLowerCase()}`;
}

export function getStoredTableNumber(shopSlug: string): string {
  if (!shopSlug || typeof window === 'undefined') return '';
  try {
    return sanitizeTableNumber(window.sessionStorage.getItem(getTableStorageKey(shopSlug)));
  } catch {
    return '';
  }
}

export function setStoredTableNumber(shopSlug: string, tableNumber: string): void {
  if (!shopSlug || typeof window === 'undefined') return;
  const clean = sanitizeTableNumber(tableNumber);
  try {
    if (clean) {
      window.sessionStorage.setItem(getTableStorageKey(shopSlug), clean);
    } else {
      window.sessionStorage.removeItem(getTableStorageKey(shopSlug));
    }
  } catch {
    // Ignore storage errors in private/restricted browsers
  }
}

export function clearStoredTableNumber(shopSlug: string): void {
  if (!shopSlug || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getTableStorageKey(shopSlug));
  } catch {
    // Ignore storage errors
  }
}
