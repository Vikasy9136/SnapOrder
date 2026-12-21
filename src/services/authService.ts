import type { User as SupabaseUser } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AuthUser, Shop, UserRole } from '../types';
import { isValidEmail, normalizeEmail } from '../utils/auth';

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

  const rawRole = typeof appMeta.role === 'string' ? appMeta.role.toLowerCase() : '';
  const role: UserRole = rawRole === 'admin' ? 'admin' : 'owner';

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
        : (sbUser.email || '').split('@')[0] || 'SnapOrder User';

  return {
    id: sbUser.id,
    name: displayName,
    email: normalizeEmail(sbUser.email || ''),
    role,
    shopSlug: role === 'owner' ? ownedShop?.slug || metaShopSlug : undefined,
    passwordHash: '',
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
        'This account is not a Super Admin. Assign app_metadata.role = "admin" in Supabase or sign in as a Shop Owner.',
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

  return { user };
}

export async function signOutFromSupabase(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.auth.signOut();
}

export async function sendSupabasePasswordReset(
  email: string,
  redirectPath = '/auth?mode=reset'
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Supabase Auth is not configured.' };
  }
  const normEmail = normalizeEmail(email);
  if (!isValidEmail(normEmail)) {
    return { error: 'Enter a valid account email address.' };
  }
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}${redirectPath}` : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(normEmail, { redirectTo });
  if (error) return { error: error.message };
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
