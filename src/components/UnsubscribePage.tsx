import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, MailX, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  loadLocalEmailPreference,
  saveEmailPreference,
} from '../services/complianceService';
import type { EmailPreference, PortalRoute } from '../types';
import { isValidEmail, normalizeEmail } from '../utils/auth';
import { SnapOrderLogo } from './SnapOrderLogo';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';

interface UnsubscribePageProps {
  onNavigate: (route: PortalRoute) => void;
}

export const UnsubscribePage: React.FC<UnsubscribePageProps> = ({ onNavigate }) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [marketingOptOut, setMarketingOptOut] = useState(true);
  const [updatesOptOut, setUpdatesOptOut] = useState(false);
  const [allOptOut, setAllOptOut] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedPref, setSavedPref] = useState<EmailPreference | null>(null);
  const [syncedToSupabase, setSyncedToSupabase] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qEmail = params.get('email') || '';
    const qToken = params.get('token') || '';
    const qType = (params.get('type') || '').toLowerCase();

    if (qEmail) {
      setEmail(qEmail);
      const existing = loadLocalEmailPreference(qEmail);
      if (existing) {
        setMarketingOptOut(existing.marketingOptOut);
        setUpdatesOptOut(existing.updatesOptOut);
        setAllOptOut(existing.allOptOut);
      }
    }
    if (qToken) setToken(qToken);

    if (qType === 'all') {
      setAllOptOut(true);
      setMarketingOptOut(true);
      setUpdatesOptOut(true);
    } else if (qType === 'marketing') {
      setMarketingOptOut(true);
      setAllOptOut(false);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const norm = normalizeEmail(email);
    if (!isValidEmail(norm)) {
      setError('Please enter a valid email address.');
      return;
    }
    setSaving(true);
    const res = await saveEmailPreference({
      email: norm,
      marketingOptOut,
      updatesOptOut,
      allOptOut,
      unsubscribeToken: token || undefined,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setSyncedToSupabase(res.syncedToSupabase);
    setSavedPref(res.pref);
  };

  const handleResubscribe = async () => {
    if (!savedPref) return;
    setSaving(true);
    setError('');
    const res = await saveEmailPreference({
      email: savedPref.email,
      marketingOptOut: false,
      updatesOptOut: false,
      allOptOut: false,
      unsubscribeToken: token || undefined,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setMarketingOptOut(false);
    setUpdatesOptOut(false);
    setAllOptOut(false);
    setSyncedToSupabase(res.syncedToSupabase);
    setSavedPref(res.pref);
  };

  const isUnsubscribed =
    savedPref && (savedPref.allOptOut || savedPref.marketingOptOut || savedPref.updatesOptOut);

  return (
    <div className="min-h-screen auth-peach-glow text-[#111827] flex flex-col">
      <header className="bg-white/90 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <SnapOrderLogo size="sm" />
          </button>
          <div className="flex items-center gap-3 text-xs font-semibold text-[#4B5563]">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'privacy' })}
              className="hover:text-[#FF6B00] cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'delete-data' })}
              className="hover:text-[#FF6B00] cursor-pointer"
            >
              Delete Data
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg saas-card p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-3 py-1 text-xs font-bold text-[#C2410C]">
              <MailX className="w-3.5 h-3.5" aria-hidden="true" />
              Email Preferences
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827]">
              Manage email subscriptions
            </h1>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Choose which non-essential emails you&apos;d like to stop receiving from {brandSettings.brandName}.
              Essential security messages (such as password reset links) are always delivered.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {savedPref ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#065F46]">
                  <CheckCircle2 className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
                  {isUnsubscribed ? 'Preferences saved' : 'You are subscribed again'}
                </div>
                <p className="text-xs text-[#065F46]/90 leading-relaxed">
                  Updated settings for <span className="font-mono font-semibold">{savedPref.email}</span>:
                </p>
                <ul className="text-xs text-[#065F46] space-y-1 pl-4 list-disc">
                  <li>
                    Promotional &amp; offers emails:{' '}
                    <strong>{savedPref.marketingOptOut || savedPref.allOptOut ? 'Unsubscribed' : 'Subscribed'}</strong>
                  </li>
                  <li>
                    Non-essential updates:{' '}
                    <strong>{savedPref.updatesOptOut || savedPref.allOptOut ? 'Unsubscribed' : 'Subscribed'}</strong>
                  </li>
                  <li>
                    Security emails (password resets): <strong>Always enabled</strong>
                  </li>
                </ul>
                {!syncedToSupabase && (
                  <p className="text-[11px] text-[#065F46]/80 pt-1">
                    Saved locally on this device. Run the latest schema update in Supabase to sync across all devices.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                {isUnsubscribed ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleResubscribe}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0C831F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0a6b19] disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Re-subscribe to emails
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSavedPref(null)}
                  className="rounded-full border border-[#E5E7EB] px-4 py-2.5 text-xs font-semibold text-[#4B5563] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Change preferences
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'landing' })}
                  className="rounded-full btn-brand-orange px-5 py-2.5 text-xs font-bold cursor-pointer"
                >
                  Back to Home
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="unsub-email" className="block text-xs font-semibold text-[#111827] mb-1">
                  Email Address *
                </label>
                <input
                  id="unsub-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                />
              </div>

              <fieldset className="space-y-2.5 pt-1">
                <legend className="text-xs font-semibold text-[#111827] mb-1">
                  Unsubscribe options
                </legend>

                <label className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 cursor-pointer hover:border-[#FED7AA]">
                  <input
                    type="checkbox"
                    checked={allOptOut || marketingOptOut}
                    disabled={allOptOut}
                    onChange={(e) => setMarketingOptOut(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded"
                  />
                  <span className="text-xs text-[#4B5563]">
                    <strong className="block text-[#111827]">Promotional &amp; Offers emails</strong>
                    Festival promos, merchant spotlights, and discount announcements.
                  </span>
                </label>

                <label className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 cursor-pointer hover:border-[#FED7AA]">
                  <input
                    type="checkbox"
                    checked={allOptOut || updatesOptOut}
                    disabled={allOptOut}
                    onChange={(e) => setUpdatesOptOut(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded"
                  />
                  <span className="text-xs text-[#4B5563]">
                    <strong className="block text-[#111827]">Non-essential updates</strong>
                    Product tips, feature summaries, and reminder emails.
                  </span>
                </label>

                <label className="flex items-start gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allOptOut}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAllOptOut(checked);
                      if (checked) {
                        setMarketingOptOut(true);
                        setUpdatesOptOut(true);
                      }
                    }}
                    className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded"
                  />
                  <span className="text-xs text-[#4B5563]">
                    <strong className="block text-[#111827]">All email notifications</strong>
                    Stop all optional emails. Essential password reset &amp; security emails remain active.
                  </span>
                </label>
              </fieldset>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-full btn-brand-orange py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving Preferences...' : 'Update Email Preferences'}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#6B7280]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                Aligned with India&apos;s DPDP Act consent withdrawal rights.
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
