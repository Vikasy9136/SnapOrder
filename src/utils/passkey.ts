import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { PortalRole } from './pwaAuth';

export interface PasskeyCredentialMeta {
  credentialId: string;
  userId?: string;
  email: string;
  role: PortalRole;
  label: string;
  createdAt: string;
  backendMode: 'supabase_webauthn' | 'device_only';
  source?: 'database' | 'auth_metadata' | 'device_cache';
}

export const DUPLICATE_PASSKEY_ERROR =
  'A passkey is already set up for this account. Remove the existing one first to replace it.';

const PASSKEY_STORE_KEY = 'duklo_passkeys_v1';

/**
 * Pure helper to check browser WebAuthn / Passkey capability.
 */
export function isPasskeySupported(win?: {
  PublicKeyCredential?: unknown;
  navigator?: { credentials?: unknown };
}): boolean {
  const target = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!target) return false;
  return Boolean(target.PublicKeyCredential) && Boolean(target.navigator?.credentials);
}

/**
 * Detects whether this device exposes a built-in biometric platform authenticator
 * (Touch ID, Face ID, Android Fingerprint, Windows Hello).
 */
export async function isPlatformPasskeyAvailable(): Promise<boolean> {
  if (!isPasskeySupported()) return false;
  try {
    const pkc = window.PublicKeyCredential as {
      isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean>;
    };
    if (typeof pkc.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return true;
    }
    return await pkc.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/**
 * Probes whether the installed Supabase Auth SDK exposes native WebAuthn / Passkey methods.
 */
export function hasSupabaseWebAuthnSupport(client?: unknown): boolean {
  const target = (client ?? supabase) as
    | { auth?: { mfa?: unknown; webauthn?: unknown; passkey?: unknown; signInWithPasskey?: unknown } }
    | null
    | undefined;
  const auth = target?.auth;
  if (!auth) return false;
  return Boolean(auth.webauthn || auth.passkey || typeof auth.signInWithPasskey === 'function');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function isUuid(val?: string | null): val is string {
  return Boolean(
    val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
  );
}

function isMissingPasskeyTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('user_passkeys') && msg.includes('does not exist')) ||
    msg.includes('schema cache')
  );
}

function isUniqueViolation(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return code === '23505' || msg.includes('unique_user_passkey') || msg.includes('duplicate key');
}

function accountMatches(item: PasskeyCredentialMeta, email?: string | null, userId?: string | null): boolean {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanUserId = String(userId || '').trim();
  if (cleanUserId && item.userId && item.userId === cleanUserId) return true;
  if (cleanEmail && item.email.trim().toLowerCase() === cleanEmail) return true;
  return false;
}

/**
 * Pure helper that enforces at most ONE passkey per account (keeps the most recent record).
 */
export function deduplicatePasskeysByAccount(
  items: PasskeyCredentialMeta[]
): PasskeyCredentialMeta[] {
  const sorted = [...items].sort((a, b) => {
    const ta = Date.parse(a.createdAt || '') || 0;
    const tb = Date.parse(b.createdAt || '') || 0;
    return tb - ta;
  });
  const seenKeys = new Set<string>();
  const result: PasskeyCredentialMeta[] = [];
  for (const item of sorted) {
    const emailKey = `e:${String(item.email || '').trim().toLowerCase()}`;
    const uidKey = item.userId ? `u:${String(item.userId).trim()}` : '';
    if (seenKeys.has(emailKey) || (uidKey && seenKeys.has(uidKey))) {
      continue;
    }
    seenKeys.add(emailKey);
    if (uidKey) seenKeys.add(uidKey);
    result.push(item);
  }
  return result;
}

/**
 * Pure helper to convert existing base64url credential IDs into WebAuthn excludeCredentials descriptors.
 */
export function buildExcludeCredentials(
  credentialIds: string[]
): PublicKeyCredentialDescriptor[] {
  const unique = Array.from(
    new Set(credentialIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  const descriptors: PublicKeyCredentialDescriptor[] = [];
  for (const id of unique) {
    try {
      descriptors.push({
        type: 'public-key',
        id: base64UrlToBytes(id) as unknown as BufferSource,
      });
    } catch {
      // skip malformed legacy IDs
    }
  }
  return descriptors;
}

/**
 * Pure decision helper: blocks creating a duplicate passkey if one already exists.
 */
export function canRegisterNewPasskey(
  existingPasskey: PasskeyCredentialMeta | null | undefined
): { allowed: boolean; reason?: string } {
  if (existingPasskey) {
    return { allowed: false, reason: DUPLICATE_PASSKEY_ERROR };
  }
  return { allowed: true };
}

function readStoredPasskeys(): PasskeyCredentialMeta[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(PASSKEY_STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const rawList = parsed as PasskeyCredentialMeta[];
    const deduped = deduplicatePasskeysByAccount(rawList);
    if (deduped.length !== rawList.length) {
      window.localStorage.setItem(PASSKEY_STORE_KEY, JSON.stringify(deduped));
    }
    return deduped;
  } catch {
    return [];
  }
}

function writeStoredPasskeys(items: PasskeyCredentialMeta[]): void {
  try {
    if (typeof window === 'undefined') return;
    const deduped = deduplicatePasskeysByAccount(items);
    window.localStorage.setItem(PASSKEY_STORE_KEY, JSON.stringify(deduped));
  } catch {
    // ignore storage errors
  }
}

export function getSavedPasskeysForAccount(
  email?: string | null,
  userId?: string | null
): PasskeyCredentialMeta[] {
  const all = readStoredPasskeys();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanUserId = String(userId || '').trim();
  if (!cleanEmail && !cleanUserId) return all;
  return all.filter((item) => accountMatches(item, cleanEmail, cleanUserId));
}

export function getActivePasskeyForAccount(
  email?: string | null,
  userId?: string | null
): PasskeyCredentialMeta | null {
  const matches = getSavedPasskeysForAccount(email, userId);
  return matches[0] || null;
}

export function removeSavedPasskey(credentialId: string): PasskeyCredentialMeta[] {
  const next = readStoredPasskeys().filter((item) => item.credentialId !== credentialId);
  writeStoredPasskeys(next);
  return next;
}

function removeSavedPasskeysForAccount(email?: string | null, userId?: string | null): void {
  const next = readStoredPasskeys().filter((item) => !accountMatches(item, email, userId));
  writeStoredPasskeys(next);
}

export function buildPasskeyRpName(): string {
  return 'Duklo';
}

export function buildDefaultPasskeyLabel(role: PortalRole): string {
  if (role === 'admin') return 'Admin Biometric Passkey';
  if (role === 'reseller') return 'Sales Partner Biometric Passkey';
  return 'Store Owner Biometric Passkey';
}

async function resolveAuthenticatedUserId(fallbackUserId?: string): Promise<string | null> {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getUser();
      if (data?.user?.id && isUuid(data.user.id)) {
        return data.user.id;
      }
    } catch {
      // fall through
    }
  }
  return isUuid(fallbackUserId) ? fallbackUserId : null;
}

function mapDbPasskeyRow(row: Record<string, unknown>): PasskeyCredentialMeta {
  const rawRole = String(row.role || 'owner');
  const role: PortalRole =
    rawRole === 'admin' || rawRole === 'reseller' ? rawRole : 'owner';
  return {
    credentialId: String(row.credential_id || ''),
    userId: row.user_id ? String(row.user_id) : undefined,
    email: String(row.email || '').trim().toLowerCase(),
    role,
    label: String(row.device_label || buildDefaultPasskeyLabel(role)),
    createdAt: String(row.created_at || new Date().toISOString()),
    backendMode:
      row.backend_mode === 'supabase_webauthn' ? 'supabase_webauthn' : 'device_only',
    source: 'database',
  };
}

export interface PasskeyStatusResult {
  activePasskey: PasskeyCredentialMeta | null;
  existingCredentialIds: string[];
  migrationMissing: boolean;
}

/**
 * Checks whether the authenticated user ALREADY has a Passkey registered
 * (database `user_passkeys` -> Supabase auth metadata -> deduplicated device cache).
 */
export async function checkExistingPasskeyStatus(params: {
  userId?: string;
  email: string;
  role: PortalRole;
}): Promise<PasskeyStatusResult> {
  const cleanEmail = params.email.trim().toLowerCase();
  const authUid = await resolveAuthenticatedUserId(params.userId);
  const localMatches = getSavedPasskeysForAccount(cleanEmail, authUid || params.userId);
  const existingIds = new Set<string>(
    localMatches.map((m) => m.credentialId).filter(Boolean)
  );
  let migrationMissing = false;

  if (isSupabaseConfigured && supabase && authUid) {
    try {
      const { data, error } = await supabase
        .from('user_passkeys')
        .select('*')
        .eq('user_id', authUid)
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) {
        if (isMissingPasskeyTable(error)) {
          migrationMissing = true;
        }
      } else if (Array.isArray(data) && data.length > 0) {
        const mapped = mapDbPasskeyRow(data[0] as Record<string, unknown>);
        if (mapped.credentialId) existingIds.add(mapped.credentialId);
        // Sync single record locally so login quick-sign-in stays aligned
        const others = readStoredPasskeys().filter(
          (item) => !accountMatches(item, cleanEmail, authUid)
        );
        writeStoredPasskeys([mapped, ...others]);
        return {
          activePasskey: mapped,
          existingCredentialIds: Array.from(existingIds),
          migrationMissing: false,
        };
      } else {
        // DB table exists and confirmed NO passkey row for auth.uid()
        // If local device cache had a stale row for this user, clear it so DB is authoritative
        if (localMatches.length > 0) {
          removeSavedPasskeysForAccount(cleanEmail, authUid);
        }
        return {
          activePasskey: null,
          existingCredentialIds: [],
          migrationMissing: false,
        };
      }
    } catch {
      // Fall through to metadata/local check
    }
  }

  // Fallback when user_passkeys migration has not been run yet (or offline mode)
  if (localMatches.length > 0) {
    return {
      activePasskey: { ...localMatches[0], source: localMatches[0].source || 'device_cache' },
      existingCredentialIds: Array.from(existingIds),
      migrationMissing,
    };
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getUser();
      const meta = (data?.user?.user_metadata || {}) as Record<string, unknown>;
      if (meta.passkey_configured === true) {
        const credId =
          typeof meta.passkey_credential_id === 'string'
            ? meta.passkey_credential_id.trim()
            : '';
        if (credId) existingIds.add(credId);
        return {
          activePasskey: {
            credentialId: credId || `meta-${authUid || cleanEmail}`,
            userId: authUid || params.userId,
            email: cleanEmail,
            role: params.role,
            label:
              typeof meta.passkey_label === 'string' && meta.passkey_label.trim()
                ? meta.passkey_label.trim()
                : buildDefaultPasskeyLabel(params.role),
            createdAt:
              typeof meta.passkey_configured_at === 'string'
                ? meta.passkey_configured_at
                : new Date().toISOString(),
            backendMode: hasSupabaseWebAuthnSupport() ? 'supabase_webauthn' : 'device_only',
            source: 'auth_metadata',
          },
          existingCredentialIds: Array.from(existingIds),
          migrationMissing,
        };
      }
    } catch {
      // ignore metadata read errors
    }
  }

  return {
    activePasskey: null,
    existingCredentialIds: Array.from(existingIds),
    migrationMissing,
  };
}

/**
 * Registers a SINGLE device biometric Passkey (Fingerprint / Face ID / Windows Hello).
 * Strictly blocks duplicate registration at three layers:
 * 1) Pre-check against `public.user_passkeys`, auth metadata, and device cache.
 * 2) WebAuthn `excludeCredentials` passed to `navigator.credentials.create(...)`.
 * 3) Database `UNIQUE (user_id)` constraint (`23505`).
 */
export async function registerDevicePasskey(params: {
  userId: string;
  email: string;
  role: PortalRole;
  displayName?: string;
  label?: string;
}): Promise<{
  ok: boolean;
  meta?: PasskeyCredentialMeta;
  notice?: string;
  error?: string;
  duplicateBlocked?: boolean;
  migrationMissing?: boolean;
}> {
  if (!isPasskeySupported()) {
    return {
      ok: false,
      error: 'Passkeys are not supported on this browser or device. Use Email & Password login.',
    };
  }

  const available = await isPlatformPasskeyAvailable();
  if (!available) {
    return {
      ok: false,
      error: 'No biometric authenticator (Fingerprint / Face ID / Screen Lock) was detected on this device.',
    };
  }

  // Layer 1: Pre-check existing passkey before opening browser biometric prompt
  const status = await checkExistingPasskeyStatus({
    userId: params.userId,
    email: params.email,
    role: params.role,
  });
  const guard = canRegisterNewPasskey(status.activePasskey);
  if (!guard.allowed) {
    return {
      ok: false,
      duplicateBlocked: true,
      meta: status.activePasskey || undefined,
      migrationMissing: status.migrationMissing,
      error: guard.reason || DUPLICATE_PASSKEY_ERROR,
    };
  }

  try {
    const authUid = await resolveAuthenticatedUserId(params.userId);
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userIdBytes = new TextEncoder().encode(authUid || params.userId || params.email);
    const rpId =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : undefined;

    // Layer 2: Pass existing credential IDs in excludeCredentials
    const excludeCredentials = buildExcludeCredentials(status.existingCredentialIds);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: buildPasskeyRpName(),
          ...(rpId && rpId !== 'localhost' ? { id: rpId } : {}),
        },
        user: {
          id: userIdBytes,
          name: params.email,
          displayName: params.displayName || params.email,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        ...(excludeCredentials.length > 0 ? { excludeCredentials } : {}),
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'Passkey setup was cancelled.' };
    }

    const credentialId = bytesToBase64Url(new Uint8Array(credential.rawId));
    const hasServerWebAuthn = hasSupabaseWebAuthnSupport();
    const cleanEmail = params.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const label = (params.label || '').trim() || buildDefaultPasskeyLabel(params.role);
    const backendMode: 'supabase_webauthn' | 'device_only' = hasServerWebAuthn
      ? 'supabase_webauthn'
      : 'device_only';

    let migrationMissing = status.migrationMissing;
    let source: PasskeyCredentialMeta['source'] = 'device_cache';

    // Layer 3: Insert into `public.user_passkeys` enforcing UNIQUE (user_id)
    if (isSupabaseConfigured && supabase && authUid) {
      const { error: insertError } = await supabase.from('user_passkeys').insert({
        user_id: authUid,
        email: cleanEmail,
        role: params.role,
        credential_id: credentialId,
        device_label: label,
        backend_mode: backendMode,
        created_at: nowIso,
      });

      if (insertError) {
        if (isUniqueViolation(insertError)) {
          const latest = await checkExistingPasskeyStatus({
            userId: authUid,
            email: cleanEmail,
            role: params.role,
          });
          return {
            ok: false,
            duplicateBlocked: true,
            meta: latest.activePasskey || undefined,
            error: DUPLICATE_PASSKEY_ERROR,
          };
        }
        if (isMissingPasskeyTable(insertError)) {
          migrationMissing = true;
        } else {
          return {
            ok: false,
            error: insertError.message || 'Could not save passkey to your account.',
          };
        }
      } else {
        migrationMissing = false;
        source = 'database';
      }
    }

    const meta: PasskeyCredentialMeta = {
      credentialId,
      userId: authUid || params.userId,
      email: cleanEmail,
      role: params.role,
      label,
      createdAt: nowIso,
      backendMode,
      source,
    };

    // Replace any existing local entry for this account so duplicates cannot accumulate
    const others = readStoredPasskeys().filter(
      (p) => !accountMatches(p, cleanEmail, authUid || params.userId)
    );
    writeStoredPasskeys([meta, ...others]);

    // Store non-sensitive passkey setup status in user_metadata (never role or secrets)
    if (isSupabaseConfigured && supabase) {
      await supabase.auth
        .updateUser({
          data: {
            passkey_configured: true,
            passkey_label: meta.label,
            passkey_configured_at: meta.createdAt,
            passkey_credential_id: meta.credentialId,
          },
        })
        .catch(() => {});
    }

    return {
      ok: true,
      meta,
      migrationMissing,
      notice: hasServerWebAuthn
        ? 'Passkey saved and linked to your account.'
        : 'Passkey saved and active on this device. Note: server-side Passkey sign-in requires enabling WebAuthn in your Supabase Auth plan; Email/Password remains available as fallback.',
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'InvalidStateError') {
      return {
        ok: false,
        duplicateBlocked: true,
        error: DUPLICATE_PASSKEY_ERROR,
      };
    }
    if (name === 'NotAllowedError') {
      return { ok: false, error: 'Biometric prompt was cancelled or timed out.' };
    }
    if (name === 'SecurityError') {
      return {
        ok: false,
        error: 'Passkey setup requires HTTPS or a matching domain. Please use Email & Password here.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not set up Passkey on this device.',
    };
  }
}

/**
 * Removes/resets the user's active Passkey from the database, auth metadata, and device cache
 * (also sweeping any legacy duplicate entries for the same account).
 */
export async function removeActivePasskey(params: {
  userId?: string;
  email: string;
  credentialId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const authUid = await resolveAuthenticatedUserId(params.userId);

  if (isSupabaseConfigured && supabase && authUid) {
    try {
      const { error } = await supabase
        .from('user_passkeys')
        .delete()
        .eq('user_id', authUid);
      if (error && !isMissingPasskeyTable(error)) {
        return {
          ok: false,
          error: error.message || 'Could not remove your passkey from the server.',
        };
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not remove passkey.',
      };
    }
  }

  // Clear local cache (removes any legacy duplicates for this user as well)
  removeSavedPasskeysForAccount(cleanEmail, authUid || params.userId);
  if (params.credentialId) {
    removeSavedPasskey(params.credentialId);
  }

  // Clear auth metadata flags so cross-device checks allow registering a replacement passkey
  if (isSupabaseConfigured && supabase) {
    await supabase.auth
      .updateUser({
        data: {
          passkey_configured: false,
          passkey_label: null,
          passkey_configured_at: null,
          passkey_credential_id: null,
        },
      })
      .catch(() => {});
  }

  return { ok: true };
}

/**
 * Prompts the device biometric authenticator on the login screen.
 * Strictly avoids fabricating or bypassing server-side Supabase sessions.
 */
export async function promptPasskeyQuickSignIn(emailHint?: string): Promise<{
  ok: boolean;
  verifiedEmail?: string;
  requiresPasswordFallback?: boolean;
  message: string;
}> {
  if (!isPasskeySupported()) {
    return {
      ok: false,
      message: 'This browser does not support Passkeys. Please sign in with Email & Password.',
    };
  }

  const saved = getSavedPasskeysForAccount(emailHint);
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const rpId =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : undefined;

  // Attempt native Supabase WebAuthn API if exposed in this project's SDK/plan
  const rawAuth = supabase?.auth as unknown as {
    signInWithPasskey?: (opts?: { email?: string }) => Promise<{ error?: { message?: string } | null }>;
  };
  if (typeof rawAuth?.signInWithPasskey === 'function') {
    const { error } = await rawAuth.signInWithPasskey(
      emailHint?.trim() ? { email: emailHint.trim().toLowerCase() } : undefined
    );
    if (!error) {
      return { ok: true, message: 'Signed in with Passkey.' };
    }
    return {
      ok: false,
      requiresPasswordFallback: true,
      message: error.message || 'Passkey sign-in failed. Please sign in with Email & Password.',
    };
  }

  try {
    const allowCredentials: PublicKeyCredentialDescriptor[] | undefined =
      saved.length > 0
        ? buildExcludeCredentials(saved.map((item) => item.credentialId))
        : undefined;

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        ...(rpId && rpId !== 'localhost' ? { rpId } : {}),
        ...(allowCredentials && allowCredentials.length > 0 ? { allowCredentials } : {}),
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, message: 'Passkey sign-in was cancelled.' };
    }

    const matchedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
    const matchedMeta = readStoredPasskeys().find((p) => p.credentialId === matchedId);

    return {
      ok: false,
      verifiedEmail: matchedMeta?.email,
      requiresPasswordFallback: true,
      message:
        'Biometric verified on this device! Server-side Passkey sign-in is not yet enabled on your Supabase Auth plan, so please enter your password once to stay signed in automatically inside the Duklo PWA.',
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        message: 'Biometric prompt cancelled or no Passkey found on this device. Use Email & Password below.',
      };
    }
    return {
      ok: false,
      requiresPasswordFallback: true,
      message:
        'Passkey sign-in is not enabled on this Supabase project yet. Sign in with Email & Password once to keep your PWA session signed in automatically.',
    };
  }
}
