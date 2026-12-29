import type { Shop, TableQrAssignedRole, TableQrRecord, TableQrStatus, TableQrType } from '../types';

const MIXED_CASE_ALPHANUM = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
export const TABLE_QR_CODE_LENGTH = 8;

/**
 * Generates a unique random 8-character mixed-case alphanumeric ID (no prefix).
 * Excludes easily confused glyphs (0, O, 1, l, I) for crisp physical standee reading.
 */
export function generateTableQrCode(existing: Set<string> = new Set()): string {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    let out = '';
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(TABLE_QR_CODE_LENGTH);
      crypto.getRandomValues(buf);
      for (let i = 0; i < TABLE_QR_CODE_LENGTH; i += 1) {
        out += MIXED_CASE_ALPHANUM[buf[i] % MIXED_CASE_ALPHANUM.length];
      }
    } else {
      for (let i = 0; i < TABLE_QR_CODE_LENGTH; i += 1) {
        out += MIXED_CASE_ALPHANUM[Math.floor(Math.random() * MIXED_CASE_ALPHANUM.length)];
      }
    }
    if (!existing.has(out)) {
      return out;
    }
  }
  throw new Error('Could not generate a unique 8-character table QR code.');
}

export function generateTableQrCodeBatch(count: number, existingCodes: string[] = []): string[] {
  const safeCount = Math.min(200, Math.max(1, Math.floor(Number(count) || 1)));
  const seen = new Set(existingCodes.map((c) => c.trim()));
  const batch: string[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const code = generateTableQrCode(seen);
    seen.add(code);
    batch.push(code);
  }
  return batch;
}

export function isValidTableQrCode(raw: string): boolean {
  return /^[A-Za-z0-9]{8}$/.test((raw || '').trim());
}

/**
 * Extracts a case-sensitive 8-char table QR code from either raw text or a `/q/<code>` URL.
 */
export function extractTableQrCodeFromScan(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  const qMatch = /\/q\/([A-Za-z0-9]{8})(?:[/?#]|$)/.exec(trimmed);
  if (qMatch?.[1]) return qMatch[1];

  const compact = trimmed.replace(/\s+/g, '');
  if (/^[A-Za-z0-9]{8}$/.test(compact)) return compact;

  return trimmed;
}

export function isRestaurantShop(shop?: Pick<Shop, 'businessType'> | null): boolean {
  return shop?.businessType === 'restaurant';
}

export function filterRestaurantStores(shops: Shop[]): Shop[] {
  return shops.filter((s) => isRestaurantShop(s));
}

export function buildTableQrRedirectUrl(qrCode: string, baseUrl?: string): string {
  const fallback =
    typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.ai.studio';
  const origin = (baseUrl || fallback).trim().replace(/\/+$/, '');
  return `${origin}/q/${encodeURIComponent(qrCode.trim())}`;
}

export function buildDirectTableOrderUrl(
  shopSlug: string,
  tableNumber: string,
  baseUrl?: string
): string {
  const fallback =
    typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.ai.studio';
  const origin = (baseUrl || fallback).trim().replace(/\/+$/, '');
  return `${origin}/${encodeURIComponent(shopSlug.trim().toLowerCase())}?table=${encodeURIComponent(tableNumber.trim())}`;
}

/**
 * Parses comma-separated custom labels (e.g. "Table 1, T-04, AC-2") OR generates
 * sequential labels ("Table 1" .. "Table N") when custom input is empty.
 */
export function parseTableLabelsInput(customRaw: string, sequentialCount: number): string[] {
  const custom = (customRaw || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 60);

  if (custom.length > 0) {
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const label of custom) {
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(label.slice(0, 24));
    }
    return deduped;
  }

  const safeN = Math.min(60, Math.max(1, Math.floor(Number(sequentialCount) || 1)));
  return Array.from({ length: safeN }, (_, i) => `Table ${i + 1}`);
}

/* ---------------- Strict Role-Based Permissions Matrix ---------------- */

export function canGeneratePrePrintedTableQr(role: TableQrAssignedRole): boolean {
  return role === 'admin';
}

export function canActivatePrePrintedTableQr(role: TableQrAssignedRole): boolean {
  return role === 'admin' || role === 'sales_partner';
}

export function canGenerateCustomTableQr(role: TableQrAssignedRole): boolean {
  return role === 'admin' || role === 'sales_partner' || role === 'owner';
}

export function canModifyOrDeleteTableQr(role: TableQrAssignedRole): boolean {
  return role === 'admin';
}

export function filterTableQrRecords(
  records: TableQrRecord[],
  options: {
    qrType?: 'all' | TableQrType;
    status?: 'all' | TableQrStatus;
    storeId?: string;
    search?: string;
  }
): TableQrRecord[] {
  const q = (options.search || '').trim().toLowerCase();
  return records.filter((item) => {
    if (options.qrType && options.qrType !== 'all' && item.qrType !== options.qrType) {
      return false;
    }
    if (options.status && options.status !== 'all' && item.status !== options.status) {
      return false;
    }
    if (options.storeId && item.storeId !== options.storeId) {
      return false;
    }
    if (!q) return true;
    const hay = [
      item.qrCode,
      item.storeName || '',
      item.storeSlug || '',
      item.tableNumber || '',
      item.qrType,
      item.assignedByRole || '',
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

export function buildTableQrFilename(parts: string[]): string {
  const safe = parts
    .map((p) =>
      String(p || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
    )
    .filter(Boolean)
    .join('-');
  return `duklo-table-qr-${safe || 'sheet'}.pdf`;
}
