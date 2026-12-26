import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { normalizeEdgeFunctionSlug } from '../utils/edgeFunction';

const ADMIN_DELETE_FN = normalizeEdgeFunctionSlug(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ADMIN_DELETE_USER_FN,
  'admin-delete-user'
);

export interface AdminPermanentDeleteResult {
  invoked: boolean;
  success: boolean;
  targetType: 'reseller' | 'store' | 'auth_only';
  dbDeleted: boolean;
  authDeleted: boolean;
  unlinkedQrCount?: number;
  warning?: string;
  error?: string;
}

async function extractEdgeError(error: unknown): Promise<string | undefined> {
  const ctx = (error as { context?: Response | { json?: () => Promise<unknown> } })?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const cloned =
        typeof (ctx as Response).clone === 'function' ? (ctx as Response).clone() : ctx;
      const body = (await (cloned as { json: () => Promise<unknown> }).json()) as {
        error?: string;
        warning?: string;
        message?: string;
      };
      if (body?.error || body?.message) {
        return String(body.error || body.message);
      }
    } catch {
      // ignore non-JSON body
    }
  }
  return undefined;
}

export async function invokeAdminPermanentDelete(params: {
  targetType: 'reseller' | 'store' | 'auth_only';
  recordId?: string;
  authUserId?: string;
  fallbackEmail?: string;
}): Promise<AdminPermanentDeleteResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      invoked: false,
      success: true,
      targetType: params.targetType,
      dbDeleted: true,
      authDeleted: false,
      warning: 'Running in local preview mode — Supabase Auth account was not deleted.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke(ADMIN_DELETE_FN, {
      body: {
        target_type: params.targetType,
        record_id: params.recordId,
        auth_user_id: params.authUserId,
        fallback_email: params.fallbackEmail,
      },
    });

    if (error) {
      const serverMsg = await extractEdgeError(error);
      return {
        invoked: true,
        success: false,
        targetType: params.targetType,
        dbDeleted: false,
        authDeleted: false,
        error: serverMsg || error.message || 'Permanent delete Edge Function failed.',
      };
    }

    const payload = (data || {}) as Record<string, unknown>;
    return {
      invoked: true,
      success: Boolean(payload.success),
      targetType: params.targetType,
      dbDeleted: Boolean(payload.db_deleted),
      authDeleted: Boolean(payload.auth_deleted),
      unlinkedQrCount:
        payload.unlinked_qr_count !== undefined ? Number(payload.unlinked_qr_count) : undefined,
      warning: payload.warning ? String(payload.warning) : undefined,
      error: payload.error ? String(payload.error) : undefined,
    };
  } catch (err) {
    return {
      invoked: false,
      success: false,
      targetType: params.targetType,
      dbDeleted: false,
      authDeleted: false,
      error: err instanceof Error ? err.message : 'Delete service unreachable.',
    };
  }
}
