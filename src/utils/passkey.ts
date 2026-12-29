import { supabase } from '../lib/supabase';
import type { PortalRole } from './pwaAuth';

export interface PasskeyCredentialMeta {
  credentialId: string;
  email: string;
  role: PortalRole;
  label: string;
  createdAt: string;
  backendMode: 'supabase_webauthn' | 'device_only';
}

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

function readStoredPasskeys(): PasskeyCredentialMeta[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(PASSKEY_STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PasskeyCredentialMeta[]) : [];
  } catch {
    return [];
  }
}

function writeStoredPasskeys(items: PasskeyCredentialMeta[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PASSKEY_STORE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function getSavedPasskeysForAccount(email?: string | null): PasskeyCredentialMeta[] {
  const clean = String(email || '').trim().toLowerCase();
  const all = readStoredPasskeys();
  if (!clean) return all;
  return all.filter((item) => item.email.toLowerCase() === clean);
}

export function removeSavedPasskey(credentialId: string): PasskeyCredentialMeta[] {
  const next = readStoredPasskeys().filter((item) => item.credentialId !== credentialId);
  writeStoredPasskeys(next);
  return next;
}

export function buildPasskeyRpName(): string {
  return 'Duklo';
}

export function buildDefaultPasskeyLabel(role: PortalRole): string {
  if (role === 'admin') return 'Admin Biometric Passkey';
  if (role === 'reseller') return 'Sales Partner Biometric Passkey';
  return 'Store Owner Biometric Passkey';
}

/**
 * Registers a device biometric Passkey (Fingerprint / Face ID / Windows Hello).
 * Uses the WebAuthn platform authenticator API with a fresh cryptographic challenge.
 * If server-side Supabase Auth WebAuthn is not enabled on the project yet, records
 * public credential metadata transparently and informs the user that Email/Password
 * remains active until server-side WebAuthn is enabled in Supabase Auth settings.
 */
export async function registerDevicePasskey(params: {
  userId: string;
  email: string;
  role: PortalRole;
  displayName?: string;
  label?: string;
}): Promise<{ ok: boolean; meta?: PasskeyCredentialMeta; notice?: string; error?: string }> {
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

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userIdBytes = new TextEncoder().encode(params.userId || params.email);
    const rpId =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : undefined;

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
    const meta: PasskeyCredentialMeta = {
      credentialId,
      email: params.email.trim().toLowerCase(),
      role: params.role,
      label: (params.label || '').trim() || buildDefaultPasskeyLabel(params.role),
      createdAt: new Date().toISOString(),
      backendMode: hasServerWebAuthn ? 'supabase_webauthn' : 'device_only',
    };

    const existing = readStoredPasskeys().filter((p) => p.credentialId !== credentialId);
    writeStoredPasskeys([meta, ...existing]);

    // Store non-sensitive passkey setup timestamp in user_metadata (never role or secrets)
    if (supabase) {
      await supabase.auth
        .updateUser({
          data: {
            passkey_configured: true,
            passkey_label: meta.label,
            passkey_configured_at: meta.createdAt,
          },
        })
        .catch(() => {});
    }

    return {
      ok: true,
      meta,
      notice: hasServerWebAuthn
        ? 'Passkey saved and linked to your account.'
        : 'Device biometric Passkey verified & saved. Note: server-side Passkey sign-in requires enabling WebAuthn in your Supabase Auth plan; Email/Password remains available as fallback.',
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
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
        ? saved.map((item) => ({
            type: 'public-key' as const,
            id: base64UrlToBytes(item.credentialId) as unknown as BufferSource,
          }))
        : undefined;

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        ...(rpId && rpId !== 'localhost' ? { rpId } : {}),
        ...(allowCredentials ? { allowCredentials } : {}),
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
