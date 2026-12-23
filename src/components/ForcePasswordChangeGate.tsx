import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  ShieldAlert,
  Store,
} from 'lucide-react';
import type { AuthUser, Shop } from '../types';
import {
  getPasswordRuleChecks,
  validateStrongPassword,
} from '../utils/adminOnboarding';
import { SnapOrderLogo } from './SnapOrderLogo';

interface ForcePasswordChangeGateProps {
  shop: Shop;
  currentUser: AuthUser;
  onChangePassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ error?: string }>;
  onSignOut: () => void;
}

export const ForcePasswordChangeGate: React.FC<ForcePasswordChangeGateProps> = ({
  shop,
  currentUser,
  onChangePassword,
  onSignOut,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const checks = useMemo(
    () => getPasswordRuleChecks(newPassword, currentPassword),
    [newPassword, currentPassword]
  );

  const validation = useMemo(
    () =>
      validateStrongPassword({
        currentPassword,
        newPassword,
        confirmPassword,
        requireCurrentPassword: true,
      }),
    [currentPassword, newPassword, confirmPassword]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!validation.valid) {
      setError(validation.error || 'Please satisfy all password requirements.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await onChangePassword({
        currentPassword,
        newPassword,
      });
      if (result.error) {
        setError(result.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const ruleItems: { key: string; label: string; ok: boolean }[] = [
    { key: 'len', label: 'At least 8 characters', ok: checks.minLength },
    { key: 'upper', label: '1 uppercase letter (A–Z)', ok: checks.hasUppercase },
    { key: 'num', label: '1 number (0–9)', ok: checks.hasNumber },
    { key: 'spec', label: '1 special character (@, #, $, !)', ok: checks.hasSpecial },
    {
      key: 'diff',
      label: 'Different from temporary password',
      ok: Boolean(newPassword) && checks.differsFromTemp,
    },
  ];

  return (
    <div
      className="min-h-screen auth-peach-glow text-[#111827] flex flex-col"
      data-testid="force-password-change-gate"
    >
      <header className="bg-white/90 backdrop-blur border-b border-[#FED7AA]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <SnapOrderLogo size="sm" />
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-lg bg-white border border-[#FED7AA] rounded-3xl saas-shadow-lg overflow-hidden">
          <div className="bg-[#FF6B00] px-6 py-5 text-white">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wide uppercase mb-2.5">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              First-Login Security Step
            </div>
            <h1 className="text-2xl font-bold font-display tracking-tight">
              Set Your New Password
            </h1>
            <p className="mt-1 text-sm text-[#FFF5EB] leading-relaxed">
              For your store&apos;s security, replace the temporary password from your welcome email before accessing your dashboard.
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            {/* Store & Owner Badge */}
            <div className="rounded-2xl bg-[#FFF5EB] border border-[#FED7AA] px-4 py-3 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-[#FED7AA] flex items-center justify-center shrink-0">
                <Store className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#111827] truncate">{shop.name}</div>
                <div className="text-xs font-mono text-[#4B5563] truncate">
                  {currentUser.email}
                </div>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="gate-current-password"
                  className="block text-xs font-semibold text-[#111827] mb-1"
                >
                  Current / Temporary Password *
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="gate-current-password"
                    type={showCurrent ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter temporary password"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="gate-new-password"
                  className="block text-xs font-semibold text-[#111827] mb-1"
                >
                  New Password *
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="gate-new-password"
                    type={showNew ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Live Password Strength Checklist */}
                <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                  {ruleItems.map((rule) => (
                    <li
                      key={rule.key}
                      className={`inline-flex items-center gap-1.5 ${
                        rule.ok ? 'text-[#0C831F] font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {rule.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
                      )}
                      <span>{rule.label}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <label
                  htmlFor="gate-confirm-password"
                  className="block text-xs font-semibold text-[#111827] mb-1"
                >
                  Confirm New Password *
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="gate-confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {confirmPassword && confirmPassword !== newPassword && (
                  <p className="mt-1 text-[11px] font-semibold text-red-600">
                    Passwords do not match.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting || !validation.valid}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0C831F] hover:bg-[#096918] disabled:opacity-50 disabled:cursor-not-allowed py-3 text-sm font-bold text-white shadow-sm transition-colors cursor-pointer"
              >
                <span>
                  {submitting ? 'Updating Password...' : 'Update Password & Open Dashboard'}
                </span>
                {!submitting && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
              </button>
            </form>

            <p className="text-[11px] text-center text-slate-500 leading-relaxed">
              This security step cannot be skipped. Need help? Contact{' '}
              <a
                href="mailto:snaporder.support@gmail.com"
                className="font-semibold text-[#FF6B00] hover:underline"
              >
                snaporder.support@gmail.com
              </a>
              .
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
