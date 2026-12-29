import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  Shop,
  TableQrAssignedRole,
  TableQrRecord,
  TableQrStatus,
  TableQrType,
} from '../types';
import {
  extractTableQrCodeFromScan,
  generateTableQrCodeBatch,
  isRestaurantShop,
  isValidTableQrCode,
} from '../utils/tableQr';

const LOCAL_TABLE_QR_KEY = 'duklo_table_qr_codes_v1';

type Row = Record<string, unknown>;

function readLocal(): TableQrRecord[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(LOCAL_TABLE_QR_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TableQrRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(items: TableQrRecord[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LOCAL_TABLE_QR_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function isMissingTableOrRpc(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42883' ||
    (msg.includes('table_qr_codes') && msg.includes('does not exist')) ||
    msg.includes('schema cache')
  );
}

function isUuid(val?: string | null): val is string {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
}

export function mapTableQrRow(row: Row, shopsById?: Map<string, Shop>): TableQrRecord {
  const storeId = row.store_id ? String(row.store_id) : null;
  const shop = storeId && shopsById ? shopsById.get(storeId) : undefined;
  const qrType: TableQrType = row.qr_type === 'custom' ? 'custom' : 'pre_printed';
  const status: TableQrStatus = row.status === 'active' ? 'active' : 'unassigned';
  const rawRole = String(row.assigned_by_role || '');
  const assignedByRole: TableQrAssignedRole | null =
    rawRole === 'admin' || rawRole === 'sales_partner' || rawRole === 'owner' ? rawRole : null;

  return {
    id: String(row.id || ''),
    qrCode: String(row.qr_code || '').trim(),
    storeId,
    storeSlug: shop?.slug || (row.store_slug ? String(row.store_slug) : undefined),
    storeName: shop?.name || (row.store_name ? String(row.store_name) : undefined),
    tableNumber: row.table_number ? String(row.table_number) : null,
    qrType,
    status,
    assignedBy: row.assigned_by ? String(row.assigned_by) : null,
    assignedByRole,
    activatedAt: row.activated_at ? String(row.activated_at) : null,
    currentStatus: row.current_status === 'occupied' ? 'occupied' : 'vacant',
    occupiedSince: row.occupied_since ? String(row.occupied_since) : null,
    assignedWaiterId: row.assigned_waiter_id ? String(row.assigned_waiter_id) : null,
    activeOrderId: row.active_order_id ? String(row.active_order_id) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function enrich(items: TableQrRecord[], shops: Shop[]): TableQrRecord[] {
  const map = new Map(shops.map((s) => [s.id, s]));
  return items.map((item) => {
    const shop = item.storeId ? map.get(item.storeId) : undefined;
    return shop ? { ...item, storeSlug: shop.slug, storeName: shop.name } : item;
  });
}

export async function fetchTableQrCodes(shops: Shop[] = []): Promise<{
  items: TableQrRecord[];
  migrationMissing: boolean;
}> {
  const local = enrich(readLocal(), shops);
  if (!isSupabaseConfigured || !supabase) {
    return { items: local, migrationMissing: false };
  }
  try {
    const { data, error } = await supabase
      .from('table_qr_codes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) {
      if (isMissingTableOrRpc(error)) {
        return { items: local, migrationMissing: true };
      }
      return { items: local, migrationMissing: false };
    }
    const map = new Map(shops.map((s) => [s.id, s]));
    const mapped = (data || []).map((r) => mapTableQrRow(r as Row, map));
    writeLocal(mapped);
    return { items: mapped, migrationMissing: false };
  } catch {
    return { items: local, migrationMissing: false };
  }
}

export async function updateTableSession(params: {
  storeId: string;
  tableId?: string;
  tableNumber?: string;
  currentStatus: 'vacant' | 'occupied';
  occupiedSince?: string | null;
  assignedWaiterId?: string | null;
  activeOrderId?: string | null;
  localTables?: TableQrRecord[];
}): Promise<{ updated: TableQrRecord | null; tables: TableQrRecord[]; mode: 'supabase' | 'local' }> {
  const {
    storeId,
    tableId,
    tableNumber,
    currentStatus,
    occupiedSince,
    assignedWaiterId,
    activeOrderId,
    localTables,
  } = params;

  const baseList = localTables ? [...localTables] : readLocal();
  const normalizedTarget = String(tableNumber || '')
    .trim()
    .toLowerCase()
    .replace(/^table[\s_-]*/i, '');

  const matched = baseList.find((t) => {
    if (tableId && t.id === tableId) return true;
    if (storeId && t.storeId === storeId && normalizedTarget) {
      const key = String(t.tableNumber || '')
        .trim()
        .toLowerCase()
        .replace(/^table[\s_-]*/i, '');
      return key === normalizedTarget;
    }
    return false;
  });

  const nextOccupiedSince =
    currentStatus === 'vacant'
      ? null
      : occupiedSince !== undefined
        ? occupiedSince
        : matched?.occupiedSince || new Date().toISOString();
  const nextWaiterId = currentStatus === 'vacant' ? null : assignedWaiterId ?? null;
  const nextOrderId = currentStatus === 'vacant' ? null : activeOrderId ?? null;

  let mode: 'supabase' | 'local' = 'local';
  let savedRecord: TableQrRecord | null = null;

  if (isSupabaseConfigured && supabase && matched && isUuid(matched.id)) {
    const dbPatch: Record<string, unknown> = {
      current_status: currentStatus,
      occupied_since: nextOccupiedSince,
      assigned_waiter_id: nextWaiterId && isUuid(nextWaiterId) ? nextWaiterId : null,
      active_order_id: nextOrderId && isUuid(nextOrderId) ? nextOrderId : null,
    };
    const { data, error } = await supabase
      .from('table_qr_codes')
      .update(dbPatch)
      .eq('id', matched.id)
      .select('*')
      .single();
    if (!error && data) {
      savedRecord = mapTableQrRow(data as Row);
      mode = 'supabase';
    }
  }

  let nextList: TableQrRecord[];
  if (matched) {
    const updatedItem: TableQrRecord = savedRecord || {
      ...matched,
      currentStatus,
      occupiedSince: nextOccupiedSince,
      assignedWaiterId: nextWaiterId,
      activeOrderId: nextOrderId,
    };
    savedRecord = updatedItem;
    nextList = baseList.map((t) => (t.id === matched.id ? updatedItem : t));
  } else if (storeId && tableNumber) {
    // Ensure a virtual table session record exists locally even before printing physical QRs
    const synthetic: TableQrRecord = {
      id: `local-table-${storeId}-${normalizedTarget || Date.now()}`,
      qrCode: `TBL-${normalizedTarget || '1'}`,
      storeId,
      tableNumber: /^table\b/i.test(tableNumber) ? tableNumber : `Table ${tableNumber}`,
      qrType: 'custom',
      status: 'active',
      currentStatus,
      occupiedSince: nextOccupiedSince,
      assignedWaiterId: nextWaiterId,
      activeOrderId: nextOrderId,
      createdAt: new Date().toISOString(),
    };
    savedRecord = synthetic;
    nextList = [synthetic, ...baseList];
  } else {
    nextList = baseList;
  }

  writeLocal(nextList);
  return { updated: savedRecord, tables: nextList, mode };
}

export async function assignWaiterToTable(params: {
  storeId: string;
  tableId?: string;
  tableNumber?: string;
  waiterId: string | null;
  occupiedSince?: string | null;
  localTables?: TableQrRecord[];
}): Promise<{ updated: TableQrRecord | null; tables: TableQrRecord[]; mode: 'supabase' | 'local' }> {
  return updateTableSession({
    storeId: params.storeId,
    tableId: params.tableId,
    tableNumber: params.tableNumber,
    currentStatus: 'occupied',
    occupiedSince: params.occupiedSince,
    assignedWaiterId: params.waiterId,
    localTables: params.localTables,
  });
}

export async function clearTableSession(params: {
  storeId: string;
  tableId?: string;
  tableNumber?: string;
  localTables?: TableQrRecord[];
}): Promise<{ updated: TableQrRecord | null; tables: TableQrRecord[]; mode: 'supabase' | 'local' }> {
  return updateTableSession({
    storeId: params.storeId,
    tableId: params.tableId,
    tableNumber: params.tableNumber,
    currentStatus: 'vacant',
    occupiedSince: null,
    assignedWaiterId: null,
    activeOrderId: null,
    localTables: params.localTables,
  });
}

export function subscribeToStoreTableSessions(
  storeId: string,
  onChange: (record: TableQrRecord) => void
): () => void {
  if (!isSupabaseConfigured || !supabase || !isUuid(storeId)) {
    return () => {};
  }
  const client = supabase;
  const channel = client
    .channel(`duklo-table-sessions-${storeId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'table_qr_codes',
        filter: `store_id=eq.${storeId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object') {
          onChange(mapTableQrRow(payload.new as Row));
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function bulkGeneratePrePrintedTableQrs(
  count: number,
  existingCodes: string[],
  adminUserId?: string | null
): Promise<{ items: TableQrRecord[]; error?: string; migrationMissing?: boolean }> {
  const codes = generateTableQrCodeBatch(count, existingCodes);
  const now = new Date().toISOString();
  const localRecords: TableQrRecord[] = codes.map((qrCode, idx) => ({
    id: `tqr-${Date.now()}-${idx}`,
    qrCode,
    storeId: null,
    tableNumber: null,
    qrType: 'pre_printed',
    status: 'unassigned',
    assignedBy: adminUserId || null,
    assignedByRole: 'admin',
    activatedAt: null,
    createdAt: now,
  }));

  if (!isSupabaseConfigured || !supabase) {
    const merged = [...localRecords, ...readLocal()];
    writeLocal(merged);
    return { items: localRecords };
  }

  try {
    const rows = codes.map((qr_code) => ({
      qr_code,
      qr_type: 'pre_printed',
      status: 'unassigned',
    }));
    const { data, error } = await supabase
      .from('table_qr_codes')
      .insert(rows)
      .select('*');
    if (error) {
      if (isMissingTableOrRpc(error)) {
        const merged = [...localRecords, ...readLocal()];
        writeLocal(merged);
        return { items: localRecords, migrationMissing: true };
      }
      return { items: [], error: error.message || 'Could not generate pre-printed table QR kit.' };
    }
    const mapped = (data || []).map((r) => mapTableQrRow(r as Row));
    writeLocal([...mapped, ...readLocal().filter((l) => !mapped.some((m) => m.id === l.id))]);
    return { items: mapped };
  } catch (err) {
    return {
      items: [],
      error: err instanceof Error ? err.message : 'Failed to generate pre-printed table QRs.',
    };
  }
}

export async function generateCustomTableQrs(params: {
  shop: Shop;
  tableLabels: string[];
  existingCodes: string[];
  role: TableQrAssignedRole;
  actorUserId?: string | null;
}): Promise<{ items: TableQrRecord[]; error?: string; migrationMissing?: boolean }> {
  if (!isRestaurantShop(params.shop)) {
    return { items: [], error: 'Table QR codes are exclusively for Restaurant / Cafe stores.' };
  }
  const cleanLabels = params.tableLabels.map((t) => t.trim()).filter(Boolean);
  if (cleanLabels.length === 0) {
    return { items: [], error: 'Enter at least one table number or label.' };
  }

  const codes = generateTableQrCodeBatch(cleanLabels.length, params.existingCodes);
  const now = new Date().toISOString();
  const localRecords: TableQrRecord[] = cleanLabels.map((tableNumber, idx) => ({
    id: `tqr-c-${Date.now()}-${idx}`,
    qrCode: codes[idx],
    storeId: params.shop.id,
    storeSlug: params.shop.slug,
    storeName: params.shop.name,
    tableNumber,
    qrType: 'custom',
    status: 'active',
    assignedBy: params.actorUserId || null,
    assignedByRole: params.role,
    activatedAt: now,
    createdAt: now,
  }));

  if (!isSupabaseConfigured || !supabase || !isUuid(params.shop.id)) {
    const merged = [...localRecords, ...readLocal()];
    writeLocal(merged);
    return { items: localRecords };
  }

  try {
    const rows = cleanLabels.map((table_number, idx) => ({
      qr_code: codes[idx],
      store_id: params.shop.id,
      table_number,
      qr_type: 'custom',
      status: 'active',
      assigned_by: isUuid(params.actorUserId) ? params.actorUserId : null,
      assigned_by_role: params.role,
      activated_at: now,
    }));
    const { data, error } = await supabase
      .from('table_qr_codes')
      .insert(rows)
      .select('*');
    if (error) {
      if (isMissingTableOrRpc(error)) {
        const merged = [...localRecords, ...readLocal()];
        writeLocal(merged);
        return { items: localRecords, migrationMissing: true };
      }
      return { items: [], error: error.message || 'Could not save custom table QR records.' };
    }
    const shopMap = new Map([[params.shop.id, params.shop]]);
    const mapped = (data || []).map((r) => mapTableQrRow(r as Row, shopMap));
    writeLocal([...mapped, ...readLocal().filter((l) => !mapped.some((m) => m.id === l.id))]);
    return { items: mapped };
  } catch (err) {
    return {
      items: [],
      error: err instanceof Error ? err.message : 'Failed to create custom table QR codes.',
    };
  }
}

export async function activatePrePrintedTableQr(params: {
  rawCode: string;
  shop: Shop;
  tableNumber: string;
  role: 'admin' | 'sales_partner';
  actorUserId?: string | null;
}): Promise<{ ok: boolean; record?: TableQrRecord; error?: string; locked?: boolean }> {
  const code = extractTableQrCodeFromScan(params.rawCode);
  const tableNumber = params.tableNumber.trim();
  if (!isValidTableQrCode(code)) {
    return { ok: false, error: 'Please scan a valid 8-character Table QR code.' };
  }
  if (!isRestaurantShop(params.shop)) {
    return { ok: false, error: 'Table QR codes can only be linked to Restaurant / Cafe stores.' };
  }
  if (!tableNumber) {
    return { ok: false, error: 'Enter a table number (e.g., Table 1, T-04, AC-2).' };
  }

  const activateLocal = (): { ok: boolean; record?: TableQrRecord; error?: string; locked?: boolean } => {
    const all = readLocal();
    const match = all.find((q) => q.qrCode === code);
    if (!match) {
      return {
        ok: false,
        error: `Table QR "${code}" not found in inventory. Ask Super Admin to generate the Pre-Printed Table QR Kit first.`,
      };
    }
    if (match.qrType !== 'pre_printed') {
      return { ok: false, error: 'This is a custom table QR, not a pre-printed blank standee.' };
    }
    if (match.status === 'active' && params.role !== 'admin') {
      return {
        ok: false,
        locked: true,
        error: 'This Table QR is already activated and locked. Only Super Admin can reassign it.',
      };
    }
    const updated: TableQrRecord = {
      ...match,
      storeId: params.shop.id,
      storeSlug: params.shop.slug,
      storeName: params.shop.name,
      tableNumber,
      status: 'active',
      assignedBy: params.actorUserId || match.assignedBy || null,
      assignedByRole: params.role,
      activatedAt: new Date().toISOString(),
    };
    writeLocal(all.map((q) => (q.id === match.id ? updated : q)));
    return { ok: true, record: updated };
  };

  if (!isSupabaseConfigured || !supabase || !isUuid(params.shop.id)) {
    return activateLocal();
  }

  try {
    const { data, error } = await supabase.rpc('activate_preprinted_table_qr', {
      p_code: code,
      p_store_id: params.shop.id,
      p_table_number: tableNumber,
    });
    if (error) {
      if (isMissingTableOrRpc(error)) return activateLocal();
      return { ok: false, error: error.message || 'Activation failed.' };
    }
    const res = (data || {}) as {
      ok?: boolean;
      locked?: boolean;
      error?: string;
      record?: Row;
      store_slug?: string;
      store_name?: string;
    };
    if (!res.ok || !res.record) {
      return {
        ok: false,
        locked: Boolean(res.locked),
        error: res.error || 'Could not activate Table QR code.',
      };
    }
    const mapped = mapTableQrRow(
      { ...res.record, store_slug: res.store_slug || params.shop.slug, store_name: res.store_name || params.shop.name },
      new Map([[params.shop.id, params.shop]])
    );
    const local = readLocal().filter((l) => l.id !== mapped.id && l.qrCode !== mapped.qrCode);
    writeLocal([mapped, ...local]);
    return { ok: true, record: mapped };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Activation request failed.',
    };
  }
}

export async function adminUpdateTableQr(params: {
  record: TableQrRecord;
  storeId: string | null;
  tableNumber: string | null;
  status: TableQrStatus;
  shops: Shop[];
}): Promise<{ ok: boolean; record?: TableQrRecord; error?: string }> {
  const shop = params.storeId ? params.shops.find((s) => s.id === params.storeId) : undefined;
  const cleanTable = params.tableNumber ? params.tableNumber.trim() : null;
  const updatedLocal: TableQrRecord = {
    ...params.record,
    storeId: params.storeId,
    storeSlug: shop?.slug,
    storeName: shop?.name,
    tableNumber: cleanTable,
    status: params.status,
    activatedAt: params.status === 'active' ? params.record.activatedAt || new Date().toISOString() : null,
  };

  if (!isSupabaseConfigured || !supabase || !isUuid(params.record.id)) {
    writeLocal(readLocal().map((q) => (q.id === params.record.id ? updatedLocal : q)));
    return { ok: true, record: updatedLocal };
  }

  try {
    const { data, error } = await supabase
      .from('table_qr_codes')
      .update({
        store_id: params.storeId,
        table_number: cleanTable,
        status: params.status,
        activated_at: updatedLocal.activatedAt,
      })
      .eq('id', params.record.id)
      .select('*')
      .single();
    if (error) {
      if (isMissingTableOrRpc(error)) {
        writeLocal(readLocal().map((q) => (q.id === params.record.id ? updatedLocal : q)));
        return { ok: true, record: updatedLocal };
      }
      return { ok: false, error: error.message || 'Could not update table QR record.' };
    }
    const mapped = mapTableQrRow(data as Row, new Map(params.shops.map((s) => [s.id, s])));
    writeLocal(readLocal().map((q) => (q.id === mapped.id ? mapped : q)));
    return { ok: true, record: mapped };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Update failed.' };
  }
}

export async function adminDeleteTableQr(recordId: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !isUuid(recordId)) {
    writeLocal(readLocal().filter((q) => q.id !== recordId));
    return { ok: true };
  }
  try {
    const { error } = await supabase.from('table_qr_codes').delete().eq('id', recordId);
    if (error && !isMissingTableOrRpc(error)) {
      return { ok: false, error: error.message || 'Could not delete table QR.' };
    }
    writeLocal(readLocal().filter((q) => q.id !== recordId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Delete failed.' };
  }
}

export interface ResolveTableQrResult {
  found: boolean;
  qrCode: string;
  qrType?: TableQrType;
  status?: TableQrStatus;
  storeId?: string | null;
  storeSlug?: string;
  storeName?: string;
  tableNumber?: string | null;
}

export async function resolveTableQrCode(
  rawCode: string,
  shops: Shop[] = []
): Promise<ResolveTableQrResult> {
  const code = extractTableQrCodeFromScan(rawCode);
  if (!code || !isValidTableQrCode(code)) {
    return { found: false, qrCode: code };
  }

  const checkLocal = (): ResolveTableQrResult => {
    const match = readLocal().find((q) => q.qrCode === code);
    if (!match) return { found: false, qrCode: code };
    const shop = match.storeId ? shops.find((s) => s.id === match.storeId) : undefined;
    return {
      found: true,
      qrCode: match.qrCode,
      qrType: match.qrType,
      status: match.status,
      storeId: match.storeId,
      storeSlug: shop?.slug || match.storeSlug,
      storeName: shop?.name || match.storeName,
      tableNumber: match.tableNumber,
    };
  };

  if (!isSupabaseConfigured || !supabase) {
    return checkLocal();
  }

  try {
    const { data, error } = await supabase.rpc('resolve_table_qr_redirect', { p_code: code });
    if (error) {
      return isMissingTableOrRpc(error) ? checkLocal() : { found: false, qrCode: code };
    }
    const res = (data || {}) as Record<string, unknown>;
    if (!res.found) return { found: false, qrCode: code };
    const storeId = res.store_id ? String(res.store_id) : null;
    const shop = storeId ? shops.find((s) => s.id === storeId) : undefined;
    return {
      found: true,
      qrCode: String(res.qr_code || code),
      qrType: res.qr_type === 'custom' ? 'custom' : 'pre_printed',
      status: res.status === 'active' ? 'active' : 'unassigned',
      storeId,
      storeSlug: res.store_slug ? String(res.store_slug) : shop?.slug,
      storeName: res.store_name ? String(res.store_name) : shop?.name,
      tableNumber: res.table_number ? String(res.table_number) : null,
    };
  } catch {
    return checkLocal();
  }
}
