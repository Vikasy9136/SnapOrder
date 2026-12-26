import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { QrCodeRecord, QrCodeStatus, Shop } from '../types';
import {
  canModifyQrRecord,
  extractQrCodeFromScan,
  generateRandomQrCode,
  generateRandomQrRecords,
  normalizeQrCode,
  QR_ALREADY_ACTIVE_ERROR,
  QR_BLOCKED_OR_INVALID_ERROR,
} from '../utils/qrInventory';

const LOCAL_QR_KEY = 'snaporder_qr_codes_v1';

type Row = Record<string, unknown>;

function readLocalQrCodes(): QrCodeRecord[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(LOCAL_QR_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QrCodeRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalQrCodes(items: QrCodeRecord[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LOCAL_QR_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function isMissingRelationOrRpc(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('qr_codes') && msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function mapQrRow(row: Row, shopsById?: Map<string, Shop>): QrCodeRecord {
  const rawStatus = String(row.status || 'unassigned');
  const status: QrCodeStatus =
    rawStatus === 'active' || rawStatus === 'blocked' ? rawStatus : 'unassigned';
  const storeId = row.store_id ? String(row.store_id) : null;
  const matchedShop = storeId && shopsById ? shopsById.get(storeId) : undefined;
  return {
    id: String(row.id || ''),
    code: normalizeQrCode(String(row.code || '')),
    storeId,
    storeSlug: matchedShop?.slug || (row.store_slug ? String(row.store_slug) : undefined),
    storeName: matchedShop?.name || (row.store_name ? String(row.store_name) : undefined),
    tableNumber: row.table_number ? String(row.table_number) : null,
    batchName: row.batch_name ? String(row.batch_name) : null,
    status,
    assignedBy: row.assigned_by ? String(row.assigned_by) : null,
    assignedByAgentId: row.assigned_by_agent_id ? String(row.assigned_by_agent_id) : null,
    assignedAt: row.assigned_at ? String(row.assigned_at) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function enrichWithShops(items: QrCodeRecord[], shops: Shop[]): QrCodeRecord[] {
  const map = new Map(shops.map((s) => [s.id, s]));
  return items.map((item) => {
    const shop = item.storeId ? map.get(item.storeId) : undefined;
    return shop ? { ...item, storeSlug: shop.slug, storeName: shop.name } : item;
  });
}

export async function fetchQrCodes(shops: Shop[] = []): Promise<{
  items: QrCodeRecord[];
  migrationMissing: boolean;
}> {
  const local = enrichWithShops(readLocalQrCodes(), shops);
  if (!isSupabaseConfigured || !supabase) {
    return { items: local, migrationMissing: false };
  }

  try {
    const { data, error } = await supabase
      .from('qr_codes')
      .select(
        'id, code, store_id, table_number, batch_name, status, assigned_by, assigned_by_agent_id, assigned_at, created_at, updated_at'
      )
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      if (isMissingRelationOrRpc(error)) {
        return { items: local, migrationMissing: true };
      }
      return { items: local, migrationMissing: false };
    }

    const shopMap = new Map(shops.map((s) => [s.id, s]));
    const mapped = (data || []).map((r) => mapQrRow(r as Row, shopMap));
    writeLocalQrCodes(mapped);
    return { items: mapped, migrationMissing: false };
  } catch {
    return { items: local, migrationMissing: false };
  }
}

export async function bulkGenerateQrCodes(params: {
  quantity: number;
  batchName?: string;
  existingItems: QrCodeRecord[];
  shops?: Shop[];
}): Promise<{
  created: QrCodeRecord[];
  migrationMissing?: boolean;
  mixedCaseMigrationMissing?: boolean;
  error?: string;
}> {
  const shops = params.shops || [];
  const shopMap = new Map(shops.map((s) => [s.id, s]));
  const qty = Math.max(1, Math.min(500, Math.floor(Number(params.quantity) || 1)));
  const cleanBatch = params.batchName?.trim() || null;

  if (isSupabaseConfigured && supabase) {
    try {
      // Collect existing codes to guarantee uniqueness before inserting
      const existingLower = new Set(
        params.existingItems.map((i) => normalizeQrCode(i.code).toLowerCase())
      );

      // Direct insert of cryptographically random 8-char mixed-case codes
      // (ensures no SO- prefix even before the RPC migration is re-run, once table constraint allows mixed case)
      const candidates: Array<{ code: string; batch_name: string | null; status: 'unassigned' }> = [];
      let attempts = 0;
      const maxAttempts = qty * 20;
      while (candidates.length < qty && attempts < maxAttempts) {
        attempts += 1;
        const code = generateRandomQrCode(8);
        const key = code.toLowerCase();
        if (existingLower.has(key)) continue;
        existingLower.add(key);
        candidates.push({ code, batch_name: cleanBatch, status: 'unassigned' });
      }

      const { data: insertData, error: insertError } = await supabase
        .from('qr_codes')
        .insert(candidates)
        .select('*');

      if (!insertError && Array.isArray(insertData) && insertData.length > 0) {
        const created = insertData.map((r) => mapQrRow(r as Row, shopMap));
        const wasUppercased = created.every((c) => c.code === c.code.toUpperCase());
        const merged = [
          ...created,
          ...readLocalQrCodes().filter((x) => !created.some((c) => c.code === x.code)),
        ];
        writeLocalQrCodes(merged);
        return { created, mixedCaseMigrationMissing: wasUppercased && created.length > 0 };
      }

      // If mixed-case constraint/trigger isn't migrated yet, fall back to RPC (which checks migration)
      const insertMsg = String(insertError?.message || '').toLowerCase();
      if (
        insertError &&
        !isMissingRelationOrRpc(insertError) &&
        !insertMsg.includes('qr_codes_code_format_check') &&
        !insertMsg.includes('check constraint')
      ) {
        // Retry via RPC in case Super Admin policy only executes through RPC
        const { data: rpcData, error: rpcError } = await supabase.rpc('bulk_generate_qr_codes', {
          p_prefix: '',
          p_quantity: qty,
          p_batch_name: cleanBatch,
        });
        if (!rpcError && Array.isArray(rpcData)) {
          const created = rpcData.map((r) => mapQrRow(r as Row, shopMap));
          const hasLegacyPrefix = created.some((c) => /^SO-\d+$/i.test(c.code));
          const merged = [
            ...created,
            ...readLocalQrCodes().filter((x) => !created.some((c) => c.code === x.code)),
          ];
          writeLocalQrCodes(merged);
          return { created, mixedCaseMigrationMissing: hasLegacyPrefix };
        }
        return { created: [], error: insertError.message || 'Could not generate QR batch.' };
      }

      if (insertMsg.includes('qr_codes_code_format_check') || insertMsg.includes('check constraint')) {
        return {
          created: [],
          mixedCaseMigrationMissing: true,
          error:
            'Run supabase/migrations/20261225_mixed_case_qr_codes.sql in Supabase SQL Editor to enable 8-character mixed-case QR codes.',
        };
      }
    } catch (err) {
      return {
        created: [],
        error: err instanceof Error ? err.message : 'Could not generate QR batch.',
      };
    }
  }

  // Local preview fallback (or before SQL migration is executed)
  const created = generateRandomQrRecords({
    existingCodes: params.existingItems.map((i) => i.code),
    quantity: qty,
    batchName: cleanBatch || undefined,
  });
  const next = [...created, ...readLocalQrCodes()];
  writeLocalQrCodes(next);
  return {
    created,
    migrationMissing: Boolean(isSupabaseConfigured),
  };
}

export interface ResolveQrResult {
  found: boolean;
  status: 'active' | 'unassigned' | 'blocked' | 'invalid';
  code: string;
  storeSlug?: string;
  storeName?: string;
  tableNumber?: string | null;
}

export async function resolveQrCode(
  rawCode: string,
  shops: Shop[] = []
): Promise<ResolveQrResult> {
  const code = extractQrCodeFromScan(rawCode) || normalizeQrCode(rawCode);
  if (!code) {
    return { found: false, status: 'invalid', code: '' };
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('resolve_qr_code', { p_code: code });
      if (!error && data && typeof data === 'object') {
        const obj = data as Record<string, unknown>;
        const rawStatus = String(obj.status || 'invalid');
        const status: ResolveQrResult['status'] =
          rawStatus === 'active' || rawStatus === 'unassigned' || rawStatus === 'blocked'
            ? rawStatus
            : 'invalid';
        return {
          found: Boolean(obj.found),
          status,
          code: normalizeQrCode(String(obj.code || code)),
          storeSlug: obj.storeSlug ? String(obj.storeSlug) : undefined,
          storeName: obj.storeName ? String(obj.storeName) : undefined,
          tableNumber: obj.tableNumber ? String(obj.tableNumber) : null,
        };
      }
      if (error && !isMissingRelationOrRpc(error)) {
        // Fall through to local cache check only if table is unmigrated
        return { found: false, status: 'invalid', code };
      }
    } catch {
      // fall through to local cache below
    }
  }

  // Local fallback lookup (exact match first, case-insensitive fallback)
  const localItems = readLocalQrCodes();
  const local =
    localItems.find((q) => normalizeQrCode(q.code) === code) ||
    localItems.find((q) => normalizeQrCode(q.code).toLowerCase() === code.toLowerCase());
  if (!local) {
    return { found: false, status: 'invalid', code };
  }
  if (local.status === 'active' && local.storeId) {
    const shop = shops.find((s) => s.id === local.storeId);
    if (shop) {
      return {
        found: true,
        status: 'active',
        code: local.code,
        storeSlug: shop.slug,
        storeName: shop.name,
        tableNumber: local.tableNumber || null,
      };
    }
    return { found: true, status: 'unassigned', code: local.code };
  }
  return {
    found: true,
    status: local.status,
    code: local.code,
    tableNumber: local.tableNumber || null,
  };
}

export async function activatePreprintedQr(params: {
  rawCode: string;
  storeId: string;
  tableNumber?: string | null;
  role: 'admin' | 'reseller';
  actorAgentId?: string | null;
  shops?: Shop[];
}): Promise<{ ok: boolean; qr?: QrCodeRecord; locked?: boolean; error?: string }> {
  const code = extractQrCodeFromScan(params.rawCode) || normalizeQrCode(params.rawCode);
  if (!code) {
    return { ok: false, error: 'Please enter a valid QR code (e.g. aB7k9mQ2).' };
  }

  const shops = params.shops || [];
  const shopMap = new Map(shops.map((s) => [s.id, s]));
  const cleanTable = params.tableNumber?.trim() || null;

  if (isSupabaseConfigured && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session) {
        const { data, error } = await supabase.rpc('activate_preprinted_qr', {
          p_code: code,
          p_store_id: params.storeId,
          p_table_number: cleanTable,
          p_agent_id: params.actorAgentId || null,
        });

        if (!error && data && typeof data === 'object') {
          const res = data as { ok?: boolean; locked?: boolean; error?: string; qr?: Row };
          if (!res.ok || !res.qr) {
            return {
              ok: false,
              locked: Boolean(res.locked),
              error: res.error || QR_ALREADY_ACTIVE_ERROR,
            };
          }
          const mapped = mapQrRow(res.qr, shopMap);
          const list = readLocalQrCodes();
          const next = list.some((i) => i.id === mapped.id || i.code === mapped.code)
            ? list.map((i) => (i.id === mapped.id || i.code === mapped.code ? mapped : i))
            : [mapped, ...list];
          writeLocalQrCodes(next);
          return { ok: true, qr: mapped };
        }

        if (error && !isMissingRelationOrRpc(error)) {
          return {
            ok: false,
            locked: String(error.message || '').toLowerCase().includes('already activated'),
            error: error.message || 'Could not activate QR code.',
          };
        }
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not activate QR code.',
      };
    }
  }

  // Local preview / pre-migration fallback with identical strict one-time lock check
  const list = readLocalQrCodes();
  const existing =
    list.find((i) => normalizeQrCode(i.code) === code) ||
    list.find((i) => normalizeQrCode(i.code).toLowerCase() === code.toLowerCase());
  if (!existing) {
    return {
      ok: false,
      error: `QR code "${code}" not found in inventory. Ask Super Admin to generate it first.`,
    };
  }

  const guard = canModifyQrRecord(existing, params.role);
  if (!guard.allowed) {
    return {
      ok: false,
      locked: existing.status === 'active',
      error:
        existing.status === 'blocked' ? QR_BLOCKED_OR_INVALID_ERROR : guard.reason || QR_ALREADY_ACTIVE_ERROR,
    };
  }

  const shop = shopMap.get(params.storeId);
  const updated: QrCodeRecord = {
    ...existing,
    storeId: params.storeId,
    storeSlug: shop?.slug,
    storeName: shop?.name,
    tableNumber: cleanTable,
    status: 'active',
    assignedByAgentId: params.actorAgentId || existing.assignedByAgentId || null,
    assignedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  writeLocalQrCodes(list.map((i) => (i.id === updated.id ? updated : i)));
  return { ok: true, qr: updated };
}

export async function adminUpdateQrCode(params: {
  record: QrCodeRecord;
  storeId: string | null;
  status: QrCodeStatus;
  tableNumber: string | null;
  shops?: Shop[];
}): Promise<{ ok: boolean; qr?: QrCodeRecord; error?: string }> {
  const shops = params.shops || [];
  const shopMap = new Map(shops.map((s) => [s.id, s]));
  const nextStoreId = params.status === 'unassigned' ? null : params.storeId;
  const nextTable = params.status === 'unassigned' ? null : params.tableNumber?.trim() || null;

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('qr_codes')
        .update({
          store_id: nextStoreId,
          status: params.status,
          table_number: nextTable,
          assigned_at: params.status === 'active' ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', params.record.id)
        .select('*')
        .single();

      if (!error && data) {
        const mapped = mapQrRow(data as Row, shopMap);
        const list = readLocalQrCodes();
        writeLocalQrCodes(list.map((i) => (i.id === mapped.id ? mapped : i)));
        return { ok: true, qr: mapped };
      }

      if (error && !isMissingRelationOrRpc(error)) {
        return { ok: false, error: error.message || 'Could not update QR code.' };
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not update QR code.',
      };
    }
  }

  const shop = nextStoreId ? shopMap.get(nextStoreId) : undefined;
  const updated: QrCodeRecord = {
    ...params.record,
    storeId: nextStoreId,
    storeSlug: shop?.slug,
    storeName: shop?.name,
    tableNumber: nextTable,
    status: params.status,
    assignedAt: params.status === 'active' ? new Date().toISOString() : null,
    updatedAt: new Date().toISOString(),
  };

  const list = readLocalQrCodes();
  writeLocalQrCodes(list.map((i) => (i.id === updated.id ? updated : i)));
  return { ok: true, qr: updated };
}

export async function adminDeleteQrCode(id: string): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured && supabase) {
    try {
      const { error } = await supabase.from('qr_codes').delete().eq('id', id);
      if (error && !isMissingRelationOrRpc(error)) {
        return { ok: false, error: error.message || 'Could not delete QR code.' };
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not delete QR code.',
      };
    }
  }

  const list = readLocalQrCodes().filter((i) => i.id !== id);
  writeLocalQrCodes(list);
  return { ok: true };
}
