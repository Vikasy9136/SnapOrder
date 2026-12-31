import React, { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  Store,
} from 'lucide-react';
import type { AuthUser, PortalRoute } from '../../types';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  sendSupabasePasswordReset,
  signInWithSupabase,
  updateSupabasePassword,
} from '../../services/authService';
import {
  authenticateAdminUser,
  generateResetCode,
  isValidEmail,
  normalizeEmail,
  verifyAndResetPassword,
} from '../../utils/auth';
import { useResetCooldown } from '../../hooks/useResetCooldown';
import { isPasskeySupported, promptPasskeyQuickSignIn } from '../../utils/passkey';
import { SnapOrderLogo } from '../SnapOrderLogo';
import { usePlatformSettings } from '../../contexts/PlatformSettingsContext';
import { OFFICIAL_BRAND_TAGLINE } from '../../utils/platformSettings';

interface AdminLoginGateProps {
  users: AuthUser[];
  currentUser: AuthUser | null;
  onAdminAuthSuccess: (user: AuthUser, nextUsers?: AuthUser[]) => void;
  onSignOut: () => void;
  onNavigate: (route: PortalRoute) => void;
}

export const AdminLoginGate: React.FC<AdminLoginGateProps> = ({
  users,
  currentUser,
  onAdminAuthSuccess,
  onSignOut,
  onNavigate,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const { remainingSeconds, isCoolingDown, startCooldown } = useResetCooldown();
  const passkeyAvailable = isPasskeySupported();

  const adminAccounts = users.filter((u) => u.role === 'admin');
  const showLocalDemoHints = import.meta.env.DEV && !isSupabaseConfigured;

  const switchMode = (next: 'login' | 'forgot' | 'reset') => {
    setMode(next);
    setError('');
    setStatusMsg('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    if (isSupabaseConfigured) {
      setSubmitting(true);
      const res = await signInWithSupabase(email, password, { requireRole: 'admin' });
      setSubmitting(false);
      if (res.error || !res.user) {
        setError(res.error || 'Admin sign in failed.');
        return;
      }
      onAdminAuthSuccess(res.user);
      return;
    }
    const res = authenticateAdminUser(users, email, password);
    if (res.error || !res.user) {
      setError(res.error || 'Admin sign in failed.');
      return;
    }
    onAdminAuthSuccess(res.user);
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    const norm = normalizeEmail(email);
    if (!isValidEmail(norm)) {
      setError('Enter a valid Super Admin email address.');
      return;
    }
    if (isSupabaseConfigured) {
      if (isCoolingDown) {
        setError(`Please wait ${remainingSeconds} seconds before requesting another reset email.`);
        return;
      }
      setSubmitting(true);
      const res = await sendSupabasePasswordReset(norm, '/auth?mode=reset&redirect=admin');
      setSubmitting(false);
      if (res.error) {
        if (res.rateLimited) startCooldown(res.retryAfterSeconds || 60);
        setError(res.error);
        return;
      }
      startCooldown(60);
      setStatusMsg(
        `Password reset link sent to ${norm}. Open the email link (check Spam/Promotions too) to choose a new password.`
      );
      return;
    }
    const admin = adminAccounts.find((u) => normalizeEmail(u.email) === norm);
    if (!admin) {
      setError('No Super Admin account matches that email address.');
      return;
    }
    const code = generateResetCode(norm);
    setIssuedCode(code);
    setResetCode('');
    setStatusMsg(`A 6-digit reset code was generated for ${norm}.`);
    setMode('reset');
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    if (isSupabaseConfigured) {
      setSubmitting(true);
      const res = await updateSupabasePassword(password);
      setSubmitting(false);
      if (res.error || !res.user) {
        setError(res.error || 'Could not reset password.');
        return;
      }
      if (res.user.role !== 'admin') {
        setError('Only Super Admin accounts can sign in here.');
        return;
      }
      onAdminAuthSuccess(res.user);
      return;
    }
    const res = verifyAndResetPassword(users, email, resetCode, password);
    if (res.error || !res.user || !res.users) {
      setError(res.error || 'Could not reset password.');
      return;
    }
    if (res.user.role !== 'admin') {
      setError('Only Super Admin accounts can sign in here.');
      return;
    }
    onAdminAuthSuccess(res.user, res.users);
  };

  return (
    <div className="min-h-screen auth-peach-glow text-[#111827] flex flex-col">
      <header className="border-b border-[#E5E7EB] bg-white/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#4B5563] hover:text-[#111827] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <SnapOrderLogo size="sm" />
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-emerald-200 px-3 py-1 text-[11px] font-semibold text-[#065F46] whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Role-Verified Access · Protected Session</span>
            <span className="sm:hidden">Protected</span>
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-[#E5E7EB] bg-white saas-shadow-lg">
          {/* Left brand panel */}
          <aside className="lg:col-span-5 bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0F172A] p-7 sm:p-9 flex flex-col justify-between relative overflow-hidden">
            <div
              className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full opacity-25 blur-3xl"
              style={{ background: '#FF6B00' }}
              aria-hidden="true"
            />
            <div className="relative z-10">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#FF6B00] text-white shadow-lg shadow-orange-950/40 mb-5">
                <ShieldCheck className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="mb-3">
                <SnapOrderLogo size="sm" inverted />
                <p className="mt-1.5 text-xs font-medium text-orange-200/95">
                  {brandSettings.brandTagline || OFFICIAL_BRAND_TAGLINE}
                </p>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white leading-tight font-display">
                Super Admin Console
              </h1>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                Sign in with your Super Admin Email ID and Password to manage stores, customize theme templates, configure subscription plans &amp; billing, publish campaigns, and manage owner credentials.
              </p>

              <ul className="mt-6 space-y-2.5 text-xs text-slate-200">
                <li className="flex items-center gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B00] shrink-0" aria-hidden="true" />
                  <span>Role-verified access — store owners cannot enter Admin</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] shrink-0" aria-hidden="true" />
                  <span>Add, edit, pause, or delete tenants &amp; owner logins</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B00] shrink-0" aria-hidden="true" />
                  <span>Category theme studio, dynamic plans &amp; MRR billing</span>
                </li>
              </ul>
            </div>

            {showLocalDemoHints && (
              <div className="mt-8 pt-4 border-t border-white/15 text-xs text-emerald-100/80 space-y-2">
                <div className="font-semibold text-white">Default Demo Admin Credentials</div>
                <div className="font-mono text-[11px] bg-black/25 rounded-lg px-3 py-2 border border-white/10">
                  Email: <span className="text-emerald-200">admin@snaporder.app</span>
                  <br />
                  Password: <span className="text-emerald-200">admin123</span>
                </div>
                {adminAccounts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setEmail(adminAccounts[0].email);
                      setPassword('');
                      setError('');
                      setStatusMsg(`Prefilled ${adminAccounts[0].email}. Enter your password to continue.`);
                    }}
                    className="text-[11px] font-semibold text-emerald-200 hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    Prefill primary admin email ({adminAccounts[0].email})
                  </button>
                )}
              </div>
            )}
          </aside>

          {/* Right login form panel */}
          <div className="lg:col-span-7 bg-white text-slate-900 p-7 sm:p-9 flex flex-col justify-center">
            {currentUser && currentUser.role === 'owner' && (
              <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900">
                  <Store className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">
                      Currently signed in as Shop Owner ({currentUser.email})
                    </div>
                    <p className="mt-0.5 text-amber-800">
                      Shop Owner accounts do not have Admin Console access. Sign in below with a Super Admin Email ID and Password.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            )}

            <div className="mb-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#FF6B00]">
                Administrator Authentication
              </div>
              <h2 className="mt-1 text-2xl font-bold text-[#111827] font-display">
                {mode === 'login' && 'Admin Sign In'}
                {mode === 'forgot' && 'Reset Admin Password'}
                {mode === 'reset' && 'Set New Admin Password'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {mode === 'login' && 'Enter your Super Admin Email ID and Password to unlock the console.'}
                {mode === 'forgot' &&
                  (isSupabaseConfigured
                    ? 'Enter your Super Admin email to receive a password reset link.'
                    : 'Enter your Super Admin email to generate a 6-digit verification code.')}
                {mode === 'reset' &&
                  (isSupabaseConfigured
                    ? 'Choose a strong new password for your admin account.'
                    : 'Verify your code and choose a strong new password.')}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {error}
              </div>
            )}

            {statusMsg && (
              <div
                role="status"
                className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                {statusMsg}
                {issuedCode && mode === 'reset' && (
                  <div className="mt-1.5 font-mono text-sm font-bold text-[#0C831F]">
                    Verification Code: {issuedCode}
                  </div>
                )}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="admin-login-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Admin Email ID
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="admin-login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@snaporder.app"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm text-[#111827] transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="admin-login-password" className="text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-semibold text-[#FF6B00] hover:text-[#E65A00] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="admin-login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm text-[#111827] transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl btn-brand-orange py-2.5 text-sm font-semibold shadow-sm disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'Signing In...' : 'Sign In to Admin Console'}
                </button>

                {passkeyAvailable && (
                  <button
                    type="button"
                    disabled={passkeyBusy || submitting}
                    onClick={async () => {
                      setError('');
                      setStatusMsg('');
                      setPasskeyBusy(true);
                      try {
                        const res = await promptPasskeyQuickSignIn(email || undefined);
                        if (res.ok) {
                          setStatusMsg(res.message);
                        } else {
                          setError(res.message);
                        }
                      } finally {
                        setPasskeyBusy(false);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 py-2.5 text-sm font-semibold text-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Fingerprint className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                    {passkeyBusy ? 'Checking Passkey...' : 'Sign in with Passkey'}
                  </button>
                )}

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Shop owner looking for your store?</span>
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'auth', mode: 'login', redirectTo: 'dashboard' })}
                    className="font-semibold text-[#111827] hover:text-[#FF6B00] cursor-pointer"
                  >
                    Owner Sign In
                  </button>
                </div>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div>
                  <label htmlFor="admin-fp-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Super Admin Email ID
                  </label>
                  <input
                    id="admin-fp-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@snaporder.app"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting || (isSupabaseConfigured && isCoolingDown)}
                  className="w-full rounded-xl btn-brand-orange py-2.5 text-sm font-semibold shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'Sending...'
                    : isSupabaseConfigured
                      ? isCoolingDown
                        ? `Resend available in ${remainingSeconds}s`
                        : 'Send Password Reset Email'
                      : 'Generate Reset Code'}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Back to Admin Sign In
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                {!isSupabaseConfigured && (
                  <div>
                    <label htmlFor="admin-rs-code" className="block text-xs font-semibold text-slate-700 mb-1">
                      6-Digit Verification Code
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        id="admin-rs-code"
                        type="text"
                        required
                        maxLength={6}
                        inputMode="numeric"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="Enter 6-digit code"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                      />
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="admin-rs-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                      New Password
                    </label>
                    <input
                      id="admin-rs-pass"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-rs-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="admin-rs-confirm"
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl btn-brand-orange py-2.5 text-sm font-semibold shadow-sm cursor-pointer"
                >
                  Update Password &amp; Enter Console
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="w-full text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Request a new code
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
