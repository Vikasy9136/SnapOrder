import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { isPasskeySupported, promptPasskeyQuickSignIn } from '../utils/passkey';
import type { AuthMode, AuthUser, PortalRoute, Shop } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  sendSupabasePasswordReset,
  signInWithSupabase,
  updateSupabasePassword,
} from '../services/authService';
import {
  authenticateUser,
  generateResetCode,
  isValidEmail,
  normalizeEmail,
  verifyAndResetPassword,
} from '../utils/auth';
import { useResetCooldown } from '../hooks/useResetCooldown';
import { SnapOrderLogo } from './SnapOrderLogo';
import { AppearanceControls } from './AppearanceControls';
import { BrandFooterCredit } from './BrandFooterCredit';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { OFFICIAL_BRAND_TAGLINE } from '../utils/platformSettings';

interface AuthPageProps {
  initialMode?: AuthMode;
  initialError?: string;
  redirectTo?: 'admin' | 'dashboard';
  users: AuthUser[];
  shops: Shop[];
  currentUser: AuthUser | null;
  onAuthSuccess: (user: AuthUser, nextUsers?: AuthUser[], redirectTo?: 'admin' | 'dashboard') => void;
  onSignOut: () => void;
  onNavigate: (route: PortalRoute) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'login',
  initialError = '',
  redirectTo,
  users,
  shops,
  currentUser,
  onAuthSuccess,
  onSignOut,
  onNavigate,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [mode, setMode] = useState<AuthMode>(
    initialMode === 'forgot' || initialMode === 'reset' ? initialMode : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [successMsg, setSuccessMsg] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const { remainingSeconds, isCoolingDown, startCooldown } = useResetCooldown();

  useEffect(() => {
    setPasskeySupported(isPasskeySupported());
  }, []);

  useEffect(() => {
    const nextMode: AuthMode =
      initialMode === 'forgot' || initialMode === 'reset' ? initialMode : 'login';
    setMode(nextMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const showLocalDirectory = import.meta.env.DEV && !isSupabaseConfigured;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setSuccessMsg('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (isSupabaseConfigured) {
      setSubmitting(true);
      const result = await signInWithSupabase(email, password, {
        shops,
      });
      setSubmitting(false);
      if (result.error || !result.user) {
        setError(result.error || 'Sign in failed.');
        return;
      }
      onAuthSuccess(result.user, undefined, redirectTo);
      return;
    }
    const result = authenticateUser(users, email, password);
    if (result.error || !result.user) {
      setError(result.error || 'Sign in failed.');
      return;
    }
    onAuthSuccess(result.user, undefined, redirectTo);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const norm = normalizeEmail(email);
    if (!isValidEmail(norm)) {
      setError('Enter a valid account email address.');
      return;
    }
    if (isSupabaseConfigured) {
      if (isCoolingDown) {
        setError(`Please wait ${remainingSeconds} seconds before requesting another reset email.`);
        return;
      }
      setSubmitting(true);
      const res = await sendSupabasePasswordReset(norm, '/auth?mode=reset');
      setSubmitting(false);
      if (res.error) {
        if (res.rateLimited) startCooldown(res.retryAfterSeconds || 60);
        setError(res.error);
        return;
      }
      startCooldown(60);
      setSuccessMsg(
        `Password reset link sent to ${norm}. Open the email link (check Spam/Promotions too) to choose a new password.`
      );
      return;
    }
    const exists = users.some((u) => normalizeEmail(u.email) === norm);
    if (!exists) {
      setError('No account matches that email address.');
      return;
    }
    const code = generateResetCode(norm);
    setIssuedCode(code);
    setResetCode('');
    setSuccessMsg(`A 6-digit verification code has been generated for ${norm}.`);
    setMode('reset');
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    if (isSupabaseConfigured) {
      setSubmitting(true);
      const res = await updateSupabasePassword(password, shops);
      setSubmitting(false);
      if (res.error || !res.user) {
        setError(res.error || 'Password reset failed.');
        return;
      }
      setSuccessMsg('Password updated successfully. You are now signed in.');
      setTimeout(() => {
        onAuthSuccess(res.user!, undefined, redirectTo);
      }, 400);
      return;
    }
    const result = verifyAndResetPassword(users, email, resetCode, password);
    if (result.error || !result.user || !result.users) {
      setError(result.error || 'Password reset failed.');
      return;
    }
    setSuccessMsg('Password updated successfully. You are now signed in.');
    setTimeout(() => {
      onAuthSuccess(result.user!, result.users!, redirectTo);
    }, 600);
  };

  const handleQuickAccountFill = (user: AuthUser) => {
    setMode('login');
    setEmail(user.email);
    setPassword('');
    setError('');
    setSuccessMsg(`Selected ${user.email}. Enter your password or use Forgot Password to reset.`);
  };

  const shopNameBySlug = new Map(shops.map((s) => [s.slug, s.name]));

  return (
    <div className="min-h-screen auth-peach-glow text-[#111827] flex flex-col">
      <header className="bg-white/90 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4B5563] hover:text-[#111827] whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <span className="h-5 w-px bg-[#E5E7EB] hidden sm:inline-block" aria-hidden="true" />
            <SnapOrderLogo size="sm" />
          </div>
          <div className="flex items-center gap-3 sm:gap-4 text-xs font-semibold text-[#4B5563]">
            <AppearanceControls compact />
            <button
              type="button"
              onClick={() => onNavigate({ view: 'contact' })}
              className="hover:text-[#FF6B00] whitespace-nowrap cursor-pointer hidden sm:inline"
            >
              Contact
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'privacy' })}
              className="hover:text-[#FF6B00] whitespace-nowrap cursor-pointer hidden sm:inline"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'terms' })}
              className="hover:text-[#FF6B00] whitespace-nowrap cursor-pointer hidden sm:inline"
            >
              Terms
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className={`w-full ${showLocalDirectory ? 'max-w-4xl lg:grid-cols-12' : 'max-w-md'} grid grid-cols-1 gap-6 items-stretch`}>
          {/* Left Form Card (Sign In / Forgot / Reset) */}
          <div className={`${showLocalDirectory ? 'lg:col-span-7' : ''} bg-white border border-[#E5E7EB] rounded-2xl saas-shadow-lg p-6 sm:p-8 flex flex-col justify-center`}>
            <div className="mb-4 flex flex-col gap-1">
              <SnapOrderLogo size="sm" />
              <p className="text-xs font-medium text-[#6B7280]">
                {brandSettings.brandTagline || OFFICIAL_BRAND_TAGLINE}
              </p>
            </div>
            <div className="mb-5 inline-flex items-center gap-1.5 self-start rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1 text-[11px] font-semibold text-[#065F46]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
              Tenant Isolated · Protected Session
            </div>

            {currentUser && mode !== 'reset' ? (
              <div className="space-y-5 text-center sm:text-left">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#ECFDF5] text-[#0C831F]">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-[#111827]">Signed in as {currentUser.name}</h1>
                  <p className="text-sm text-[#4B5563] mt-1">
                    {currentUser.email}
                    {currentUser.shopSlug
                      ? ` · ${shopNameBySlug.get(currentUser.shopSlug) || currentUser.shopSlug}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        currentUser.role === 'admin'
                          ? { view: 'admin' }
                          : {
                              view: 'dashboard',
                              shopSlug: currentUser.shopSlug || shops[0]?.slug,
                              tab: 'orders',
                            }
                      )
                    }
                    className="rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
                  >
                    Go to Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="rounded-full border border-[#E5E7EB] bg-white px-5 py-2.5 text-sm font-semibold text-[#4B5563] hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <h1 className="text-2xl font-bold text-[#111827] tracking-tight">
                    {mode === 'login' && 'Store Owner Sign In'}
                    {mode === 'forgot' && 'Reset your password'}
                    {mode === 'reset' && 'Set a new password'}
                  </h1>
                  <p className="text-sm text-[#4B5563] mt-1">
                    {mode === 'login' &&
                      'Sign in with your assigned store owner email and password to manage orders, catalog, and payments.'}
                    {mode === 'forgot' &&
                      (isSupabaseConfigured
                        ? 'Enter your account email to receive a secure password reset link.'
                        : 'Enter your account email to generate a 6-digit verification code.')}
                    {mode === 'reset' &&
                      (isSupabaseConfigured
                        ? `Choose a new password for your ${brandSettings.brandName} account.`
                        : 'Enter the verification code and choose a new password.')}
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    {error}
                  </div>
                )}

                {successMsg && (
                  <div
                    role="status"
                    className="mb-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-medium text-[#065F46]"
                  >
                    {successMsg}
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
                      <label htmlFor="auth-email" className="block text-xs font-semibold text-[#111827] mb-1">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="auth-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@yourstore.in"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="auth-password" className="text-xs font-semibold text-[#111827]">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter password"
                          className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-3 cursor-pointer">
                      <input
                        id="auth-privacy-consent"
                        type="checkbox"
                        required
                        checked={privacyAccepted}
                        onChange={(e) => setPrivacyAccepted(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                      />
                      <span className="text-[11px] leading-relaxed text-[#4B5563]">
                        I acknowledge {brandSettings.brandName}&apos;s{' '}
                        <button
                          type="button"
                          onClick={() => onNavigate({ view: 'privacy' })}
                          className="font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                        >
                          Privacy Policy
                        </button>{' '}
                        &amp;{' '}
                        <button
                          type="button"
                          onClick={() => onNavigate({ view: 'terms' })}
                          className="font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                        >
                          Terms
                        </button>{' '}
                        for processing my account email and login session.
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={submitting || !privacyAccepted}
                      className="w-full rounded-full btn-brand-orange py-2.5 text-sm font-bold disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {submitting ? 'Signing In...' : 'Sign In'}
                    </button>

                    {passkeySupported && (
                      <button
                        type="button"
                        disabled={passkeyBusy}
                        onClick={async () => {
                          setError('');
                          setSuccessMsg('');
                          setPasskeyBusy(true);
                          const res = await promptPasskeyQuickSignIn(email);
                          setPasskeyBusy(false);
                          if (res.verifiedEmail) {
                            setEmail(res.verifiedEmail);
                          }
                          if (res.ok) {
                            setSuccessMsg(res.message);
                          } else {
                            setError(res.message);
                          }
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white hover:bg-slate-50 py-2.5 text-sm font-bold text-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Fingerprint className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                        {passkeyBusy ? 'Checking Passkey...' : 'Sign in with Passkey'}
                      </button>
                    )}

                    <p className="text-xs text-[#6B7280] pt-3 border-t border-[#F3F4F6] leading-relaxed">
                      Need a store login? Reach out via{' '}
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'contact' })}
                        className="font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                      >
                        Contact Support
                      </button>{' '}
                      to get your shop onboarded.
                    </p>
                  </form>
                )}

                {mode === 'forgot' && (
                  <form onSubmit={handleForgotSubmit} className="space-y-4">
                    <div>
                      <label htmlFor="fp-email" className="block text-xs font-semibold text-[#111827] mb-1">
                        Account Email Address
                      </label>
                      <input
                        id="fp-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@yourstore.in"
                        className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting || (isSupabaseConfigured && isCoolingDown)}
                      className="w-full rounded-full btn-brand-orange py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {submitting
                        ? 'Sending...'
                        : isSupabaseConfigured
                          ? isCoolingDown
                            ? `Resend available in ${remainingSeconds}s`
                            : 'Send Password Reset Email'
                          : 'Send Reset Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="w-full text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
                    >
                      Back to Sign In
                    </button>
                  </form>
                )}

                {mode === 'reset' && (
                  <form onSubmit={handleResetSubmit} className="space-y-4">
                    {!isSupabaseConfigured && (
                      <div>
                        <label htmlFor="rs-code" className="block text-xs font-semibold text-[#111827] mb-1">
                          6-Digit Verification Code
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                          <input
                            id="rs-code"
                            type="text"
                            required
                            inputMode="numeric"
                            maxLength={6}
                            value={resetCode}
                            onChange={(e) => setResetCode(e.target.value)}
                            placeholder="Enter 6-digit code"
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm font-mono focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                          />
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="rs-pass" className="block text-xs font-semibold text-[#111827] mb-1">
                          New Password
                        </label>
                        <input
                          id="rs-pass"
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="At least 6 characters"
                          className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                        />
                      </div>
                      <div>
                        <label htmlFor="rs-confirm" className="block text-xs font-semibold text-[#111827] mb-1">
                          Confirm New Password
                        </label>
                        <input
                          id="rs-confirm"
                          type="password"
                          required
                          minLength={6}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat password"
                          className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-full btn-brand-orange py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {submitting ? 'Updating...' : 'Update Password & Sign In'}
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="w-full text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
                    >
                      {isSupabaseConfigured ? 'Request a new reset email' : 'Request a new code'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>

          {/* Right Panel: Dev-only local store owner accounts directory */}
          {showLocalDirectory && (
            <aside className="lg:col-span-5 bg-[#0F172A] text-white rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <h2 className="text-lg font-bold">Dev Store Accounts</h2>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Local development preview only. Select a store owner account below to prefill its email.
                </p>

                <div className="mt-5 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {users
                    .filter((u) => u.role === 'owner')
                    .map((u) => {
                      const storeLabel = u.shopSlug
                        ? shopNameBySlug.get(u.shopSlug) || `/${u.shopSlug}`
                        : 'Assigned Store';
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleQuickAccountFill(u)}
                          className="w-full text-left rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 p-3.5 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                            <span className="inline-flex items-center gap-2 min-w-0 truncate">
                              <Store className="w-4 h-4 text-[#FF6B00] shrink-0" aria-hidden="true" />
                              <span className="truncate">{u.name}</span>
                            </span>
                            <span className="text-[10px] font-mono text-slate-300 uppercase shrink-0">
                              owner
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-slate-300 truncate">
                            {u.email}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                            {storeLabel}
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-white/10 text-[11px] text-slate-400 leading-relaxed">
                Local dev owners:{' '}
                <span className="font-mono text-slate-200">sharma@snaporder.app / sharma123</span>,{' '}
                <span className="font-mono text-slate-200">spicehub@snaporder.app / spice123</span>.
              </div>
            </aside>
          )}
        </div>
      </main>
      <footer className="py-5 px-4 border-t border-slate-100 bg-white">
        <BrandFooterCredit />
      </footer>
    </div>
  );
};
