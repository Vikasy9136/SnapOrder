import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  DataDeletionRequest,
  DeletionAccountType,
  DeletionRequestStatus,
  EmailPreference,
} from '../types';
import { isValidEmail, normalizeEmail } from '../utils/auth';
import { isValidPhone } from '../utils/commerce';

const EMAIL_PREFS_STORAGE_KEY = 'snaporder_email_prefs_v1';
const DELETION_REQUESTS_STORAGE_KEY = 'snaporder_deletion_requests_v1';

export function generateDeletionRequestCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `DEL-${suffix}`;
}

export function isValidContactIdentifier(raw: string): boolean {
  const trimmed = raw.trim();
  return isValidEmail(trimmed) || isValidPhone(trimmed);
}

function readLocalEmailPrefs(): Record<string, EmailPreference> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(EMAIL_PREFS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, EmailPreference>) : {};
  } catch {
    return {};
  }
}

function writeLocalEmailPrefs(map: Record<string, EmailPreference>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EMAIL_PREFS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalEmailPreference(email: string): EmailPreference | null {
  const norm = normalizeEmail(email);
  if (!norm) return null;
  const map = readLocalEmailPrefs();
  return map[norm] || null;
}

export async function saveEmailPreference(input: {
  email: string;
  marketingOptOut: boolean;
  updatesOptOut: boolean;
  allOptOut: boolean;
  unsubscribeToken?: string;
}): Promise<{ pref: EmailPreference; syncedToSupabase: boolean; error?: string }> {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    return {
      pref: {
        email,
        marketingOptOut: input.marketingOptOut,
        updatesOptOut: input.updatesOptOut,
        allOptOut: input.allOptOut,
        updatedAt: new Date().toISOString(),
      },
      syncedToSupabase: false,
      error: 'Please enter a valid email address.',
    };
  }

  const pref: EmailPreference = {
    email,
    marketingOptOut: input.allOptOut ? true : input.marketingOptOut,
    updatesOptOut: input.allOptOut ? true : input.updatesOptOut,
    allOptOut: input.allOptOut,
    unsubscribeToken: input.unsubscribeToken?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };

  // Always save locally so UI works immediately in demo mode or before SQL migration
  const map = readLocalEmailPrefs();
  map[email] = pref;
  writeLocalEmailPrefs(map);

  if (!isSupabaseConfigured || !supabase) {
    return { pref, syncedToSupabase: false };
  }

  try {
    const { error } = await supabase.from('email_preferences').upsert(
      {
        email: pref.email,
        marketing_opt_out: pref.marketingOptOut,
        updates_opt_out: pref.updatesOptOut,
        all_opt_out: pref.allOptOut,
        unsubscribe_token: pref.unsubscribeToken || null,
        updated_at: pref.updatedAt,
      },
      { onConflict: 'email' }
    );
    if (error) {
      return { pref, syncedToSupabase: false };
    }
    return { pref, syncedToSupabase: true };
  } catch {
    return { pref, syncedToSupabase: false };
  }
}

function readLocalDeletionRequests(): DataDeletionRequest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DELETION_REQUESTS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as DataDeletionRequest[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalDeletionRequests(list: DataDeletionRequest[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DELETION_REQUESTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

function mapDeletionRow(row: Record<string, unknown>): DataDeletionRequest {
  return {
    id: String(row.id || ''),
    requestCode: String(row.request_code || ''),
    fullName: String(row.full_name || ''),
    contactIdentifier: String(row.contact_identifier || ''),
    accountType: (row.account_type === 'shop_owner' ? 'shop_owner' : 'customer') as DeletionAccountType,
    reason: typeof row.reason === 'string' && row.reason ? row.reason : undefined,
    confirmed: Boolean(row.confirmed),
    status: (
      row.status === 'processing' || row.status === 'completed' ? row.status : 'pending'
    ) as DeletionRequestStatus,
    adminNotes: typeof row.admin_notes === 'string' && row.admin_notes ? row.admin_notes : undefined,
    requestedAt: String(row.requested_at || new Date().toISOString()),
    completedAt: typeof row.completed_at === 'string' ? row.completed_at : undefined,
  };
}

export async function submitDataDeletionRequest(input: {
  fullName: string;
  contactIdentifier: string;
  accountType: DeletionAccountType;
  reason?: string;
  confirmed: boolean;
}): Promise<{ request?: DataDeletionRequest; syncedToSupabase: boolean; error?: string }> {
  const fullName = input.fullName.trim();
  const contactIdentifier = input.contactIdentifier.trim();
  if (fullName.length < 2) {
    return { syncedToSupabase: false, error: 'Please enter your full name.' };
  }
  if (!isValidContactIdentifier(contactIdentifier)) {
    return {
      syncedToSupabase: false,
      error: 'Enter a valid registered email address or 10-digit Indian phone number.',
    };
  }
  if (!input.confirmed) {
    return {
      syncedToSupabase: false,
      error: 'Please check the confirmation box to proceed with your deletion request.',
    };
  }

  const localRequest: DataDeletionRequest = {
    id: `local-${Date.now()}`,
    requestCode: generateDeletionRequestCode(),
    fullName,
    contactIdentifier,
    accountType: input.accountType,
    reason: input.reason?.trim() || undefined,
    confirmed: true,
    status: 'pending',
    requestedAt: new Date().toISOString(),
  };

  const existing = readLocalDeletionRequests();
  writeLocalDeletionRequests([localRequest, ...existing]);

  if (!isSupabaseConfigured || !supabase) {
    return { request: localRequest, syncedToSupabase: false };
  }

  try {
    const { data, error } = await supabase
      .from('data_deletion_requests')
      .insert({
        request_code: localRequest.requestCode,
        full_name: localRequest.fullName,
        contact_identifier: localRequest.contactIdentifier,
        account_type: localRequest.accountType,
        reason: localRequest.reason || null,
        confirmed: true,
        status: 'pending',
      })
      .select('id, request_code, full_name, contact_identifier, account_type, reason, confirmed, status, requested_at')
      .maybeSingle();

    if (error) {
      return { request: localRequest, syncedToSupabase: false };
    }
    return {
      request: data ? mapDeletionRow(data as Record<string, unknown>) : localRequest,
      syncedToSupabase: true,
    };
  } catch {
    return { request: localRequest, syncedToSupabase: false };
  }
}

export async function fetchDataDeletionRequests(): Promise<{
  requests: DataDeletionRequest[];
  error?: string;
}> {
  const local = readLocalDeletionRequests();
  if (!isSupabaseConfigured || !supabase) {
    return { requests: local };
  }
  try {
    const { data, error } = await supabase
      .from('data_deletion_requests')
      .select('*')
      .order('requested_at', { ascending: false });
    if (error) {
      return { requests: local, error: error.message };
    }
    const remote = (data || []).map((r) => mapDeletionRow(r as Record<string, unknown>));
    return { requests: remote };
  } catch (err) {
    return {
      requests: local,
      error: err instanceof Error ? err.message : 'Unable to fetch deletion requests.',
    };
  }
}

export async function updateDataDeletionRequestStatus(
  id: string,
  status: DeletionRequestStatus
): Promise<{ error?: string }> {
  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  const local = readLocalDeletionRequests();
  writeLocalDeletionRequests(
    local.map((r) =>
      r.id === id ? { ...r, status, completedAt: completedAt || undefined } : r
    )
  );

  if (!isSupabaseConfigured || !supabase || id.startsWith('local-')) {
    return {};
  }

  try {
    const { error } = await supabase
      .from('data_deletion_requests')
      .update({ status, completed_at: completedAt })
      .eq('id', id);
    if (error) return { error: error.message };
    return {};
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to update deletion request.',
    };
  }
}
