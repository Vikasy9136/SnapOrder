import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  NoticePriority,
  NoticeStatus,
  SalesAgent,
  Shop,
  StoreImprovementNotice,
  StoreReview,
} from '../types';
import { hashPassword } from '../utils/auth';
import { normalizeEdgeFunctionSlug } from '../utils/edgeFunction';
import {
  evaluateSalesAgentAccess,
  formatResellerEmailError,
  isStaleResendSecretError,
  mapResellerAuthError,
} from '../utils/governance';
import { cachePortalRoleHint, clearCachedPortalRoleState } from '../utils/pwaAuth';

const AGENTS_KEY = 'snaporder_sales_agents_v1';
const REVIEWS_KEY = 'snaporder_store_reviews_v1';
const NOTICES_KEY = 'snaporder_improvement_notices_v1';

type Row = Record<string, unknown>;

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function mapAgentRow(row: Row): SalesAgent {
  return {
    id: String(row.id || ''),
    authUserId: row.auth_user_id ? String(row.auth_user_id) : undefined,
    name: String(row.name || ''),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    referralCode: String(row.referral_code || ''),
    passwordHash: String(row.password_hash || ''),
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    isBanned: typeof row.is_banned === 'boolean' ? row.is_banned : false,
    banReason: String(row.ban_reason || ''),
    totalLeads: Number(row.total_leads || 0),
    totalApproved: Number(row.total_approved || 0),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapReviewRow(row: Row): StoreReview {
  return {
    id: String(row.id || ''),
    storeId: String(row.store_id || ''),
    orderId: String(row.order_id || ''),
    customerName: String(row.customer_name || 'Customer'),
    customerPhone: String(row.customer_phone || ''),
    rating: Math.min(5, Math.max(1, Math.round(Number(row.rating || 5)))),
    comment: String(row.comment || ''),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapNoticeRow(row: Row): StoreImprovementNotice {
  const priority =
    row.priority === 'critical' || row.priority === 'info' ? row.priority : 'warning';
  const status =
    row.status === 'acknowledged' || row.status === 'resolved' ? row.status : 'open';
  return {
    id: String(row.id || ''),
    storeId: String(row.store_id || ''),
    title: String(row.title || ''),
    message: String(row.message || ''),
    priority,
    status,
    createdBy: String(row.created_by || 'Duklo Admin'),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

/* ---------------- Sales Agents ---------------- */

export async function fetchSalesAgents(): Promise<SalesAgent[]> {
  const local = readJson<SalesAgent[]>(AGENTS_KEY, []);
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const { data, error } = await supabase
      .from('sales_agents')
      .select(
        'id, auth_user_id, name, email, phone, referral_code, password_hash, is_active, is_banned, ban_reason, total_leads, total_approved, created_at, updated_at'
      )
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) return local;
    const mapped = (data || []).map((r) => mapAgentRow(r as Row));
    writeJson(AGENTS_KEY, mapped);
    return mapped;
  } catch {
    return local;
  }
}

export async function createSalesAgent(params: {
  name: string;
  email: string;
  phone: string;
  referralCode: string;
  password: string;
}): Promise<SalesAgent> {
  const passwordHash = await hashPassword(params.password);
  const draft: SalesAgent = {
    id: `agt-${Date.now()}`,
    name: params.name.trim(),
    email: params.email.trim().toLowerCase(),
    phone: params.phone.trim(),
    referralCode: params.referralCode.trim().toUpperCase(),
    passwordHash,
    isActive: true,
    isBanned: false,
    banReason: '',
    totalLeads: 0,
    totalApproved: 0,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('sales_agents')
        .insert({
          name: draft.name,
          email: draft.email,
          phone: draft.phone,
          referral_code: draft.referralCode,
          password_hash: draft.passwordHash,
          is_active: true,
          is_banned: false,
          ban_reason: '',
        })
        .select('*')
        .single();
      if (!error && data) {
        const saved = mapAgentRow(data as Row);
        const existing = readJson<SalesAgent[]>(AGENTS_KEY, []).filter((a) => a.id !== saved.id);
        writeJson(AGENTS_KEY, [saved, ...existing]);
        return saved;
      }
    } catch {
      // fall through to local fallback
    }
  }

  const existing = readJson<SalesAgent[]>(AGENTS_KEY, []);
  writeJson(AGENTS_KEY, [draft, ...existing]);
  return draft;
}

export async function updateSalesAgent(agent: SalesAgent, newPassword?: string): Promise<SalesAgent> {
  const passwordHash =
    newPassword && newPassword.trim().length >= 6
      ? await hashPassword(newPassword.trim())
      : agent.passwordHash;
  const updated: SalesAgent = { ...agent, passwordHash };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('sales_agents')
        .update({
          name: updated.name,
          email: updated.email.trim().toLowerCase(),
          phone: updated.phone,
          referral_code: updated.referralCode,
          password_hash: updated.passwordHash,
          is_active: updated.isActive,
          is_banned: updated.isBanned,
          ban_reason: updated.banReason || '',
          total_leads: updated.totalLeads,
          total_approved: updated.totalApproved,
          updated_at: new Date().toISOString(),
        })
        .eq('id', updated.id)
        .select('*')
        .single();
      if (!error && data) {
        const saved = mapAgentRow(data as Row);
        const list = readJson<SalesAgent[]>(AGENTS_KEY, []).map((a) =>
          a.id === saved.id ? saved : a
        );
        writeJson(AGENTS_KEY, list);
        return saved;
      }
    } catch {
      // fallback local
    }
  }

  const list = readJson<SalesAgent[]>(AGENTS_KEY, []);
  const next = list.some((a) => a.id === updated.id)
    ? list.map((a) => (a.id === updated.id ? updated : a))
    : [updated, ...list];
  writeJson(AGENTS_KEY, next);
  return updated;
}

const AGENT_SELECT_COLS =
  'id, auth_user_id, name, email, phone, referral_code, password_hash, is_active, is_banned, ban_reason, total_leads, total_approved, created_at, updated_at';

async function fetchAuthenticatedSalesAgentProfile(
  authUserId: string,
  email: string
): Promise<{ agent: SalesAgent | null; error?: string }> {
  if (!supabase) return { agent: null };
  // 1. Primary lookup by auth_user_id (matches RLS policy: auth.uid() = auth_user_id)
  const { data: byAuth, error: byAuthErr } = await supabase
    .from('sales_agents')
    .select(AGENT_SELECT_COLS)
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (byAuth) {
    return { agent: mapAgentRow(byAuth as Row) };
  }

  // 2. Fallback lookup by email (for Super Admin testing or rows missing auth_user_id link)
  if (email) {
    const { data: byEmail, error: byEmailErr } = await supabase
      .from('sales_agents')
      .select(AGENT_SELECT_COLS)
      .ilike('email', email)
      .maybeSingle();
    if (byEmail) {
      return { agent: mapAgentRow(byEmail as Row) };
    }
    if (byEmailErr && byEmailErr.code !== 'PGRST116') {
      return { agent: null, error: byEmailErr.message };
    }
  }

  if (byAuthErr && byAuthErr.code !== 'PGRST116') {
    return { agent: null, error: byAuthErr.message };
  }
  return { agent: null };
}

export async function restoreSalesAgentSession(): Promise<SalesAgent | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    const user = data?.session?.user;
    if (error || !user) return null;
    const role = String(user.app_metadata?.role || '').toLowerCase();
    // Only auto-restore reseller sessions (or check linked row cleanly without affecting store owners)
    if (role !== 'reseller' && role !== 'admin') return null;

    const cleanEmail = String(user.email || '').trim().toLowerCase();
    const { agent } = await fetchAuthenticatedSalesAgentProfile(user.id, cleanEmail);
    if (!agent) return null;

    const access = evaluateSalesAgentAccess(agent);
    if (!access.allowed) {
      if (role === 'reseller') {
        await supabase.auth.signOut().catch(() => {});
      }
      return null;
    }
    return agent;
  } catch {
    return null;
  }
}

export async function signOutSalesAgent(): Promise<void> {
  clearCachedPortalRoleState();
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore sign-out network errors
  }
}

export async function authenticateSalesAgent(
  email: string,
  password: string,
  agents: SalesAgent[]
): Promise<{ agent?: SalesAgent; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { error: 'Enter both your email and password.' };
  }

  // Live Supabase mode: sign in via Supabase Auth first because `sales_agents` RLS blocks anon reads.
  if (isSupabaseConfigured && supabase) {
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (authError || !authData?.user) {
      return { error: mapResellerAuthError(authError?.message) };
    }

    const authUser = authData.user;
    const role = String(authUser.app_metadata?.role || '').toLowerCase();
    const { agent, error: profileErr } = await fetchAuthenticatedSalesAgentProfile(
      authUser.id,
      cleanEmail
    );

    if (profileErr && !agent) {
      if (role === 'reseller') {
        await supabase.auth.signOut().catch(() => {});
      }
      return { error: `Could not load sales agent profile: ${profileErr}` };
    }

    const access = evaluateSalesAgentAccess(agent);
    if (!access.allowed || !agent) {
      if (role === 'reseller') {
        await supabase.auth.signOut().catch(() => {});
      }
      return { error: access.error || 'No sales agent account found for this email.' };
    }

    cachePortalRoleHint('reseller');
    return { agent };
  }

  // Offline / local demo mode fallback
  const match = agents.find((a) => a.email.trim().toLowerCase() === cleanEmail);
  const access = evaluateSalesAgentAccess(match);
  if (!access.allowed || !match) {
    return { error: access.error || 'No sales agent account found for this email.' };
  }
  const ok = hashPassword(password) === match.passwordHash;
  if (!ok) {
    return { error: 'Incorrect password. Please try again.' };
  }
  return { agent: match };
}

export interface CreateResellerResult {
  success: boolean;
  agent?: SalesAgent;
  emailSent: boolean;
  emailError?: string;
  staleResendError?: boolean;
  error?: string;
  mode: 'edge_function' | 'fallback';
}

export const CREATE_RESELLER_FN = normalizeEdgeFunctionSlug(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_CREATE_RESELLER_FN,
  'clever-function'
);

export function removeSalesAgentLocal(agentId: string): void {
  const next = readJson<SalesAgent[]>(AGENTS_KEY, []).filter((a) => a.id !== agentId);
  writeJson(AGENTS_KEY, next);
}

export async function invokeCreateReseller(params: {
  name: string;
  email: string;
  phone: string;
  referralCode: string;
  password: string;
}): Promise<CreateResellerResult> {
  const passwordHash = await hashPassword(params.password);
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://duklo.in';

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.functions.invoke(CREATE_RESELLER_FN, {
        body: {
          mode: 'create',
          name: params.name.trim(),
          email: params.email.trim().toLowerCase(),
          phone: params.phone.trim(),
          referral_code: params.referralCode.trim().toUpperCase(),
          password: params.password.trim(),
          password_hash: passwordHash,
          origin,
        },
      });

      if (error) {
        const serverMsg = await extractEdgeErrorMessage(error);
        return {
          success: false,
          emailSent: false,
          emailError: serverMsg || error.message || 'Reseller Edge Function failed.',
          error: serverMsg || error.message || 'Could not create reseller via server.',
          mode: 'edge_function',
        };
      }

      const payload = (data || {}) as Record<string, unknown>;
      if (!payload.success || !payload.reseller) {
        return {
          success: false,
          emailSent: false,
          emailError: payload.email_error ? String(payload.email_error) : undefined,
          error: String(payload.error || 'Could not create reseller.'),
          mode: 'edge_function',
        };
      }

      const saved = mapAgentRow(payload.reseller as Row);
      const existing = readJson<SalesAgent[]>(AGENTS_KEY, []).filter((a) => a.id !== saved.id);
      writeJson(AGENTS_KEY, [saved, ...existing]);

      const rawEmailError = payload.email_error ? String(payload.email_error) : undefined;
      const staleResend = isStaleResendSecretError(rawEmailError);
      return {
        success: true,
        agent: saved,
        emailSent: Boolean(payload.email_sent),
        emailError: rawEmailError
          ? formatResellerEmailError(rawEmailError, CREATE_RESELLER_FN)
          : undefined,
        staleResendError: staleResend || undefined,
        mode: 'edge_function',
      };
    } catch (err) {
      return {
        success: false,
        emailSent: false,
        error: err instanceof Error ? err.message : 'Reseller creation service unreachable.',
        mode: 'edge_function',
      };
    }
  }

  const saved = await createSalesAgent(params);
  return {
    success: true,
    agent: saved,
    emailSent: false,
    emailError: 'Supabase is not connected — welcome email was not sent.',
    mode: 'fallback',
  };
}

export async function invokeResendResellerEmail(agent: SalesAgent): Promise<{
  success: boolean;
  emailSent: boolean;
  emailError?: string;
  staleResendError?: boolean;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      emailSent: false,
      emailError: 'Supabase is not connected — configure SMTP_USER and SMTP_PASS secrets to send emails.',
    };
  }
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://duklo.in';
  try {
    const { data, error } = await supabase.functions.invoke(CREATE_RESELLER_FN, {
      body: {
        mode: 'resend_invite',
        reseller_id: agent.id,
        name: agent.name,
        email: agent.email,
        referral_code: agent.referralCode,
        origin,
      },
    });
    if (error) {
      const serverMsg = await extractEdgeErrorMessage(error);
      const rawErr = serverMsg || error.message || `Could not invoke ${CREATE_RESELLER_FN} function.`;
      return {
        success: false,
        emailSent: false,
        emailError: formatResellerEmailError(rawErr, CREATE_RESELLER_FN),
        staleResendError: isStaleResendSecretError(rawErr) || undefined,
      };
    }
    const payload = (data || {}) as Record<string, unknown>;
    const rawEmailError = payload.email_error ? String(payload.email_error) : undefined;
    const staleResend = isStaleResendSecretError(rawEmailError);
    return {
      success: Boolean(payload.success),
      emailSent: Boolean(payload.email_sent),
      emailError: rawEmailError
        ? formatResellerEmailError(rawEmailError, CREATE_RESELLER_FN)
        : undefined,
      staleResendError: staleResend || undefined,
    };
  } catch (err) {
    const rawErr = err instanceof Error ? err.message : 'Resend request failed.';
    return {
      success: false,
      emailSent: false,
      emailError: formatResellerEmailError(rawErr, CREATE_RESELLER_FN),
      staleResendError: isStaleResendSecretError(rawErr) || undefined,
    };
  }
}

/* ---------------- Verified Store Reviews ---------------- */

export async function fetchStoreReviews(storeId?: string): Promise<StoreReview[]> {
  const local = readJson<StoreReview[]>(REVIEWS_KEY, []);
  const filterLocal = (arr: StoreReview[]) =>
    storeId ? arr.filter((r) => r.storeId === storeId) : arr;
  if (!isSupabaseConfigured || !supabase) return filterLocal(local);
  try {
    let query = supabase
      .from('store_reviews')
      .select(
        'id, store_id, order_id, customer_name, customer_phone, rating, comment, tags, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(200);
    if (storeId) query = query.eq('store_id', storeId);
    const { data, error } = await query;
    if (error) return filterLocal(local);
    const mapped = (data || []).map((r) => mapReviewRow(r as Row));
    if (!storeId) writeJson(REVIEWS_KEY, mapped);
    return mapped;
  } catch {
    return filterLocal(local);
  }
}

export async function submitStoreReview(input: {
  storeId: string;
  orderId: string;
  customerName: string;
  customerPhone: string;
  rating: number;
  comment: string;
  tags: string[];
}): Promise<{ review?: StoreReview; error?: string }> {
  const local = readJson<StoreReview[]>(REVIEWS_KEY, []);
  if (local.some((r) => r.orderId === input.orderId)) {
    return { error: 'You have already submitted a review for this order.' };
  }

  const draft: StoreReview = {
    id: `rev-${Date.now()}`,
    storeId: input.storeId,
    orderId: input.orderId,
    customerName: input.customerName.trim() || 'Verified Customer',
    customerPhone: input.customerPhone.trim(),
    rating: Math.min(5, Math.max(1, Math.round(input.rating))),
    comment: input.comment.trim(),
    tags: input.tags,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('store_reviews')
        .insert({
          store_id: draft.storeId,
          order_id: draft.orderId,
          customer_name: draft.customerName,
          customer_phone: draft.customerPhone,
          rating: draft.rating,
          comment: draft.comment,
          tags: draft.tags,
        })
        .select('*')
        .single();
      if (error) {
        if (error.code === '23505') {
          return { error: 'A review has already been submitted for this order.' };
        }
        // fall through to local save if table isn't migrated yet
      } else if (data) {
        const saved = mapReviewRow(data as Row);
        writeJson(REVIEWS_KEY, [saved, ...local]);
        return { review: saved };
      }
    } catch {
      // fall through
    }
  }

  writeJson(REVIEWS_KEY, [draft, ...local]);
  return { review: draft };
}

export async function deleteStoreReview(reviewId: string): Promise<void> {
  const local = readJson<StoreReview[]>(REVIEWS_KEY, []).filter((r) => r.id !== reviewId);
  writeJson(REVIEWS_KEY, local);
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('store_reviews').delete().eq('id', reviewId);
    } catch {
      // ignore if offline / not migrated
    }
  }
}

/* ---------------- Improvement Notices ---------------- */

export async function fetchImprovementNotices(storeId?: string): Promise<StoreImprovementNotice[]> {
  const local = readJson<StoreImprovementNotice[]>(NOTICES_KEY, []);
  const filterLocal = (arr: StoreImprovementNotice[]) =>
    storeId ? arr.filter((n) => n.storeId === storeId) : arr;
  if (!isSupabaseConfigured || !supabase) return filterLocal(local);
  try {
    let query = supabase
      .from('store_improvement_notices')
      .select(
        'id, store_id, title, message, priority, status, created_by, created_at, updated_at'
      )
      .order('created_at', { ascending: false })
      .limit(200);
    if (storeId) query = query.eq('store_id', storeId);
    const { data, error } = await query;
    if (error) return filterLocal(local);
    const mapped = (data || []).map((r) => mapNoticeRow(r as Row));
    if (!storeId) writeJson(NOTICES_KEY, mapped);
    return mapped;
  } catch {
    return filterLocal(local);
  }
}

export async function createImprovementNotice(params: {
  storeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  createdBy: string;
}): Promise<StoreImprovementNotice> {
  const draft: StoreImprovementNotice = {
    id: `ntc-${Date.now()}`,
    storeId: params.storeId,
    title: params.title.trim(),
    message: params.message.trim(),
    priority: params.priority,
    status: 'open',
    createdBy: params.createdBy || 'Duklo Admin',
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('store_improvement_notices')
        .insert({
          store_id: draft.storeId,
          title: draft.title,
          message: draft.message,
          priority: draft.priority,
          status: 'open',
          created_by: draft.createdBy,
        })
        .select('*')
        .single();
      if (!error && data) {
        const saved = mapNoticeRow(data as Row);
        const list = readJson<StoreImprovementNotice[]>(NOTICES_KEY, []);
        writeJson(NOTICES_KEY, [saved, ...list]);
        return saved;
      }
    } catch {
      // fallback local
    }
  }

  const list = readJson<StoreImprovementNotice[]>(NOTICES_KEY, []);
  writeJson(NOTICES_KEY, [draft, ...list]);
  return draft;
}

export async function updateImprovementNoticeStatus(
  noticeId: string,
  status: NoticeStatus
): Promise<void> {
  const list = readJson<StoreImprovementNotice[]>(NOTICES_KEY, []).map((n) =>
    n.id === noticeId ? { ...n, status, updatedAt: new Date().toISOString() } : n
  );
  writeJson(NOTICES_KEY, list);
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase
        .from('store_improvement_notices')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', noticeId);
    } catch {
      // ignore fallback
    }
  }
}

/* ---------------- Edge Function: admin-create-store ---------------- */

export interface AdminCreateStoreEdgeResult {
  invoked: boolean;
  success: boolean;
  authUserId?: string;
  authCreated?: boolean;
  authAlreadyExists?: boolean;
  emailSent?: boolean;
  emailError?: string | null;
  smtpUserConfigured?: boolean;
  smtpPassConfigured?: boolean;
  store?: Row;
  error?: string;
}

const ADMIN_CREATE_STORE_FN = normalizeEdgeFunctionSlug(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ADMIN_CREATE_STORE_FN,
  'smooth-endpoint'
);

async function extractEdgeErrorMessage(error: unknown): Promise<string | undefined> {
  const errObj = error as {
    context?: Response | { json?: () => Promise<unknown> };
  };
  const ctx = errObj?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const cloned =
        typeof (ctx as Response).clone === 'function' ? (ctx as Response).clone() : ctx;
      const jsonFn = (cloned as { json?: () => Promise<unknown> }).json;
      if (typeof jsonFn === 'function') {
        const body = (await jsonFn.call(cloned)) as { error?: string; message?: string };
        if (body?.error || body?.message) {
          return String(body.error || body.message);
        }
      }
    } catch {
      // ignore non-JSON body
    }
  }
  return undefined;
}

export async function invokeAdminCreateStore(params: {
  mode: 'create' | 'approve' | 'resend_welcome';
  existingStoreId?: string;
  linkExistingAuthUser?: boolean;
  ownerName: string;
  ownerEmail: string;
  tempPassword?: string;
  categoryLabel: string;
  registeredAddress: string;
  mobileNumber: string;
  shop: Shop;
}): Promise<AdminCreateStoreEdgeResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      invoked: false,
      success: false,
      emailSent: false,
      emailError: 'Supabase is not connected yet; running in local mode.',
      smtpUserConfigured: false,
      smtpPassConfigured: false,
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke(ADMIN_CREATE_STORE_FN, {
      body: {
        mode: params.mode,
        existingStoreId: params.existingStoreId,
        linkExistingAuthUser: Boolean(params.linkExistingAuthUser),
        ownerName: params.ownerName,
        ownerEmail: params.ownerEmail.trim().toLowerCase(),
        tempPassword: params.tempPassword,
        categoryLabel: params.categoryLabel,
        registeredAddress: params.registeredAddress,
        mobileNumber: params.mobileNumber,
        store: {
          slug: params.shop.slug,
          name: params.shop.name,
          tagline: params.shop.tagline,
          business_type: params.shop.businessType,
          theme_color: params.shop.themeColor,
          theme_id: params.shop.themeId || null,
          theme_config: params.shop.themeConfig || {},
          hero_image_url: params.shop.heroImageUrl || null,
          phone_whatsapp: params.shop.phoneWhatsApp,
          upi_id: params.shop.upiId,
          address: params.shop.address,
          area: params.shop.area || '',
          city: params.shop.city || '',
          pincode: params.shop.pincode || '',
          is_open: params.shop.isOpen,
          status: params.shop.status,
          plan: params.shop.plan,
          table_count: params.shop.tableCount,
          enable_table_ordering:
            typeof params.shop.enableTableOrdering === 'boolean'
              ? params.shop.enableTableOrdering
              : params.shop.businessType === 'restaurant',
          qr_design: params.shop.qrDesign || {},
        },
        deliverySettings: {
          min_order_amount: params.shop.deliverySettings.minOrderAmount,
          free_delivery_above: params.shop.deliverySettings.freeDeliveryAbove,
          delivery_fee_below_threshold: params.shop.deliverySettings.deliveryFeeBelowThreshold,
          home_delivery_enabled: params.shop.deliverySettings.homeDeliveryEnabled,
          self_pickup_enabled: params.shop.deliverySettings.selfPickupEnabled,
          dine_in_enabled: params.shop.deliverySettings.dineInEnabled,
          estimated_time_minutes: params.shop.deliverySettings.estimatedTimeMinutes,
        },
        loyaltySettings: {
          enabled: params.shop.loyaltySettings.enabled,
          points_per_100: params.shop.loyaltySettings.pointsPer100,
          point_value_inr: params.shop.loyaltySettings.pointValueInr,
          min_points_to_redeem: params.shop.loyaltySettings.minPointsToRedeem,
          max_redeem_percent: params.shop.loyaltySettings.maxRedeemPercent,
        },
      },
    });

    if (error) {
      const serverMsg = await extractEdgeErrorMessage(error);
      return {
        invoked: true,
        success: false,
        emailSent: false,
        emailError: serverMsg || error.message || 'Edge Function invocation failed.',
        error: serverMsg || error.message || 'Edge Function invocation failed.',
      };
    }

    const payload = (data || {}) as Record<string, unknown>;
    if (!payload.success) {
      const errText = String(payload.error || 'Store creation failed on server.');
      return {
        invoked: true,
        success: false,
        emailSent: false,
        emailError: errText,
        smtpUserConfigured:
          typeof payload.smtpUserConfigured === 'boolean' ? payload.smtpUserConfigured : undefined,
        smtpPassConfigured:
          typeof payload.smtpPassConfigured === 'boolean' ? payload.smtpPassConfigured : undefined,
        error: errText,
      };
    }

    return {
      invoked: true,
      success: true,
      authUserId: payload.authUserId ? String(payload.authUserId) : undefined,
      authCreated: Boolean(payload.authCreated),
      authAlreadyExists: Boolean(payload.authAlreadyExists),
      emailSent: Boolean(payload.emailSent),
      emailError: payload.emailError ? String(payload.emailError) : null,
      smtpUserConfigured:
        typeof payload.smtpUserConfigured === 'boolean' ? payload.smtpUserConfigured : undefined,
      smtpPassConfigured:
        typeof payload.smtpPassConfigured === 'boolean' ? payload.smtpPassConfigured : undefined,
      store: (payload.store as Row) || undefined,
    };
  } catch (err) {
    const errText = err instanceof Error ? err.message : 'Edge Function unreachable.';
    return {
      invoked: false,
      success: false,
      emailSent: false,
      emailError: errText,
      error: errText,
    };
  }
}
