import type { QrCodeRecord, QrCodeStatus } from '../types';

export const QR_ALREADY_ACTIVE_ERROR =
  'This QR code is already activated. Only Super Admin can modify it.';
export const QR_BLOCKED_OR_INVALID_ERROR = 'This QR code is deactivated or invalid.';

/**
 * Unambiguous mixed-case alphanumeric alphabet (56 chars).
 * Excludes visually ambiguous characters: 0, O, o, l, 1, I.
 */
export const QR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export const QR_CODE_DEFAULT_LENGTH = 8;

/**
 * Normalizes a QR prefix (kept for backward compatibility with legacy tools).
 */
export function normalizeQrPrefix(raw?: string | null): string {
  const cleaned = (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned.length >= 2 ? cleaned : 'SO';
}

/**
 * Normalizes a QR short code while PRESERVING mixed case (e.g. " aB7k9mQ2 " -> "aB7k9mQ2").
 * Legacy hyphenated codes like "SO-0001" continue to work seamlessly.
 */
export function normalizeQrCode(raw?: string | null): string {
  return (raw || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function isValidQrShortCode(code: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9-]{2,31}$/.test(normalizeQrCode(code));
}

/**
 * Checks whether a code matches the modern random 8-char mixed-case unambiguous format
 * (no prefix, no ambiguous chars 0, O, o, l, 1, I).
 */
export function isRandomAlphanumericQrCode(code: string, length = QR_CODE_DEFAULT_LENGTH): boolean {
  const clean = normalizeQrCode(code);
  if (clean.length !== length) return false;
  for (const ch of clean) {
    if (!QR_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

/**
 * Generates a cryptographically secure random mixed-case alphanumeric QR code
 * using rejection sampling for uniform distribution (zero modulo bias).
 */
export function generateRandomQrCode(
  length = QR_CODE_DEFAULT_LENGTH,
  alphabet = QR_CODE_ALPHABET
): string {
  const targetLen = Math.max(6, Math.min(16, Math.floor(Number(length) || QR_CODE_DEFAULT_LENGTH)));
  const alphaLen = alphabet.length;
  const maxUnbiased = Math.floor(256 / alphaLen) * alphaLen; // 224 for 56 chars

  let out = '';
  const buffer = new Uint8Array(Math.max(16, targetLen * 2));

  while (out.length < targetLen) {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(buffer);
    } else {
      throw new Error('Cryptographically secure random generator is unavailable.');
    }
    for (let i = 0; i < buffer.length && out.length < targetLen; i += 1) {
      const byte = buffer[i];
      if (byte < maxUnbiased) {
        out += alphabet[byte % alphaLen];
      }
    }
  }

  return out;
}

/**
 * Extracts a case-preserving QR code from either a bare code ("aB7k9mQ2" or "SO-0001")
 * or a scanned URL ("https://snaporder.ai.studio/q/aB7k9mQ2").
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
 * Builds the canonical scannable URL pointing to `/q/:code`, preserving exact mixed case.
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
 * Generates unique random mixed-case alphanumeric QR records (no "SO-" prefix),
 * guaranteeing zero collisions against existing codes (case-insensitive check).
 */
export function generateRandomQrRecords(params: {
  existingCodes: string[];
  quantity: number;
  batchName?: string;
  length?: number;
  nowIso?: string;
  codeGenerator?: () => string;
}): QrCodeRecord[] {
  const qty = Math.max(1, Math.min(500, Math.floor(Number(params.quantity) || 1)));
  const length = params.length ?? QR_CODE_DEFAULT_LENGTH;
  const batchName = params.batchName?.trim() || null;
  const nowIso = params.nowIso || new Date().toISOString();
  const nextCode = params.codeGenerator || (() => generateRandomQrCode(length));

  const existingLowerSet = new Set(params.existingCodes.map((c) => normalizeQrCode(c).toLowerCase()));
  const created: QrCodeRecord[] = [];
  const maxAttempts = qty * 25;
  let attempts = 0;

  while (created.length < qty && attempts < maxAttempts) {
    attempts += 1;
    const code = normalizeQrCode(nextCode());
    if (!code || !isValidQrShortCode(code)) continue;
    const key = code.toLowerCase();
    if (existingLowerSet.has(key)) continue;
    existingLowerSet.add(key);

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

/**
 * Legacy helper retained only for backward compatibility with older imports.
 */
export function generateSequentialQrRecords(params: {
  existingCodes: string[];
  prefix?: string;
  quantity: number;
  batchName?: string;
  nowIso?: string;
}): QrCodeRecord[] {
  return generateRandomQrRecords({
    existingCodes: params.existingCodes,
    quantity: params.quantity,
    batchName: params.batchName,
    nowIso: params.nowIso,
  });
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

export interface QrLinkableShop {
  id: string;
  name: string;
  slug: string;
  city?: string | null;
  ownerEmail?: string | null;
}

/**
 * Searches stores for the Admin "Link QR to Store" picker by name, slug, city, or owner email.
 */
export function filterShopsForQrLink<T extends QrLinkableShop>(
  shops: T[],
  query: string
): T[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return shops;
  return shops.filter((shop) => {
    const hay = [shop.name, shop.slug, shop.city || '', shop.ownerEmail || '']
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Returns a clean human-readable label for who linked a QR code (Admin vs Reseller).
 */
export function describeQrAssignment(
  record: Pick<QrCodeRecord, 'status' | 'assignedRole' | 'assignedByAgentId' | 'assignedBy'>
): 'Admin' | 'Reseller' | null {
  if (record.status !== 'active') return null;
  if (record.assignedRole === 'admin') return 'Admin';
  if (record.assignedRole === 'reseller') return 'Reseller';
  if (record.assignedByAgentId) return 'Reseller';
  if (record.assignedBy) return 'Admin';
  return null;
}

