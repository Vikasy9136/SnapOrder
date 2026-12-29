import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  Info,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { PortalRole } from '../utils/pwaAuth';
import {
  checkExistingPasskeyStatus,
  hasSupabaseWebAuthnSupport,
  isPasskeySupported,
  isPlatformPasskeyAvailable,
  registerDevicePasskey,
  removeActivePasskey,
  type PasskeyCredentialMeta,
} from '../utils/passkey';

interface PasskeySecurityCardProps {
  userId: string;
  email: string;
  role: PortalRole;
  displayName?: string;
}

function isUuid(val?: string | null): val is string {
  return Boolean(
    val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
  );
}

function formatRegisteredDate(iso: string): string {
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return 'Recently';
    return parsed.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return 'Recently';
  }
}

export const PasskeySecurityCard: React.FC<PasskeySecurityCardProps> = ({
  userId,
  email,
  role,
  displayName,
}) => {
  const [supported, setSupported] = useState(false);
  const [platformReady, setPlatformReady] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(true);
  const [activePasskey, setActivePasskey] = useState<PasskeyCredentialMeta | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [showRemoveModal, setShowRemoveModal] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    kind: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const nativeServerReady = hasSupabaseWebAuthnSupport();

  const loadStatus = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setChecking(true);
      try {
        const res = await checkExistingPasskeyStatus({ userId, email, role });
        setActivePasskey(res.activePasskey);
        setMigrationMissing(res.migrationMissing);
      } finally {
        if (!opts?.silent) setChecking(false);
      }
    },
    [userId, email, role]
  );

  useEffect(() => {
    const ok = isPasskeySupported();
    setSupported(ok);
    if (ok) {
      void isPlatformPasskeyAvailable().then(setPlatformReady);
    } else {
      setPlatformReady(false);
    }
    void loadStatus();
  }, [loadStatus]);

  // Real-time sync for `user_passkeys` across tabs/devices once the migration is applied
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !isUuid(userId) || migrationMissing) return;
    const channel = supabase
      .channel(`user-passkey-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_passkeys',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void loadStatus({ silent: true });
        }
      )
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [userId, migrationMissing, loadStatus]);

  const handleSetup = async () => {
    if (checking || busy || activePasskey) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await registerDevicePasskey({
        userId,
        email,
        role,
        displayName,
      });
      if (!res.ok) {
        if (res.duplicateBlocked && res.meta) {
          setActivePasskey(res.meta);
        } else if (res.duplicateBlocked) {
          void loadStatus({ silent: true });
        }
        setStatusMsg({
          kind: res.duplicateBlocked ? 'info' : 'error',
          text: res.error || 'Passkey setup failed.',
        });
        return;
      }
      if (res.meta) {
        setActivePasskey(res.meta);
      }
      if (typeof res.migrationMissing === 'boolean') {
        setMigrationMissing(res.migrationMissing);
      }
      setStatusMsg({
        kind: nativeServerReady ? 'success' : 'info',
        text: res.notice || 'Passkey saved and active for this account.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRemove = async () => {
    setRemoving(true);
    setStatusMsg(null);
    try {
      const res = await removeActivePasskey({
        userId,
        email,
        credentialId: activePasskey?.credentialId,
      });
      if (!res.ok) {
        setStatusMsg({
          kind: 'error',
          text: res.error || 'Could not remove your passkey. Please try again.',
        });
        return;
      }
      setActivePasskey(null);
      setShowRemoveModal(false);
      setStatusMsg({
        kind: 'info',
        text: 'Passkey removed. You can now set up a new passkey for this account.',
      });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              activePasskey && !checking
                ? 'bg-[#ECFDF5] border-emerald-200 text-[#0C831F]'
                : 'bg-[#FFF5EB] border-[#FED7AA] text-[#FF6B00]'
            }`}
          >
            {activePasskey && !checking ? (
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Fingerprint className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#111827] flex items-center gap-2">
              Passkey (Fingerprint / Face ID)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Protect this account with one biometric passkey alongside your Duklo persistent PWA session.
            </p>
          </div>
        </div>

        {/* Loading state prevents flashing the "Set up Passkey" button before status resolves */}
        {checking ? (
          <button
            type="button"
            disabled
            aria-busy="true"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 px-4 py-2.5 text-xs font-bold shrink-0 cursor-wait"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF6B00]" aria-hidden="true" />
            Checking passkey...
          </button>
        ) : !activePasskey ? (
          <button
            type="button"
            disabled={busy || !supported || platformReady === false}
            onClick={() => void handleSetup()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Fingerprint className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
            )}
            Set up Passkey (Fingerprint / Face ID)
          </button>
        ) : null}
      </div>

      {/* Active Passkey Green Status Card (hides Set up button until removed) */}
      {!checking && activePasskey && (
        <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white border border-emerald-200 text-[#0C831F] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-extrabold text-[#065F46]">
                  Passkey Already Active
                </span>
                <span className="inline-flex items-center rounded-md bg-white/90 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-[#065F46]">
                  {activePasskey.backendMode === 'supabase_webauthn'
                    ? 'Server verified'
                    : 'Device biometric'}
                </span>
              </div>
              <div className="text-xs font-semibold text-emerald-900 mt-0.5 truncate">
                {activePasskey.label}
              </div>
              <div className="text-[11px] text-emerald-800/80 mt-0.5">
                Registered on {formatRegisteredDate(activePasskey.createdAt)} · Only 1 passkey allowed per account.
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={removing}
            onClick={() => setShowRemoveModal(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 px-3.5 py-2 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Remove / Reset Passkey
          </button>
        </div>
      )}

      {!checking && !activePasskey && !supported && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-500" aria-hidden="true" />
          <span>
            This browser does not support WebAuthn Passkeys. Your Email &amp; Password login remains active and keeps you signed in automatically.
          </span>
        </div>
      )}

      {!checking && !activePasskey && supported && platformReady === false && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            No built-in biometric sensor (Fingerprint / Face ID / Windows Hello) was detected on this device. You can still stay signed in automatically with Email &amp; Password.
          </span>
        </div>
      )}

      {!checking && !activePasskey && supported && !nativeServerReady && platformReady !== false && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-blue-700" aria-hidden="true" />
          <span>
            <strong>Fallback mode:</strong> Your Supabase Auth plan does not yet expose server-side WebAuthn sign-in. Setting up a Passkey still verifies your device biometric locally while Email &amp; Password remains your primary server-verified fallback.
          </span>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            statusMsg.kind === 'success'
              ? 'border-emerald-200 bg-[#ECFDF5] text-[#065F46]'
              : statusMsg.kind === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Confirmation Modal for Removing / Resetting Passkey */}
      {showRemoveModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-passkey-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                </div>
                <h4 id="remove-passkey-title" className="text-sm font-extrabold text-slate-900">
                  Remove / Reset Passkey?
                </h4>
              </div>
              <button
                type="button"
                disabled={removing}
                onClick={() => setShowRemoveModal(false)}
                aria-label="Close confirmation"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              This will remove{' '}
              <strong className="text-slate-900">
                {activePasskey?.label || 'your active passkey'}
              </strong>{' '}
              from your Duklo account. You will be able to register a new passkey immediately after removal, and your Email &amp; Password login will continue working normally.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={removing}
                onClick={() => setShowRemoveModal(false)}
                className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={() => void handleConfirmRemove()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {removing && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                {removing ? 'Removing...' : 'Yes, Remove Passkey'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
