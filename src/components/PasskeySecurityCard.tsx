import React, { useEffect, useState } from 'react';
import { CheckCircle2, Fingerprint, Info, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import type { PortalRole } from '../utils/pwaAuth';
import {
  getSavedPasskeysForAccount,
  hasSupabaseWebAuthnSupport,
  isPasskeySupported,
  isPlatformPasskeyAvailable,
  registerDevicePasskey,
  removeSavedPasskey,
  type PasskeyCredentialMeta,
} from '../utils/passkey';

interface PasskeySecurityCardProps {
  userId: string;
  email: string;
  role: PortalRole;
  displayName?: string;
}

export const PasskeySecurityCard: React.FC<PasskeySecurityCardProps> = ({
  userId,
  email,
  role,
  displayName,
}) => {
  const [supported, setSupported] = useState(false);
  const [platformReady, setPlatformReady] = useState<boolean | null>(null);
  const [savedKeys, setSavedKeys] = useState<PasskeyCredentialMeta[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);
  const nativeServerReady = hasSupabaseWebAuthnSupport();

  useEffect(() => {
    const ok = isPasskeySupported();
    setSupported(ok);
    setSavedKeys(getSavedPasskeysForAccount(email));
    if (ok) {
      void isPlatformPasskeyAvailable().then(setPlatformReady);
    } else {
      setPlatformReady(false);
    }
  }, [email]);

  const handleSetup = async () => {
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
        setStatusMsg({ kind: 'error', text: res.error || 'Passkey setup failed.' });
        return;
      }
      setSavedKeys(getSavedPasskeysForAccount(email));
      setStatusMsg({
        kind: nativeServerReady ? 'success' : 'info',
        text: res.notice || 'Passkey saved on this device.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = (credentialId: string) => {
    removeSavedPasskey(credentialId);
    setSavedKeys(getSavedPasskeysForAccount(email));
    setStatusMsg({ kind: 'info', text: 'Passkey removed from this device.' });
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF5EB] border border-[#FED7AA] text-[#FF6B00] flex items-center justify-center shrink-0">
            <Fingerprint className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#111827] flex items-center gap-2">
              Passkey (Fingerprint / Face ID)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Add biometric protection on this device for quick verification alongside your Duklo persistent PWA session.
            </p>
          </div>
        </div>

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
      </div>

      {!supported && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-500" aria-hidden="true" />
          <span>
            This browser does not support WebAuthn Passkeys. Your Email &amp; Password login remains active and keeps you signed in automatically.
          </span>
        </div>
      )}

      {supported && platformReady === false && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            No built-in biometric sensor (Fingerprint / Face ID / Windows Hello) was detected on this device. You can still stay signed in automatically with Email &amp; Password.
          </span>
        </div>
      )}

      {supported && !nativeServerReady && platformReady !== false && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-blue-700" aria-hidden="true" />
          <span>
            <strong>Fallback mode:</strong> Your Supabase Auth plan does not yet expose server-side WebAuthn sign-in. Setting up a Passkey still verifies your device biometric locally while Email &amp; Password remains your primary server-verified fallback.
          </span>
        </div>
      )}

      {statusMsg && (
        <div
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

      {savedKeys.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Saved on this device
          </div>
          {savedKeys.map((item) => (
            <div
              key={item.credentialId}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{item.label}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    Added {new Date(item.createdAt).toLocaleDateString('en-IN')} ·{' '}
                    {item.backendMode === 'supabase_webauthn' ? 'Server verified' : 'Device biometric'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRemove(item.credentialId)}
                aria-label={`Remove ${item.label}`}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
