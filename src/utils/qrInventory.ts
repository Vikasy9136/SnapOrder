import type { QrCodeRecord, QrCodeStatus } from '../types';

export const QR_ALREADY_ACTIVE_ERROR =
  'This QR code is already activated. Only Super Admin can modify it.';
export const QR_BLOCKED_OR_INVALID_ERROR = 'This QR code is deactivated or invalid.';

/**
 * Normalizes a QR prefix (A-Z0-9, uppercase, 2..8 chars, default 'SO').
 */
export function normalizeQrPrefix(raw?: string | null): string {
  const cleaned = (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned.length >= 2 ? cleaned : 'SO';
}

/**
 * Normalizes a short QR code like "so 0001" -> "SO-0001".
 */
export function normalizeQrCode(raw?: string | null): string {
  return (raw || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function isValidQrShortCode(code: string): boolean {
  return /^[A-Z0-9][A-Z0-9-]{2,31}$/.test(normalizeQrCode(code));
}

/**
 * Extracts a normalized short QR code from either a raw code ("SO-0001")
 * or a scanned SnapOrder URL ("https://snaporder.ai.studio/q/SO-0001").
 */
export function extractQrCodeFromScan(rawText: string): string | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  // Try URL extraction for `/q/:code`
  const urlMatch = trimmed.match(/\/q\/([A-Za-z0-9-]{3,32})/i);
  if (urlMatch?.[1]) {
    const code = normalizeQrCode(urlMatch[1]);
    return isValidQrShortCode(code) ? code : null;
  }

  // Otherwise accept only clean short codes (no arbitrary prose or punctuation)
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{2,31}$/.test(trimmed)) {
    return null;
  }
  const direct = normalizeQrCode(trimmed);
  return isValidQrShortCode(direct) ? direct : null;
}

/**
 * Builds the canonical scannable URL pointing to `/q/:code`.
 */
export function buildQrRedirectUrl(code: string, siteBaseUrl?: string): string {
  const cleanCode = normalizeQrCode(code);
  let base = (siteBaseUrl || '').trim().replace(/\/+$/, '');
  if (!base && typeof window !== 'undefined' && window.location?.origin) {
    base = window.location.origin;
  }
  if (!base) {
    base = 'https://snaporder.ai.studio';
  }
  return `${base}/q/${encodeURIComponent(cleanCode)}`;
}

/**
 * Builds the final customer storefront route path once an active QR is resolved.
 */
export function buildQrTargetStorePath(
  storeSlug: string,
  tableNumber?: string | null
): string {
  const slug = encodeURIComponent(storeSlug.trim().toLowerCase());
  const table = (tableNumber || '').trim();
  return table ? `/${slug}?table=${encodeURIComponent(table)}` : `/${slug}`;
}

/**
 * Generates sequential globally unique QR codes (e.g., SO-0001, SO-0002, ...)
 * skipping any existing codes with the same prefix.
 */
export function generateSequentialQrRecords(params: {
  existingCodes: string[];
  prefix?: string;
  quantity: number;
  batchName?: string;
  nowIso?: string;
}): QrCodeRecord[] {
  const prefix = normalizeQrPrefix(params.prefix);
  const qty = Math.max(1, Math.min(500, Math.floor(Number(params.quantity) || 1)));
  const batchName = params.batchName?.trim() || null;
  const nowIso = params.nowIso || new Date().toISOString();

  const existingSet = new Set(params.existingCodes.map((c) => normalizeQrCode(c)));
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  let maxNum = 0;

  for (const code of existingSet) {
    const match = code.match(pattern);
    if (match?.[1]) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }

  const created: QrCodeRecord[] = [];
  let cursor = maxNum;
  while (created.length < qty) {
    cursor += 1;
    const padded = String(cursor).padStart(4, '0');
    const code = `${prefix}-${padded}`;
    if (existingSet.has(code)) continue;
    existingSet.add(code);
    created.push({
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `qr-${Date.now()}-${created.length}`,
      code,
      storeId: null,
      tableNumber: null,
      batchName,
      status: 'unassigned',
      assignedBy: null,
      assignedByAgentId: null,
      assignedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return created;
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  // Neutralize spreadsheet formula injection when opened in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates CSV for printing vendors with columns: code,url,status,batch_name
 */
export function buildQrCsvContent(items: QrCodeRecord[], siteBaseUrl?: string): string {
  const lines = ['code,url,status,batch_name'];
  for (const item of items) {
    const url = buildQrRedirectUrl(item.code, siteBaseUrl);
    lines.push(
      [
        escapeCsvCell(item.code),
        escapeCsvCell(url),
        escapeCsvCell(item.status),
        escapeCsvCell(item.batchName || ''),
      ].join(',')
    );
  }
  return lines.join('\n');
}

export interface QrFilterOptions {
  status?: 'all' | QrCodeStatus;
  batch?: string;
  query?: string;
}

/**
 * Filters QR inventory records by status, batch, and search text.
 */
export function filterQrCodes(items: QrCodeRecord[], opts: QrFilterOptions): QrCodeRecord[] {
  const status = opts.status || 'all';
  const batch = (opts.batch || '').trim();
  const q = (opts.query || '').trim().toLowerCase();

  return items.filter((item) => {
    if (status !== 'all' && item.status !== status) return false;
    if (batch && batch !== 'all' && (item.batchName || '') !== batch) return false;
    if (q) {
      const hay = [
        item.code,
        item.batchName || '',
        item.storeName || '',
        item.storeSlug || '',
        item.tableNumber || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Checks whether a caller role is allowed to mutate an existing QR record.
 */
export function canModifyQrRecord(
  record: Pick<QrCodeRecord, 'status'>,
  role: 'admin' | 'reseller'
): { allowed: boolean; reason?: string } {
  if (role === 'admin') return { allowed: true };
  if (record.status === 'active') {
    return { allowed: false, reason: QR_ALREADY_ACTIVE_ERROR };
  }
  if (record.status === 'blocked') {
    return { allowed: false, reason: QR_BLOCKED_OR_INVALID_ERROR };
  }
  return { allowed: true };
}
