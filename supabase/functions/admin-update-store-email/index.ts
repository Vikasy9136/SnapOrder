// Supabase Edge Function: admin-update-store-email
// Securely overrides a store owner's login email in BOTH Supabase Auth and public.shops,
// optionally resets a temporary password with must_change_password = true, and records an
// immutable audit log entry in public.store_email_audit_logs.
//
// SECURITY: SUPABASE_SERVICE_ROLE_KEY is read ONLY from server-side Deno.env.
//           Never expose it in client-side code.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  const allowedOrigin = Deno.env.get('SITE_URL') || '*';
  const corsHeaders = {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'Server environment is missing SUPABASE_SERVICE_ROLE_KEY.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Verify caller is an authenticated Super Admin
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return new Response(JSON.stringify({ error: 'Authentication required.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerClient = createClient(supabaseUrl, anonKey || serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !callerData?.user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerRole = String(callerData.user.app_metadata?.role || '').toLowerCase();
    if (callerRole !== 'admin') {
      return new Response(JSON.stringify({ error: 'Forbidden: Super Admin access required.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Parse & validate payload
    const body = (await req.json()) as {
      storeId?: string;
      newEmail?: string;
      oldEmail?: string;
      reason?: string;
      resetPassword?: boolean;
      tempPassword?: string;
    };

    const storeId = String(body.storeId || '').trim();
    const newEmail = String(body.newEmail || '').trim().toLowerCase();
    const reason = String(body.reason || '').trim().slice(0, 500);
    const resetPassword = Boolean(body.resetPassword);
    const tempPassword = String(body.tempPassword || '').trim();

    if (!isUuid(storeId)) {
      return new Response(JSON.stringify({ error: 'Valid storeId UUID is required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!isValidEmail(newEmail)) {
      return new Response(JSON.stringify({ error: 'Enter a valid new owner email address.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (resetPassword && tempPassword.length < 8) {
      return new Response(
        JSON.stringify({ error: 'Temporary password must be at least 8 characters long.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 3. Load target store & ensure email uniqueness across shops
    const { data: shopRow, error: shopErr } = await admin
      .from('shops')
      .select('id, name, slug, owner_id, owner_email')
      .eq('id', storeId)
      .maybeSingle();

    if (shopErr || !shopRow) {
      return new Response(JSON.stringify({ error: 'Store not found.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const resolvedOldEmail = String(shopRow.owner_email || body.oldEmail || '')
      .trim()
      .toLowerCase();
    if (resolvedOldEmail && resolvedOldEmail === newEmail) {
      return new Response(
        JSON.stringify({ error: 'New email must be different from the current owner email.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: dupShop } = await admin
      .from('shops')
      .select('id, name, slug')
      .neq('id', storeId)
      .ilike('owner_email', newEmail)
      .maybeSingle();

    if (dupShop) {
      return new Response(
        JSON.stringify({
          error: `Email ${newEmail} is already assigned to store "${dupShop.name}".`,
        }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Resolve & override user in Supabase Auth
    let targetUserId: string | null = shopRow.owner_id ? String(shopRow.owner_id) : null;
    let existingUserMeta: Record<string, unknown> = {};

    if (targetUserId) {
      const { data: authUserRes } = await admin.auth.admin.getUserById(targetUserId);
      if (authUserRes?.user) {
        existingUserMeta = (authUserRes.user.user_metadata || {}) as Record<string, unknown>;
      } else {
        targetUserId = null;
      }
    }

    let authUpdated = false;
    if (targetUserId) {
      const updatePayload: {
        email: string;
        email_confirm: boolean;
        password?: string;
        user_metadata?: Record<string, unknown>;
      } = {
        email: newEmail,
        email_confirm: true,
      };
      if (resetPassword && tempPassword) {
        updatePayload.password = tempPassword;
        updatePayload.user_metadata = {
          ...existingUserMeta,
          must_change_password: true,
        };
      }

      const { error: authUpdateErr } = await admin.auth.admin.updateUserById(
        targetUserId,
        updatePayload
      );
      if (authUpdateErr) {
        return new Response(
          JSON.stringify({ error: `Supabase Auth override failed: ${authUpdateErr.message}` }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      authUpdated = true;
    }

    // 5. Override public.shops record (gracefully handle optional columns)
    const shopPatch: Record<string, unknown> = {
      owner_email: newEmail,
      updated_at: new Date().toISOString(),
    };
    if (resetPassword) {
      shopPatch.must_change_password = true;
    }
    const { error: shopUpdateErr } = await admin
      .from('shops')
      .update(shopPatch)
      .eq('id', storeId);

    if (shopUpdateErr) {
      return new Response(
        JSON.stringify({ error: `Failed to update store email: ${shopUpdateErr.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 6. Insert Audit Log row
    const updatedBy = String(callerData.user.email || callerData.user.id);
    const updatedAt = new Date().toISOString();
    const { data: auditRow, error: auditErr } = await admin
      .from('store_email_audit_logs')
      .insert({
        store_id: storeId,
        old_email: resolvedOldEmail || 'unassigned',
        new_email: newEmail,
        reason: reason || 'Updated by Super Admin',
        updated_by: updatedBy,
        updated_at: updatedAt,
      })
      .select('*')
      .single();

    return new Response(
      JSON.stringify({
        ok: true,
        authUpdated,
        storeId,
        oldEmail: resolvedOldEmail,
        newEmail,
        mustChangePassword: resetPassword,
        auditLog: auditErr ? null : auditRow,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Unexpected server error.',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
