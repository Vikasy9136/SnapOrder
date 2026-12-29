import { createClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { mapOrderRow } from './api';
import { updateTableSession } from './tableQrService';
import type {
  FulfillmentType,
  Order,
  StoreStaff,
  TableQrRecord,
  WaiterRequest,
  WaiterRequestStatus,
} from '../types';
import { pickFairWaiter } from '../utils/waiterAssignment';
import {
  computeNextWaiterQueuePosition,
  loadLocalStaff,
  loadLocalWaiterRequests,
  saveLocalStaff,
  saveLocalWaiterRequests,
} from '../utils/staffLogic';

type Row = Record<string, unknown>;

function isUuid(value?: string): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function isMissingTableOrColumn(msg?: string): boolean {
  if (!msg) return false;
  return /store_staff|waiter_requests|prep_time_mins|kot_printed|does not exist|schema cache|42P01|PGRST/i.test(
    msg
  );
}

export function mapStaffRow(row: Row): StoreStaff {
  const rawRole = String(row.role || 'waiter');
  const role: StoreStaff['role'] =
    rawRole === 'chef' ||
    rawRole === 'waiter' ||
    rawRole === 'captain' ||
    rawRole === 'cashier' ||
    rawRole === 'manager'
      ? rawRole
      : 'waiter';
  return {
    id: String(row.id || ''),
    storeId: String(row.store_id || ''),
    authUserId: row.auth_user_id ? String(row.auth_user_id) : null,
    name: String(row.name || ''),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    role,
    pinCode: String(row.pin_code || ''),
    isOnDuty: typeof row.is_on_duty === 'boolean' ? row.is_on_duty : true,
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    lastAssignedAt: row.last_assigned_at ? String(row.last_assigned_at) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapWaiterRequestRow(row: Row): WaiterRequest {
  const rawStatus = String(row.status || 'pending');
  const status: WaiterRequestStatus =
    rawStatus === 'accepted' || rawStatus === 'completed' || rawStatus === 'cancelled'
      ? rawStatus
      : 'pending';
  const items = Array.isArray(row.request_items)
    ? row.request_items.map((x) => String(x)).filter(Boolean)
    : [];
  return {
    id: String(row.id || ''),
    storeId: String(row.store_id || ''),
    tableNumber: String(row.table_number || ''),
    requestItems: items,
    customNote: String(row.custom_note || ''),
    status,
    queuePosition: Math.max(1, Math.floor(Number(row.queue_position) || 1)),
    assignedStaffId: row.assigned_staff_id ? String(row.assigned_staff_id) : undefined,
    assignedStaffName: row.assigned_staff_name ? String(row.assigned_staff_name) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    acceptedAt: row.accepted_at ? String(row.accepted_at) : undefined,
    completedAt: row.completed_at ? String(row.completed_at) : undefined,
  };
}

/* -------------------- Store Staff CRUD -------------------- */

export async function fetchStoreStaff(storeId: string): Promise<StoreStaff[]> {
  if (!storeId) return [];
  if (!isSupabaseConfigured || !supabase || !isUuid(storeId)) {
    return loadLocalStaff(storeId);
  }
  const { data, error } = await supabase
    .from('restaurant_staff')
    .select('id, store_id, auth_user_id, name, email, phone, role, pin_code, is_on_duty, is_active, last_assigned_at, created_at')
    .eq('store_id', storeId)
    .order('created_at', { ascending: true });

  if (!error && data) {
    const mapped = (data || []).map((r) => mapStaffRow(r as Row));
    const others = loadLocalStaff().filter((s) => s.storeId !== storeId);
    saveLocalStaff([...others, ...mapped]);
    return mapped;
  }

  // Graceful fallback to legacy store_staff table before migration is applied
  const legacy = await supabase
    .from('store_staff')
    .select('id, store_id, name, email, phone, role, pin_code, is_active, created_at')
    .eq('store_id', storeId)
    .order('created_at', { ascending: true });

  if (legacy.error) {
    if (isMissingTableOrColumn(legacy.error.message)) {
      return loadLocalStaff(storeId);
    }
    throw new Error(legacy.error.message);
  }
  const mapped = (legacy.data || []).map((r) => mapStaffRow(r as Row));
  const others = loadLocalStaff().filter((s) => s.storeId !== storeId);
  saveLocalStaff([...others, ...mapped]);
  return mapped;
}

export async function upsertStoreStaff(
  member: Omit<StoreStaff, 'id' | 'createdAt'> & { id?: string }
): Promise<{ staff: StoreStaff; mode: 'supabase' | 'local' }> {
  const localRecord: StoreStaff = {
    id: member.id || `staff-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    storeId: member.storeId,
    authUserId: member.authUserId ?? null,
    name: member.name.trim(),
    email: member.email.trim().toLowerCase(),
    phone: member.phone.trim(),
    role: member.role,
    pinCode: member.pinCode.trim(),
    isOnDuty: typeof member.isOnDuty === 'boolean' ? member.isOnDuty : true,
    isActive: member.isActive,
    lastAssignedAt: member.lastAssignedAt ?? null,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase && isUuid(member.storeId)) {
    const extPayload: Record<string, unknown> = {
      store_id: member.storeId,
      name: localRecord.name,
      email: localRecord.email,
      phone: localRecord.phone,
      role: localRecord.role,
      pin_code: localRecord.pinCode,
      is_on_duty: localRecord.isOnDuty,
      is_active: localRecord.isActive,
      ...(localRecord.authUserId && isUuid(localRecord.authUserId)
        ? { auth_user_id: localRecord.authUserId }
        : {}),
      ...(localRecord.lastAssignedAt ? { last_assigned_at: localRecord.lastAssignedAt } : {}),
    };
    const isUpdate = Boolean(member.id && isUuid(member.id));
    const rsQuery = isUpdate
      ? supabase.from('restaurant_staff').update(extPayload).eq('id', member.id!).select('*').single()
      : supabase.from('restaurant_staff').insert(extPayload).select('*').single();

    const rsRes = await rsQuery;
    if (!rsRes.error && rsRes.data) {
      const saved = mapStaffRow(rsRes.data as Row);
      const current = loadLocalStaff();
      const next = current.some((s) => s.id === saved.id)
        ? current.map((s) => (s.id === saved.id ? saved : s))
        : [...current, saved];
      saveLocalStaff(next);
      return { staff: saved, mode: 'supabase' };
    }

    // Legacy fallback to store_staff
    const payload: Record<string, unknown> = {
      store_id: member.storeId,
      name: localRecord.name,
      email: localRecord.email,
      phone: localRecord.phone,
      role: localRecord.role === 'captain' ? 'waiter' : localRecord.role,
      pin_code: localRecord.pinCode,
      is_active: localRecord.isActive,
    };
    const query = isUpdate
      ? supabase.from('store_staff').update(payload).eq('id', member.id!).select('*').single()
      : supabase.from('store_staff').insert(payload).select('*').single();

    const { data, error } = await query;
    if (!error && data) {
      const saved = mapStaffRow(data as Row);
      const current = loadLocalStaff();
      const next = current.some((s) => s.id === saved.id)
        ? current.map((s) => (s.id === saved.id ? saved : s))
        : [...current, saved];
      saveLocalStaff(next);
      return { staff: saved, mode: 'supabase' };
    }
    if (error && !isMissingTableOrColumn(error.message)) {
      throw new Error(error.message);
    }
  }

  const all = loadLocalStaff();
  const next = all.some((s) => s.id === localRecord.id)
    ? all.map((s) => (s.id === localRecord.id ? { ...s, ...localRecord, createdAt: s.createdAt } : s))
    : [...all, localRecord];
  saveLocalStaff(next);
  return { staff: localRecord, mode: 'local' };
}

export async function deleteStoreStaff(staffId: string): Promise<void> {
  if (isSupabaseConfigured && supabase && isUuid(staffId)) {
    const rsRes = await supabase.from('restaurant_staff').delete().eq('id', staffId);
    if (rsRes.error && !isMissingTableOrColumn(rsRes.error.message)) {
      const legacy = await supabase.from('store_staff').delete().eq('id', staffId);
      if (legacy.error && !isMissingTableOrColumn(legacy.error.message)) {
        throw new Error(legacy.error.message);
      }
    }
  }
  saveLocalStaff(loadLocalStaff().filter((s) => s.id !== staffId));
}

export async function toggleWaiterOnDuty(
  staff: StoreStaff,
  isOnDuty: boolean
): Promise<StoreStaff> {
  const updatedLocal: StoreStaff = { ...staff, isOnDuty };
  if (isSupabaseConfigured && supabase && isUuid(staff.id)) {
    const { data, error } = await supabase
      .from('restaurant_staff')
      .update({ is_on_duty: isOnDuty })
      .eq('id', staff.id)
      .select('*')
      .single();
    if (!error && data) {
      const saved = mapStaffRow(data as Row);
      saveLocalStaff(loadLocalStaff().map((s) => (s.id === saved.id ? saved : s)));
      return saved;
    }
  }
  saveLocalStaff(loadLocalStaff().map((s) => (s.id === staff.id ? updatedLocal : s)));
  return updatedLocal;
}

/**
 * Creates a Supabase Auth login for a waiter WITHOUT signing out the restaurant owner
 * (uses an isolated non-persisting auth client with role/store metadata).
 */
export async function createWaiterAuthAccount(params: {
  email: string;
  password: string;
  name: string;
  storeId: string;
}): Promise<{ authUserId?: string; note?: string; error?: string }> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anonKey) {
    return { note: 'Waiter saved for quick PIN login (Supabase URL/key missing for email login).' };
  }
  try {
    const isolated = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await isolated.auth.signUp({
      email: params.email.trim().toLowerCase(),
      password: params.password,
      options: {
        data: {
          role: 'waiter',
          store_id: params.storeId,
          full_name: params.name.trim(),
        },
      },
    });
    if (error) {
      return { error: error.message };
    }
    return {
      authUserId: data.user?.id,
      note: data.session
        ? 'Waiter login account created and ready immediately.'
        : 'Waiter invite sent — email confirmation required before first password login.',
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not create waiter auth login.' };
  }
}

export function subscribeToStoreStaff(
  storeId: string,
  onChange: () => void
): () => void {
  if (!isSupabaseConfigured || !supabase || !isUuid(storeId)) {
    return () => {};
  }
  const client = supabase;
  const channel = client
    .channel(`duklo-restaurant-staff-${storeId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'restaurant_staff', filter: `store_id=eq.${storeId}` },
      () => onChange()
    )
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}

/**
 * Smart Fair Auto-Assignment triggered on a Dine-In Table QR Order.
 * Never throws or blocks the customer's order even during rush (leaves assignedWaiterId = null).
 */
export async function autoAssignWaiterOnTableOrder(params: {
  storeId: string;
  fulfillmentType: FulfillmentType;
  tableNumber: string;
  orderId: string;
  localTables: TableQrRecord[];
}): Promise<{
  assignedWaiter: StoreStaff | null;
  updatedTables: TableQrRecord[];
  isRushUnassigned: boolean;
}> {
  if (params.fulfillmentType !== 'dine_in' || !params.tableNumber.trim()) {
    return {
      assignedWaiter: null,
      updatedTables: params.localTables,
      isRushUnassigned: false,
    };
  }
  try {
    const staff = await fetchStoreStaff(params.storeId);
    const chosen = pickFairWaiter({
      storeId: params.storeId,
      staff,
      tables: params.localTables,
    });

    const nowIso = new Date().toISOString();
    const res = await updateTableSession({
      storeId: params.storeId,
      tableNumber: params.tableNumber,
      currentStatus: 'occupied',
      occupiedSince: nowIso,
      assignedWaiterId: chosen ? chosen.id : null,
      activeOrderId: params.orderId,
      localTables: params.localTables,
    });

    if (chosen) {
      // Update last_assigned_at for fair round-robin next time
      if (isSupabaseConfigured && supabase && isUuid(chosen.id)) {
        void supabase
          .from('restaurant_staff')
          .update({ last_assigned_at: nowIso })
          .eq('id', chosen.id);
      }
      saveLocalStaff(
        loadLocalStaff().map((s) => (s.id === chosen.id ? { ...s, lastAssignedAt: nowIso } : s))
      );
    }

    return {
      assignedWaiter: chosen,
      updatedTables: res.tables,
      isRushUnassigned: chosen === null,
    };
  } catch {
    return {
      assignedWaiter: null,
      updatedTables: params.localTables,
      isRushUnassigned: true,
    };
  }
}

/* -------------------- Waiter Requests CRUD & Realtime -------------------- */

export async function fetchWaiterRequests(storeId: string): Promise<WaiterRequest[]> {
  if (!storeId) return [];
  if (!isSupabaseConfigured || !supabase || !isUuid(storeId)) {
    return loadLocalWaiterRequests(storeId);
  }
  const { data, error } = await supabase
    .from('waiter_requests')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) {
    if (isMissingTableOrColumn(error.message)) {
      return loadLocalWaiterRequests(storeId);
    }
    throw new Error(error.message);
  }
  const mapped = (data || []).map((r) => mapWaiterRequestRow(r as Row));
  const others = loadLocalWaiterRequests().filter((r) => r.storeId !== storeId);
  saveLocalWaiterRequests([...others, ...mapped]);
  return mapped;
}

export async function createWaiterRequest(input: {
  storeId: string;
  tableNumber: string;
  requestItems: string[];
  customNote?: string;
}): Promise<{ request: WaiterRequest; mode: 'supabase' | 'local' }> {
  const existing = loadLocalWaiterRequests(input.storeId);
  const queuePosition = computeNextWaiterQueuePosition(existing, input.storeId);
  const localReq: WaiterRequest = {
    id: `wr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    storeId: input.storeId,
    tableNumber: input.tableNumber.trim(),
    requestItems: input.requestItems,
    customNote: (input.customNote || '').trim(),
    status: 'pending',
    queuePosition,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase && isUuid(input.storeId)) {
    const { data, error } = await supabase
      .from('waiter_requests')
      .insert({
        store_id: input.storeId,
        table_number: localReq.tableNumber,
        request_items: localReq.requestItems,
        custom_note: localReq.customNote,
        status: 'pending',
        queue_position: queuePosition,
      })
      .select('*')
      .single();

    if (!error && data) {
      const saved = mapWaiterRequestRow(data as Row);
      saveLocalWaiterRequests([...loadLocalWaiterRequests(), saved]);
      return { request: saved, mode: 'supabase' };
    }
    if (error && !isMissingTableOrColumn(error.message)) {
      throw new Error(error.message);
    }
  }

  saveLocalWaiterRequests([...loadLocalWaiterRequests(), localReq]);
  return { request: localReq, mode: 'local' };
}

export async function updateWaiterRequestStatus(
  requestId: string,
  status: WaiterRequestStatus,
  assigned?: { id: string; name: string }
): Promise<WaiterRequest | null> {
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { status };
  if (status === 'accepted') {
    patch.accepted_at = nowIso;
    if (assigned?.name) patch.assigned_staff_name = assigned.name;
    if (assigned?.id && isUuid(assigned.id)) patch.assigned_staff_id = assigned.id;
  }
  if (status === 'completed') {
    patch.completed_at = nowIso;
  }

  if (isSupabaseConfigured && supabase && isUuid(requestId)) {
    const { data, error } = await supabase
      .from('waiter_requests')
      .update(patch)
      .eq('id', requestId)
      .select('*')
      .single();

    if (!error && data) {
      const saved = mapWaiterRequestRow(data as Row);
      saveLocalWaiterRequests(
        loadLocalWaiterRequests().map((r) => (r.id === saved.id ? saved : r))
      );
      return saved;
    }
    if (error && !isMissingTableOrColumn(error.message)) {
      throw new Error(error.message);
    }
  }

  let updated: WaiterRequest | null = null;
  const next = loadLocalWaiterRequests().map((r) => {
    if (r.id !== requestId) return r;
    updated = {
      ...r,
      status,
      ...(status === 'accepted'
        ? {
            acceptedAt: nowIso,
            assignedStaffId: assigned?.id || r.assignedStaffId,
            assignedStaffName: assigned?.name || r.assignedStaffName,
          }
        : {}),
      ...(status === 'completed' ? { completedAt: nowIso } : {}),
    };
    return updated;
  });
  saveLocalWaiterRequests(next);
  return updated;
}

export function subscribeToWaiterRequests(
  storeId: string,
  onInsert: (req: WaiterRequest) => void,
  onUpdate: (req: WaiterRequest) => void
): () => void {
  if (!isSupabaseConfigured || !supabase || !isUuid(storeId)) {
    return () => {};
  }
  const client = supabase;
  const channel = client
    .channel(`snaporder-waiter-requests-${storeId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'waiter_requests',
        filter: `store_id=eq.${storeId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object') {
          onInsert(mapWaiterRequestRow(payload.new as Row));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'waiter_requests',
        filter: `store_id=eq.${storeId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object') {
          onUpdate(mapWaiterRequestRow(payload.new as Row));
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

/* -------------------- Kitchen Prep Time & KOT Print Sync -------------------- */

export async function updateOrderKitchenFields(
  orderId: string,
  patch: { prepTimeMins?: number; estimatedWaitMins?: number; kotPrinted?: boolean }
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !isUuid(orderId)) return;
  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.prepTimeMins !== undefined) dbPatch.prep_time_mins = Math.max(5, Math.floor(patch.prepTimeMins));
  if (patch.estimatedWaitMins !== undefined) {
    dbPatch.estimated_wait_mins = Math.max(1, Math.floor(patch.estimatedWaitMins));
  }
  if (patch.kotPrinted !== undefined) dbPatch.kot_printed = patch.kotPrinted;

  const { error } = await supabase.from('orders').update(dbPatch).eq('id', orderId);
  if (error && !isMissingTableOrColumn(error.message)) {
    throw new Error(error.message);
  }
}

export async function fetchStoreOrdersForStaff(storeId: string): Promise<Order[]> {
  if (!isSupabaseConfigured || !supabase || !isUuid(storeId)) return [];
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('shop_id', storeId)
    .order('created_at', { ascending: false })
    .limit(120);
  if (error) return [];
  return (data || []).map((r) => mapOrderRow(r as Row));
}
