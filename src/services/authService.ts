import type { User as SupabaseUser } from '@supabase/supabase-js';
import { createEphemeralSupabaseClient, isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AuthUser, Shop, UserRole } from '../types';
import { isValidEmail, normalizeEmail } from '../utils/auth';
import {
  extractRetryAfterSeconds,
  formatSupabasePasswordResetError,
  isRateLimitAuthError,
  resolvePasswordResetRedirectUrl,
} from '../utils/authRedirect';
import {
  cachePortalRoleHint,
  clearCachedPortalRoleState,
  normalizePortalRole,
} from '../utils/pwaAuth';

/**
 * Pure role & AuthUser resolver from a verified Supabase Auth user.
 * SECURITY: Only reads `app_metadata.role` (server/admin managed), NEVER `user_metadata`.
 */
export function resolveSupabaseAuthUser(
  sbUser: SupabaseUser,
  shops: Shop[] = []
): AuthUser {
  const appMeta = (sbUser.app_metadata || {}) as Record<string, unknown>;
  const userMeta = (sbUser.user_metadata || {}) as Record<string, unknown>;

  const rawRole = typeof appMeta.role === 'string' ? appMeta.role : '';
  const normalizedRole = normalizePortalRole(rawRole);
  const role: UserRole =
    normalizedRole === 'admin'
      ? 'admin'
      : normalizedRole === 'reseller'
        ? 'reseller'
        : 'owner';

  const ownedShop = shops.find((s) => s.ownerId && s.ownerId === sbUser.id);
  const metaShopSlug =
    typeof appMeta.shop_slug === 'string' && appMeta.shop_slug.trim()
      ? appMeta.shop_slug.trim().toLowerCase()
      : undefined;

  const displayName =
    typeof userMeta.name === 'string' && userMeta.name.trim()
      ? userMeta.name.trim()
      : typeof userMeta.full_name === 'string' && userMeta.full_name.trim()
        ? userMeta.full_name.trim()
        : (sbUser.email || '').split('@')[0] || 'Duklo User';

  const mustChangePassword =
    role === 'owner' &&
    (userMeta.must_change_password === true || ownedShop?.mustChangePassword === true);

  return {
    id: sbUser.id,
    name: displayName,
    email: normalizeEmail(sbUser.email || ''),
    role,
    shopSlug: role === 'owner' ? ownedShop?.slug || metaShopSlug : undefined,
    passwordHash: '',
    mustChangePassword,
    createdAt: sbUser.created_at || new Date().toISOString(),
    authSource: 'supabase',
  };
}

/**
 * Look up the shop slug(s) linked to a Supabase Auth owner user ID directly in DB.
 */
async function lookupOwnedShopSlug(userId: string): Promise<string | undefined> {
  if (!isSupabaseConfigured || !supabase) return undefined;
  const { data, error } = await supabase
    .from('shops')
    .select('slug')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) return undefined;
  return String((data as { slug?: unknown }).slug || '') || undefined;
}

export async function hydrateSupabaseAuthUser(
  sbUser: SupabaseUser,
  shops: Shop[] = []
): Promise<AuthUser> {
  const base = resolveSupabaseAuthUser(sbUser, shops);
  if (base.role === 'owner' && !base.shopSlug) {
    const dbSlug = await lookupOwnedShopSlug(sbUser.id);
    if (dbSlug) {
      return { ...base, shopSlug: dbSlug };
    }
  }
  return base;
}

export async function getCurrentSupabaseUser(shops: Shop[] = []): Promise<AuthUser | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) return null;
  return hydrateSupabaseAuthUser(data.session.user, shops);
}

export async function signInWithSupabase(
  email: string,
  password: string,
  options?: {
    requireRole?: UserRole;
    requireShopSlug?: string;
    shops?: Shop[];
  }
): Promise<{ user?: AuthUser; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase Auth is not configured.' };
  }

  const normEmail = normalizeEmail(email);
  if (!isValidEmail(normEmail)) {
    return { error: 'Enter a valid email address.' };
  }
  if (!password) {
    return { error: 'Enter your password.' };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normEmail,
    password,
  });

  if (error || !data.user) {
    return {
      error: error?.message || 'Invalid email or password. Please try again.',
    };
  }

  const user = await hydrateSupabaseAuthUser(data.user, options?.shops || []);

  if (options?.requireRole === 'admin' && user.role !== 'admin') {
    await supabase.auth.signOut();
    return {
      error:
        'Your login worked, but this account does not have Super Admin access yet. Please grant the Admin role in your Supabase SQL Editor and sign in again.',
    };
  }

  if (
    options?.requireShopSlug &&
    user.role === 'owner' &&
    user.shopSlug !== options.requireShopSlug
  ) {
    await supabase.auth.signOut();
    return {
      error: user.shopSlug
        ? 'This login belongs to a different store. Please use the assigned owner account for this shop.'
        : 'This account is not linked to this store yet. Ask the Super Admin to assign your User ID as the store owner.',
    };
  }

  cachePortalRoleHint(user.role);
  return { user };
}

export async function signOutFromSupabase(): Promise<void> {
  clearCachedPortalRoleState();
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.auth.signOut();
}

export async function sendSupabasePasswordReset(
  email: string,
  redirectPath = '/auth?mode=reset'
): Promise<{ error?: string; rateLimited?: boolean; retryAfterSeconds?: number }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase Auth is not configured.' };
  }
  const normEmail = normalizeEmail(email);
  if (!isValidEmail(normEmail)) {
    return { error: 'Enter a valid account email address.' };
  }
  const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const redirectTo = resolvePasswordResetRedirectUrl({
    redirectPath,
    configuredSiteUrl: metaEnv?.VITE_SITE_URL,
    windowOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
  });
  const { error } = await supabase.auth.resetPasswordForEmail(normEmail, { redirectTo });
  if (error) {
    const errMeta = error as { message?: string; status?: number; code?: string };
    const rateLimited = isRateLimitAuthError(errMeta);
    return {
      error: formatSupabasePasswordResetError(errMeta),
      rateLimited,
      retryAfterSeconds: rateLimited ? extractRetryAfterSeconds(errMeta.message) : undefined,
    };
  }
  return {};
}

export async function updateSupabasePassword(
  newPassword: string,
  shops: Shop[] = []
): Promise<{ user?: AuthUser; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase Auth is not configured.' };
  }
  if (newPassword.length < 6) {
    return { error: 'New password must be at least 6 characters long.' };
  }
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error || !data.user) {
    return {
      error:
        error?.message ||
        'Reset session expired or invalid. Request a new password reset email.',
    };
  }
  const user = await hydrateSupabaseAuthUser(data.user, shops);
  return { user };
}

/**
 * Verifies the owner's current/temporary password, updates it to the new strong password,
 * and clears `must_change_password` in Supabase Auth user_metadata.
 */
export async function updateSupabasePasswordWithGateClear(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
  shops?: Shop[];
}): Promise<{ user?: AuthUser; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase Auth is not configured.' };
  }
  const normEmail = normalizeEmail(params.email);
  const ephemeral = createEphemeralSupabaseClient();

  if (ephemeral) {
    // 1. Verify the current/temporary password on an isolated client so we never
    //    clobber the active session if the user mistypes it.
    //    IMPORTANT: Never call ephemeral.auth.signOut() with default scope ('global'),
    //    because global sign-out revokes the owner's main Auth session and causes
    //    "Auth session missing!" on the very next updateUser() call.
    const { data: verifyData, error: verifyErr } = await ephemeral.auth.signInWithPassword({
      email: normEmail,
      password: params.currentPassword,
    });
    if (verifyErr || !verifyData.session || !verifyData.user) {
      return {
        error: 'Current / temporary password is incorrect. Please check your welcome email.',
      };
    }

    // 2. Update the password and clear must_change_password on the guaranteed-live
    //    verified session (works even if the main browser session expired while
    //    the owner switched apps on mobile to copy their temporary password).
    const { data: updateData, error: updateErr } = await ephemeral.auth.updateUser({
      password: params.newPassword,
      data: { must_change_password: false },
    });
    if (updateErr || !updateData.user) {
      return { error: updateErr?.message || 'Could not update your password. Please try again.' };
    }

    // 3. Hand the fresh valid session back to the main Supabase client so the owner
    //    stays cleanly authenticated when entering the dashboard.
    const { data: freshSessionData } = await ephemeral.auth.getSession();
    const freshSession = freshSessionData.session || verifyData.session;
    const { error: setSessionErr } = await supabase.auth.setSession({
      access_token: freshSession.access_token,
      refresh_token: freshSession.refresh_token,
    });
    if (setSessionErr) {
      // Fallback: if Supabase rotated/invalidated the old token on password change,
      // establish a brand-new session with the new password directly.
      const { error: reSignInErr } = await supabase.auth.signInWithPassword({
        email: normEmail,
        password: params.newPassword,
      });
      if (reSignInErr) {
        return {
          error:
            'Your password was updated, but we could not refresh your session. Please sign in with your new password.',
        };
      }
    }

    const hydrated = await hydrateSupabaseAuthUser(updateData.user, params.shops || []);
    return { user: { ...hydrated, mustChangePassword: false } };
  }

  // Fallback path if ephemeral client cannot be created
  const { data: sessionCheck } = await supabase.auth.getSession();
  if (!sessionCheck.session) {
    const { error: reauthErr } = await supabase.auth.signInWithPassword({
      email: normEmail,
      password: params.currentPassword,
    });
    if (reauthErr) {
      return {
        error: 'Current / temporary password is incorrect. Please check your welcome email.',
      };
    }
  }

  const { data, error } = await supabase.auth.updateUser({
    password: params.newPassword,
    data: { must_change_password: false },
  });
  if (error || !data.user) {
    return { error: error?.message || 'Could not update your password. Please try again.' };
  }
  const hydrated = await hydrateSupabaseAuthUser(data.user, params.shops || []);
  return { user: { ...hydrated, mustChangePassword: false } };
}

/**
 * Creates a new Supabase Auth owner account using an isolated non-persisted client
 * so the Super Admin's active session is never overwritten or signed out.
 */
export async function provisionOwnerAccountAsAdmin(params: {
  name: string;
  email: string;
  password: string;
  shopSlug: string;
}): Promise<{ userId?: string; created?: boolean; alreadyExists?: boolean; error?: string }> {
  const ephemeral = createEphemeralSupabaseClient();
  if (!ephemeral) {
    return { error: 'Supabase is not configured.' };
  }
  const normEmail = normalizeEmail(params.email);
  const { data, error } = await ephemeral.auth.signUp({
    email: normEmail,
    password: params.password,
    options: {
      data: {
        name: params.name.trim(),
        full_name: params.name.trim(),
        must_change_password: true,
        onboarded_shop_slug: params.shopSlug,
      },
    },
  });
  if (error) {
    const lower = (error.message || '').toLowerCase();
    if (lower.includes('already registered') || lower.includes('already exists')) {
      return { alreadyExists: true };
    }
    return { error: error.message || 'Could not create owner auth account.' };
  }
  // Immediately clear only the ephemeral local session so no other session is revoked
  await ephemeral.auth.signOut({ scope: 'local' });
  return {
    userId: data.user?.id,
    created: Boolean(data.user?.id),
  };
}

export function subscribeToSupabaseAuth(
  callback: (event: string, sbUser: SupabaseUser | null) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session?.user ?? null);
  });
  return () => {
    data.subscription.unsubscribe();
  };
}

/* ------------------ Super Admin Dynamic Account Management ------------------ */

interface PortalUserRpcRow {
  id: string;
  email: string;
  full_name: string;
  role: string;
  shop_id: string | null;
  shop_slug: string | null;
  shop_name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
}

export function mapPortalUserRpcRow(row: PortalUserRpcRow): AuthUser {
  return {
    id: String(row.id),
    name: String(row.full_name || row.email.split('@')[0] || 'User'),
    email: normalizeEmail(String(row.email || '')),
    role: row.role === 'admin' ? 'admin' : 'owner',
    shopId: row.shop_id ? String(row.shop_id) : undefined,
    shopSlug: row.shop_slug ? String(row.shop_slug) : undefined,
    passwordHash: '',
    createdAt: String(row.created_at || new Date().toISOString()),
    lastSignInAt: row.last_sign_in_at ? String(row.last_sign_in_at) : undefined,
    authSource: 'supabase',
  };
}

export async function fetchSupabasePortalUsers(): Promise<{
  users: AuthUser[];
  rpcMissing?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { users: [] };
  }
  const { data, error } = await supabase.rpc('admin_list_portal_users');
  if (error) {
    const code = (error as { code?: string }).code || '';
    const msg = error.message || '';
    if (
      code === '42883' ||
      code === 'PGRST202' ||
      msg.includes('admin_list_portal_users')
    ) {
      return { users: [], rpcMissing: true };
    }
    return { users: [], error: msg || 'Failed to load portal accounts.' };
  }
  const rows = Array.isArray(data) ? (data as PortalUserRpcRow[]) : [];
  return { users: rows.map(mapPortalUserRpcRow) };
}

export async function setSupabaseUserRole(
  targetUserId: string,
  newRole: UserRole,
  targetShopId?: string | null
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase is not configured.' };
  }
  const { error } = await supabase.rpc('admin_set_user_role', {
    target_user_id: targetUserId,
    new_role: newRole,
    target_shop_id: targetShopId || null,
  });
  if (error) return { error: error.message };
  return {};
}

export async function assignShopOwnerByEmail(
  targetShopId: string,
  ownerEmail: string
): Promise<{ ownerId?: string | null; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase is not configured.' };
  }
  const { data, error } = await supabase.rpc('admin_assign_shop_owner', {
    target_shop_id: targetShopId,
    owner_email: normalizeEmail(ownerEmail),
  });
  if (error) return { error: error.message };
  return { ownerId: data ? String(data) : null };
}

export async function updateOwnSupabaseProfile(input: {
  name: string;
  password?: string;
}): Promise<{ user?: AuthUser; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase is not configured.' };
  }
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    return { error: 'Name must be at least 2 characters long.' };
  }
  if (input.password && input.password.length < 6) {
    return { error: 'New password must be at least 6 characters long.' };
  }
  const payload: { data: { name: string }; password?: string } = {
    data: { name: cleanName },
  };
  if (input.password) {
    payload.password = input.password;
  }
  const { data, error } = await supabase.auth.updateUser(payload);
  if (error || !data.user) {
    return { error: error?.message || 'Could not update your profile.' };
  }
  return { user: resolveSupabaseAuthUser(data.user) };
}

