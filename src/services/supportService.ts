import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  StoreEmailAuditLog,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus,
  SupportTicketType,
} from '../types';
import { normalizeEdgeFunctionSlug } from '../utils/edgeFunction';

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
    .select(
      'id, ticket_code, store_id, store_name, store_slug, owner_email, owner_phone, type, priority, subject, message, requested_new_email, attachment_url, status, admin_reply, created_at, updated_at'
    )
    .order('created_at', { ascending: false })
    .limit(200);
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
  storeId?: string;
  ownerUserId?: string;
  oldEmail?: string;
  newEmail?: string;
  authUpdated: boolean;
  dbUpdated?: boolean;
  emailSent?: boolean;
  oldEmailSent?: boolean;
  emailError?: string;
  tempPassword?: string;
  auditLog?: StoreEmailAuditLog;
  notice?: string;
  error?: string;
}

async function extractEdgeFunctionError(error: unknown): Promise<{
  status?: number;
  serverMessage?: string;
  isUnreachable: boolean;
}> {
  const errObj = error as {
    name?: string;
    message?: string;
    context?: Response | { status?: number; json?: () => Promise<unknown> };
  };
  const msg = String(errObj?.message || '');
  const msgLower = msg.toLowerCase();
  const ctx = errObj?.context;
  const status = typeof ctx?.status === 'number' ? ctx.status : undefined;

  let serverMessage: string | undefined;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const cloned =
        typeof (ctx as Response).clone === 'function' ? (ctx as Response).clone() : ctx;
      const body =
        typeof cloned.json === 'function'
          ? ((await cloned.json()) as { error?: string; message?: string })
          : null;
      if (body && (body.error || body.message)) {
        serverMessage = String(body.error || body.message);
      }
    } catch {
      // non-JSON response body
    }
  }

  const isUnreachable =
    !serverMessage &&
    (errObj?.name === 'FunctionsFetchError' ||
      msgLower.includes('failed to send a request') ||
      (status === 404 && !serverMessage));

  return { status, serverMessage, isUnreachable };
}

/**
 * Calls the secure `admin-update-store-email` Supabase Edge Function when deployed,
 * strictly targeting the single store (`storeId`) and its linked Auth UUID (`ownerUserId`).
 * Falls back gracefully ONLY when Supabase is unconfigured or the function is undeployed.
 */
export async function invokeAdminUpdateStoreEmail(params: {
  storeId: string;
  ownerUserId?: string;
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
      storeId: params.storeId,
      ownerUserId: params.ownerUserId,
      oldEmail: params.oldEmail,
      newEmail: params.newEmail,
      authUpdated: false,
      dbUpdated: true,
      emailSent: false,
      emailError: 'Local preview mode — deploy admin-update-store-email for live Auth & SMTP sync.',
      auditLog: fallbackLog,
      notice:
        'Updated locally in preview mode. Deploy the admin-update-store-email Edge Function to sync Supabase Auth and send confirmation emails.',
    };
  }

  const updateEmailFn = normalizeEdgeFunctionSlug(
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ADMIN_UPDATE_EMAIL_FN,
    'hyper-handler'
  );

  try {
    const { data, error } = await supabase.functions.invoke(updateEmailFn, {
      body: {
        storeId: params.storeId,
        ownerUserId: params.ownerUserId || undefined,
        newEmail: params.newEmail,
        reason: params.reason,
        resetTempPassword: params.resetPassword,
        resetPassword: params.resetPassword,
        tempPassword: params.resetPassword ? params.tempPassword : undefined,
      },
    });

    if (error) {
      const parsed = await extractEdgeFunctionError(error);
      if (parsed.isUnreachable) {
        // Function not deployed/reachable yet: update strictly this store row in public.shops
        const { error: dbErr } = await supabase
          .from('shops')
          .update({
            owner_email: params.newEmail,
            ...(params.resetPassword ? { must_change_password: true } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', params.storeId);
        if (dbErr) {
          return {
            ok: false,
            mode: 'local_fallback',
            authUpdated: false,
            dbUpdated: false,
            error: `Could not update store record: ${dbErr.message}`,
          };
        }
        saveLocalEmailAuditLogs([fallbackLog, ...loadLocalEmailAuditLogs()]);
        return {
          ok: true,
          mode: 'local_fallback',
          storeId: params.storeId,
          ownerUserId: params.ownerUserId,
          oldEmail: params.oldEmail,
          newEmail: params.newEmail,
          authUpdated: false,
          dbUpdated: true,
          emailSent: false,
          emailError:
            'admin-update-store-email Edge Function is not deployed yet (Auth email & SMTP not synced).',
          auditLog: fallbackLog,
          notice:
            'Store record updated, but the admin-update-store-email Edge Function is not deployed yet so Supabase Auth email must be synced after deploying it.',
        };
      }
      return {
        ok: false,
        mode: 'edge_function',
        authUpdated: false,
        dbUpdated: false,
        error: parsed.serverMessage || error.message || 'Could not update store owner email.',
      };
    }

    if (!data || data.success === false || data.error) {
      return {
        ok: false,
        mode: 'edge_function',
        authUpdated: false,
        dbUpdated: false,
        error: String(data?.error || 'Could not update store owner email.'),
      };
    }

    const mappedAudit = data.auditLog ? mapAuditRow(data.auditLog as Row) : fallbackLog;
    const emailSent = Boolean(data.emailSent);
    const oldEmailSent = Boolean(data.oldEmailSent);
    return {
      ok: true,
      mode: 'edge_function',
      storeId: String(data.storeId || params.storeId),
      ownerUserId: data.ownerUserId ? String(data.ownerUserId) : params.ownerUserId,
      oldEmail: data.oldEmail ? String(data.oldEmail) : params.oldEmail,
      newEmail: data.newEmail ? String(data.newEmail) : params.newEmail,
      authUpdated: Boolean(data.authUpdated),
      dbUpdated: data.dbUpdated !== false,
      emailSent,
      oldEmailSent,
      emailError: data.emailError ? String(data.emailError) : undefined,
      tempPassword: data.tempPassword ? String(data.tempPassword) : params.tempPassword,
      auditLog: {
        ...mappedAudit,
        storeName: params.storeName,
        storeSlug: params.storeSlug,
      },
      notice: data.authUpdated
        ? emailSent
          ? 'Supabase Auth login email, store record, audit log, and confirmation emails completed.'
          : 'Supabase Auth login email, store record, and audit log updated.'
        : 'Store record and audit log updated.',
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'edge_function',
      authUpdated: false,
      dbUpdated: false,
      error: err instanceof Error ? err.message : 'Unexpected error updating store email.',
    };
  }
}
