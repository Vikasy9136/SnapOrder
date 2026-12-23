import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  StoreEmailAuditLog,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus,
  SupportTicketType,
} from '../types';

const TICKETS_KEY = 'snaporder_support_tickets_v1';
const AUDIT_LOGS_KEY = 'snaporder_email_audit_logs_v1';

type Row = Record<string, unknown>;

function mapTicketRow(row: Row): SupportTicket {
  return {
    id: String(row.id || ''),
    ticketCode: String(row.ticket_code || ''),
    storeId: String(row.store_id || ''),
    storeName: String(row.store_name || ''),
    storeSlug: String(row.store_slug || ''),
    ownerEmail: String(row.owner_email || ''),
    ownerPhone: String(row.owner_phone || ''),
    type: (row.type as SupportTicketType) || 'Other',
    priority: (row.priority as SupportTicketPriority) || 'Normal',
    subject: String(row.subject || ''),
    message: String(row.message || ''),
    requestedNewEmail: row.requested_new_email ? String(row.requested_new_email) : undefined,
    attachmentUrl: row.attachment_url ? String(row.attachment_url) : undefined,
    status: (row.status as SupportTicketStatus) || 'Open',
    adminReply: String(row.admin_reply || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function mapAuditRow(row: Row): StoreEmailAuditLog {
  return {
    id: String(row.id || ''),
    storeId: String(row.store_id || ''),
    oldEmail: String(row.old_email || ''),
    newEmail: String(row.new_email || ''),
    reason: String(row.reason || ''),
    updatedBy: String(row.updated_by || 'admin'),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export function loadLocalSupportTickets(): SupportTicket[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TICKETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SupportTicket[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalSupportTickets(tickets: SupportTicket[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TICKETS_KEY, JSON.stringify(tickets));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalEmailAuditLogs(): StoreEmailAuditLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(AUDIT_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoreEmailAuditLog[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalEmailAuditLogs(logs: StoreEmailAuditLog[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIT_LOGS_KEY, JSON.stringify(logs));
  } catch {
    // ignore storage errors
  }
}

export async function fetchSupportTicketsFromSupabase(storeId?: string): Promise<SupportTicket[]> {
  if (!isSupabaseConfigured || !supabase) {
    const local = loadLocalSupportTickets();
    return storeId ? local.filter((t) => t.storeId === storeId) : local;
  }
  let query = supabase
    .from('support_tickets')
    .select('*')
    .order('created_at', { ascending: false });
  if (storeId) {
    query = query.eq('store_id', storeId);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) {
      const local = loadLocalSupportTickets();
      return storeId ? local.filter((t) => t.storeId === storeId) : local;
    }
    throw new Error(error.message);
  }
  return (data || []).map((r) => mapTicketRow(r as Row));
}

export async function createSupportTicketInSupabase(
  ticket: SupportTicket
): Promise<{ ticket: SupportTicket; mode: 'supabase' | 'local' }> {
  if (!isSupabaseConfigured || !supabase) {
    const next = [ticket, ...loadLocalSupportTickets()];
    saveLocalSupportTickets(next);
    return { ticket, mode: 'local' };
  }
  const { data, error } = await supabase
    .from('support_tickets')
    .insert({
      ticket_code: ticket.ticketCode,
      store_id: ticket.storeId,
      store_name: ticket.storeName,
      store_slug: ticket.storeSlug,
      owner_email: ticket.ownerEmail,
      owner_phone: ticket.ownerPhone,
      type: ticket.type,
      priority: ticket.priority,
      subject: ticket.subject,
      message: ticket.message,
      requested_new_email: ticket.requestedNewEmail || null,
      attachment_url: ticket.attachmentUrl || null,
      status: 'Open',
      admin_reply: '',
    })
    .select('*')
    .single();
  if (error) {
    if (isMissingTableError(error)) {
      const next = [ticket, ...loadLocalSupportTickets()];
      saveLocalSupportTickets(next);
      return { ticket, mode: 'local' };
    }
    throw new Error(error.message);
  }
  return { ticket: mapTicketRow(data as Row), mode: 'supabase' };
}

export async function updateSupportTicketInSupabase(
  ticketId: string,
  patch: { status: SupportTicketStatus; adminReply: string }
): Promise<{ ticket?: SupportTicket; mode: 'supabase' | 'local' }> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured || !supabase) {
    const existing = loadLocalSupportTickets();
    let updated: SupportTicket | undefined;
    const next = existing.map((t) => {
      if (t.id !== ticketId) return t;
      updated = { ...t, status: patch.status, adminReply: patch.adminReply, updatedAt: nowIso };
      return updated;
    });
    saveLocalSupportTickets(next);
    return { ticket: updated, mode: 'local' };
  }
  const { data, error } = await supabase
    .from('support_tickets')
    .update({
      status: patch.status,
      admin_reply: patch.adminReply,
      updated_at: nowIso,
    })
    .eq('id', ticketId)
    .select('*')
    .single();
  if (error) {
    if (isMissingTableError(error)) {
      const existing = loadLocalSupportTickets();
      let updated: SupportTicket | undefined;
      const next = existing.map((t) => {
        if (t.id !== ticketId) return t;
        updated = { ...t, status: patch.status, adminReply: patch.adminReply, updatedAt: nowIso };
        return updated;
      });
      saveLocalSupportTickets(next);
      return { ticket: updated, mode: 'local' };
    }
    throw new Error(error.message);
  }
  return { ticket: mapTicketRow(data as Row), mode: 'supabase' };
}

export async function fetchStoreEmailAuditLogsFromSupabase(): Promise<StoreEmailAuditLog[]> {
  if (!isSupabaseConfigured || !supabase) {
    return loadLocalEmailAuditLogs();
  }
  const { data, error } = await supabase
    .from('store_email_audit_logs')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) {
    if (isMissingTableError(error)) {
      return loadLocalEmailAuditLogs();
    }
    throw new Error(error.message);
  }
  return (data || []).map((r) => mapAuditRow(r as Row));
}

export interface AdminEmailOverrideResult {
  ok: boolean;
  mode: 'edge_function' | 'local_fallback';
  authUpdated: boolean;
  auditLog?: StoreEmailAuditLog;
  notice?: string;
  error?: string;
}

/**
 * Calls the secure `admin-update-store-email` Supabase Edge Function when deployed,
 * or falls back gracefully in local/preview mode without exposing any service role key.
 */
export async function invokeAdminUpdateStoreEmail(params: {
  storeId: string;
  storeName: string;
  storeSlug: string;
  oldEmail: string;
  newEmail: string;
  reason: string;
  resetPassword: boolean;
  tempPassword?: string;
  updatedBy: string;
}): Promise<AdminEmailOverrideResult> {
  const fallbackLog: StoreEmailAuditLog = {
    id: `audit-${Date.now()}`,
    storeId: params.storeId,
    storeName: params.storeName,
    storeSlug: params.storeSlug,
    oldEmail: params.oldEmail || 'unassigned',
    newEmail: params.newEmail,
    reason: params.reason || 'Updated by Super Admin',
    updatedBy: params.updatedBy,
    updatedAt: new Date().toISOString(),
  };

  if (!isSupabaseConfigured || !supabase) {
    saveLocalEmailAuditLogs([fallbackLog, ...loadLocalEmailAuditLogs()]);
    return {
      ok: true,
      mode: 'local_fallback',
      authUpdated: false,
      auditLog: fallbackLog,
      notice:
        'Updated locally in preview mode. Deploy the admin-update-store-email Edge Function to sync Supabase Auth automatically.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke('admin-update-store-email', {
      body: {
        storeId: params.storeId,
        oldEmail: params.oldEmail,
        newEmail: params.newEmail,
        reason: params.reason,
        resetPassword: params.resetPassword,
        tempPassword: params.resetPassword ? params.tempPassword : undefined,
      },
    });

    if (error) {
      const msg = (error.message || '').toLowerCase();
      const status = (error as { context?: { status?: number } }).context?.status;
      // Only fall back when the Edge Function itself is undeployed/unreachable
      if (status === 404 || msg.includes('failed to send a request') || msg.includes('not found')) {
        // Still update owner_email in public.shops gracefully so DB stays in sync
        await supabase
          .from('shops')
          .update({
            owner_email: params.newEmail,
            ...(params.resetPassword ? { must_change_password: true } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', params.storeId);
        saveLocalEmailAuditLogs([fallbackLog, ...loadLocalEmailAuditLogs()]);
        return {
          ok: true,
          mode: 'local_fallback',
          authUpdated: false,
          auditLog: fallbackLog,
          notice:
            'Store record updated, but the admin-update-store-email Edge Function is not deployed yet so Supabase Auth email must be deployed/synced via the Edge Function.',
        };
      }
      return {
        ok: false,
        mode: 'edge_function',
        authUpdated: false,
        error: error.message || 'Could not update store owner email.',
      };
    }

    if (data?.error) {
      return {
        ok: false,
        mode: 'edge_function',
        authUpdated: false,
        error: String(data.error),
      };
    }

    const mappedAudit = data?.auditLog ? mapAuditRow(data.auditLog as Row) : fallbackLog;
    return {
      ok: true,
      mode: 'edge_function',
      authUpdated: Boolean(data?.authUpdated),
      auditLog: {
        ...mappedAudit,
        storeName: params.storeName,
        storeSlug: params.storeSlug,
      },
      notice: data?.authUpdated
        ? 'Supabase Auth login email, store record, and audit log updated.'
        : 'Store record and audit log updated (no linked Auth user ID found).',
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'edge_function',
      authUpdated: false,
      error: err instanceof Error ? err.message : 'Unexpected error updating store email.',
    };
  }
}
