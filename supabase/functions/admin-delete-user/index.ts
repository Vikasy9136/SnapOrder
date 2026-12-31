// Supabase Edge Function: admin-delete-user
// Permanently deletes a Reseller (sales_agents), Store (shops), or Auth-only account
// along with its Supabase Auth user (auth.users) so the email address can be reused.
//
// Required Supabase Edge Function Secrets:
//   - SUPABASE_URL (auto-provided by Supabase)
//   - SUPABASE_SERVICE_ROLE_KEY (Server-side only — NEVER expose to client)
// Optional:
//   - SITE_URL, ALLOWED_ORIGINS
//
// SECURITY:
//   - Strictly verifies caller is an authenticated Super Admin (app_metadata.role === 'admin').
//   - Prevents Super Admin from deleting their own Auth account or another Super Admin.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function safeUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // ignore malformed URL
  }
  return fallback;
}

function isOriginAllowed(origin: string, allowedList: string[]): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedList.includes(normalized)) return true;

  for (const pattern of allowedList) {
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
      if (new RegExp(`^${escaped}$`, 'i').test(normalized)) return true;
    }
  }

  try {
    const parsed = new URL(normalized);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.run.app') &&
      (parsed.hostname.startsWith('ais-dev-') || parsed.hostname.startsWith('ais-pre-'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function safeDeleteProfile(
  admin: ReturnType<typeof createClient>,
  authUserId: string
): Promise<void> {
  if (!isUuid(authUserId)) return;
  try {
    await admin.from('profiles').delete().eq('id', authUserId);
  } catch {
    // profiles table may not exist in all deployments
  }
}

Deno.serve(async (req: Request) => {
  const siteUrl = safeUrl((Deno.env.get('SITE_URL') || '').trim(), 'https://duklo-app.ai.studio');
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set([siteUrl, 'https://duklo-app.ai.studio', 'https://duklo.in', 'https://www.duklo.in', ...extraOrigins].filter(Boolean))
  );
  const allowOriginHeader = isOriginAllowed(reqOrigin, allowedOrigins) ? reqOrigin : siteUrl;

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOriginHeader,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed.' }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
    const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
    const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { success: false, error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY.' },
        500,
        corsHeaders
      );
    }

    // 1. Verify caller is an authenticated Super Admin
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse({ success: false, error: 'Authentication required.' }, 401, corsHeaders);
    }

    const callerClient = createClient(supabaseUrl, anonKey || serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !callerData?.user) {
      return jsonResponse(
        { success: false, error: 'Invalid or expired admin session.' },
        401,
        corsHeaders
      );
    }

    const callerRole = String(callerData.user.app_metadata?.role || '').toLowerCase();
    if (callerRole !== 'admin') {
      return jsonResponse(
        { success: false, error: 'Forbidden: Super Admin access required.' },
        403,
        corsHeaders
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = (await req.json()) as {
      target_type?: 'reseller' | 'store' | 'auth_only';
      record_id?: string;
      auth_user_id?: string;
      fallback_email?: string;
    };

    const targetType = body.target_type;
    const recordId = String(body.record_id || '').trim();
    let authUserId = String(body.auth_user_id || '').trim();
    const fallbackEmail = String(body.fallback_email || '').trim().toLowerCase();

    if (targetType !== 'reseller' && targetType !== 'store' && targetType !== 'auth_only') {
      return jsonResponse(
        { success: false, error: 'target_type must be reseller, store, or auth_only.' },
        400,
        corsHeaders
      );
    }

    const warnings: string[] = [];
    let dbDeleted = false;
    let authDeleted = false;
    let unlinkedQrCount = 0;

    // Helper: delete auth user safely (blocking self/admin delete)
    const deleteAuthAccount = async (targetAuthId: string, emailHint?: string): Promise<boolean> => {
      let resolvedId = isUuid(targetAuthId) ? targetAuthId : '';

      if (!resolvedId && emailHint) {
        const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const found = listData?.users?.find(
          (u) => String(u.email || '').trim().toLowerCase() === emailHint
        );
        if (found) resolvedId = found.id;
      }

      if (!resolvedId) {
        warnings.push('No linked Supabase Auth user was found to delete.');
        return false;
      }

      if (resolvedId === callerData.user.id) {
        warnings.push('Refused to delete your own Super Admin Auth account.');
        return false;
      }

      const { data: userLookup, error: lookupErr } = await admin.auth.admin.getUserById(resolvedId);
      if (lookupErr || !userLookup?.user) {
        warnings.push('Linked Supabase Auth account was already removed or not found.');
        return false;
      }

      const targetRole = String(userLookup.user.app_metadata?.role || '').toLowerCase();
      if (targetRole === 'admin') {
        warnings.push('Refused to delete a Super Admin Auth account.');
        return false;
      }

      await safeDeleteProfile(admin, resolvedId);

      const { error: delAuthErr } = await admin.auth.admin.deleteUser(resolvedId);
      if (delAuthErr) {
        warnings.push(`Auth deletion warning: ${delAuthErr.message}`);
        return false;
      }
      return true;
    };

    if (targetType === 'auth_only') {
      if (!isUuid(authUserId)) {
        return jsonResponse(
          { success: false, error: 'Valid auth_user_id UUID is required.' },
          400,
          corsHeaders
        );
      }
      if (authUserId === callerData.user.id) {
        return jsonResponse(
          { success: false, error: 'You cannot delete your own Super Admin account.' },
          403,
          corsHeaders
        );
      }
      authDeleted = await deleteAuthAccount(authUserId, fallbackEmail);
      return jsonResponse(
        {
          success: authDeleted,
          target_type: targetType,
          db_deleted: false,
          auth_deleted: authDeleted,
          ...(warnings.length > 0 ? { warning: warnings.join(' | ') } : {}),
        },
        authDeleted ? 200 : 400,
        corsHeaders
      );
    }

    if (targetType === 'reseller') {
      if (!recordId) {
        return jsonResponse(
          { success: false, error: 'record_id is required to delete a reseller.' },
          400,
          corsHeaders
        );
      }

      let resellerEmail = fallbackEmail;
      if (isUuid(recordId)) {
        const { data: resellerRow } = await admin
          .from('sales_agents')
          .select('id, auth_user_id, email')
          .eq('id', recordId)
          .maybeSingle();

        if (resellerRow) {
          if (!authUserId && resellerRow.auth_user_id) {
            authUserId = String(resellerRow.auth_user_id);
          }
          if (!resellerEmail && resellerRow.email) {
            resellerEmail = String(resellerRow.email).trim().toLowerCase();
          }
        }
      }

      // Guard against self-deletion before modifying DB
      if (authUserId && authUserId === callerData.user.id) {
        return jsonResponse(
          { success: false, error: 'You cannot delete your own Super Admin account.' },
          403,
          corsHeaders
        );
      }

      // 1. Unlink dependent QR assigned_by / assigned_by_agent_id so FKs never block delete
      if (isUuid(recordId)) {
        try {
          await admin
            .from('qr_codes')
            .update({ assigned_by_agent_id: null, updated_at: new Date().toISOString() })
            .eq('assigned_by_agent_id', recordId);
        } catch {
          // ignore if qr_codes not yet migrated
        }
        try {
          await admin
            .from('shops')
            .update({ onboarded_by_agent_id: null, updated_at: new Date().toISOString() })
            .eq('onboarded_by_agent_id', recordId);
        } catch {
          // ignore optional column
        }
      }
      if (isUuid(authUserId)) {
        try {
          await admin
            .from('qr_codes')
            .update({ assigned_by: null, updated_at: new Date().toISOString() })
            .eq('assigned_by', authUserId);
        } catch {
          // ignore if qr_codes not yet migrated
        }
      }

      // 2. Delete from public.sales_agents
      if (isUuid(recordId)) {
        const { error: delResellerErr } = await admin
          .from('sales_agents')
          .delete()
          .eq('id', recordId);
        if (delResellerErr) {
          return jsonResponse(
            {
              success: false,
              target_type: targetType,
              db_deleted: false,
              auth_deleted: false,
              error: `Could not delete reseller record: ${delResellerErr.message}`,
            },
            500,
            corsHeaders
          );
        }
        dbDeleted = true;
      }

      // 3. Delete profile & Supabase Auth user
      authDeleted = await deleteAuthAccount(authUserId, resellerEmail);

      return jsonResponse(
        {
          success: true,
          target_type: targetType,
          db_deleted: dbDeleted,
          auth_deleted: authDeleted,
          ...(warnings.length > 0 ? { warning: warnings.join(' | ') } : {}),
        },
        200,
        corsHeaders
      );
    }

    // targetType === 'store'
    if (!isUuid(recordId)) {
      return jsonResponse(
        { success: false, error: 'Valid store record_id UUID is required.' },
        400,
        corsHeaders
      );
    }

    const { data: shopRow, error: shopFetchErr } = await admin
      .from('shops')
      .select('id, name, slug, owner_id, owner_email')
      .eq('id', recordId)
      .maybeSingle();

    if (shopFetchErr) {
      return jsonResponse(
        { success: false, error: `Store lookup failed: ${shopFetchErr.message}` },
        500,
        corsHeaders
      );
    }
    if (!shopRow) {
      return jsonResponse({ success: false, error: 'Store not found.' }, 404, corsHeaders);
    }

    if (!authUserId && shopRow.owner_id) {
      authUserId = String(shopRow.owner_id);
    }
    const ownerEmail = fallbackEmail || String(shopRow.owner_email || '').trim().toLowerCase();

    if (authUserId && authUserId === callerData.user.id) {
      return jsonResponse(
        {
          success: false,
          error: 'This store is linked to your own Super Admin Auth account. Reassign owner before deleting.',
        },
        403,
        corsHeaders
      );
    }

    // 1. Unlink assigned pre-printed QR codes so standees become reusable
    try {
      const { data: unlinkedRows } = await admin
        .from('qr_codes')
        .update({
          store_id: null,
          table_number: null,
          status: 'unassigned',
          assigned_by: null,
          assigned_role: null,
          assigned_by_agent_id: null,
          assigned_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('store_id', recordId)
        .select('id');
      unlinkedQrCount = Array.isArray(unlinkedRows) ? unlinkedRows.length : 0;
    } catch {
      warnings.push('Could not unlink QR codes automatically.');
    }

    // 2. Clear referred_by_store_id on other stores & delete related rows in referrals
    try {
      await admin
        .from('shops')
        .update({ referred_by_store_id: null })
        .eq('referred_by_store_id', recordId);
    } catch {
      // column may not exist before migration
    }
    try {
      await admin
        .from('referrals')
        .delete()
        .or(`referrer_store_id.eq.${recordId},referee_store_id.eq.${recordId}`);
    } catch {
      // referrals table may not exist before migration
    }

    // 3. Delete store_push_subscriptions for that store
    try {
      await admin.from('store_push_subscriptions').delete().eq('store_id', recordId);
    } catch {
      // optional table
    }

    // 4. Delete row from public.shops (child orders/products/loyalty/offers cascade)
    const { error: delShopErr } = await admin.from('shops').delete().eq('id', recordId);
    if (delShopErr) {
      return jsonResponse(
        {
          success: false,
          target_type: targetType,
          db_deleted: false,
          auth_deleted: false,
          error: `Could not delete store from database: ${delShopErr.message}`,
        },
        500,
        corsHeaders
      );
    }
    dbDeleted = true;

    // 5. Delete owner profile & Supabase Auth account (only if not shared by another shop)
    if (isUuid(authUserId)) {
      const { data: otherShops } = await admin
        .from('shops')
        .select('id')
        .eq('owner_id', authUserId)
        .limit(1);

      if (otherShops && otherShops.length > 0) {
        warnings.push(
          'Owner Auth account is linked to another store, so login was preserved.'
        );
      } else {
        authDeleted = await deleteAuthAccount(authUserId, ownerEmail);
      }
    } else if (ownerEmail) {
      authDeleted = await deleteAuthAccount('', ownerEmail);
    } else {
      warnings.push('No owner Auth account was linked to this store.');
    }

    return jsonResponse(
      {
        success: true,
        target_type: targetType,
        db_deleted: dbDeleted,
        auth_deleted: authDeleted,
        unlinked_qr_count: unlinkedQrCount,
        ...(warnings.length > 0 ? { warning: warnings.join(' | ') } : {}),
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('[ADMIN_DELETE_USER_ERROR]', msg);
    return jsonResponse({ success: false, error: msg }, 500, corsHeaders);
  }
});
