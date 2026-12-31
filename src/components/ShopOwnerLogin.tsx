import React, { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import type { AuthUser, PortalRoute, Shop } from '../types';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { OFFICIAL_BRAND_TAGLINE } from '../utils/platformSettings';
import { BrandFooterCredit } from './BrandFooterCredit';
import { SnapOrderLogo } from './SnapOrderLogo';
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
import { resolveShopTheme } from '../utils/theme';
import { AppearanceControls } from './AppearanceControls';

interface ShopOwnerLoginProps {
  shop: Shop;
  users: AuthUser[];
  currentUser: AuthUser | null;
  onAuthSuccess: (user: AuthUser, nextUsers?: AuthUser[]) => void;
  onSignOut: () => void;
  onNavigate: (route: PortalRoute) => void;
}

export const ShopOwnerLogin: React.FC<ShopOwnerLoginProps> = ({
  shop,
  users,
  currentUser,
  onAuthSuccess,
  onSignOut,
  onNavigate,
}) => {
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const { settings: brandSettings } = usePlatformSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { remainingSeconds, isCoolingDown, startCooldown } = useResetCooldown();

  const assignedOwner = users.find((u) => u.role === 'owner' && u.shopSlug === shop.slug);
  const showLocalHint = import.meta.env.DEV && !isSupabaseConfigured && assignedOwner;
  const isWrongOwner =
    Boolean(currentUser) &&
    currentUser!.role === 'owner' &&
    currentUser!.shopSlug !== shop.slug;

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
      const result = await signInWithSupabase(email, password, {
        requireShopSlug: shop.slug,
        shops: [shop],
      });
      setSubmitting(false);
      if (result.error || !result.user) {
        setError(result.error || 'Sign in failed.');
        return;
      }
      if (result.user.role === 'admin') {
        setError(
          'Super Admin accounts cannot sign in to the Store Owner order dashboard. Please use the Admin Panel to manage stores.'
        );
        return;
      }
      onAuthSuccess(result.user);
      return;
    }
    const result = authenticateUser(users, email, password);
    if (result.error || !result.user) {
      setError(result.error || 'Sign in failed.');
      return;
    }
    if (result.user.role === 'admin') {
      setError(
        'Super Admin accounts cannot sign in to the Store Owner order dashboard. Please use the Admin Panel to manage stores.'
      );
      return;
    }
    if (result.user.role === 'owner' && result.user.shopSlug !== shop.slug) {
      setError(`This login belongs to another store. Please sign in with ${shop.name}'s owner account.`);
      return;
    }
    onAuthSuccess(result.user);
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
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
      const res = await sendSupabasePasswordReset(norm, '/auth?mode=reset&redirect=dashboard');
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
    const target = users.find(
      (u) => normalizeEmail(u.email) === norm && u.role === 'owner' && u.shopSlug === shop.slug
    );
    if (!target) {
      setError(`No store owner account for ${shop.name} matches that email.`);
      return;
    }
    const code = generateResetCode(norm);
    setIssuedCode(code);
    setResetCode('');
    setStatusMsg(`A 6-digit verification code has been generated for ${norm}.`);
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
      const res = await updateSupabasePassword(password, [shop]);
      setSubmitting(false);
      if (res.error || !res.user) {
        setError(res.error || 'Password reset failed.');
        return;
      }
      if (res.user.role === 'owner' && res.user.shopSlug !== shop.slug) {
        setError(`This account does not have access to ${shop.name}.`);
        return;
      }
      onAuthSuccess(res.user);
      return;
    }
    const res = verifyAndResetPassword(users, email, resetCode, password);
    if (res.error || !res.user || !res.users) {
      setError(res.error || 'Password reset failed.');
      return;
    }
    if (res.user.role === 'owner' && res.user.shopSlug !== shop.slug) {
      setError(`This account does not have access to ${shop.name}.`);
      return;
    }
    onAuthSuccess(res.user, res.users);
  };

  const logoSrc = shop.qrDesign?.logoImageUrl;
  const theme = resolveShopTheme(shop);

  return (
    <div
      className="min-h-screen auth-peach-glow text-[#111827] flex flex-col"
    >
      <header className="bg-white/90 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'storefront', shopSlug: shop.slug })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to {shop.name}</span>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <AppearanceControls compact />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-emerald-200 px-3 py-1 text-[11px] font-semibold text-[#065F46] whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Tenant Isolated · Protected Session</span>
              <span className="sm:hidden">Protected</span>
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-[#E5E7EB] bg-white saas-shadow-lg">
          {/* Branded Store Side Panel */}
          <aside
            className="relative lg:col-span-5 text-white p-7 sm:p-9 flex flex-col justify-between overflow-hidden"
            style={{
              background: `linear-gradient(155deg, ${theme.primaryColor} 0%, #0F172A 100%)`,
            }}
          >
            {theme.bannerUrl && (
              <>
                <img
                  src={theme.bannerUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-35"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background: `linear-gradient(160deg, ${theme.primaryColor}D9 0%, #0F172AE8 100%)`,
                  }}
                />
              </>
            )}
            <div className="relative z-10">
              <div
                className="w-14 h-14 rounded-2xl border border-white/25 overflow-hidden flex items-center justify-center mb-5"
                style={{ backgroundColor: `${theme.accentColor}40` }}
              >
                {logoSrc ? (
                  <img src={logoSrc} alt={`${shop.name} logo`} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-2xl font-extrabold font-display">
                    {shop.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </div>
              <div
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'rgba(255,255,255,0.82)' }}
              >
                {shop.businessType === 'restaurant' ? 'Restaurant Owner Portal' : 'Shop Owner Portal'}
              </div>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold leading-tight font-display">
                {shop.name}
              </h1>
              <p className="mt-2.5 text-sm text-white/85 leading-relaxed">
                {theme.bannerHeadline ||
                  shop.tagline ||
                  'Manage live orders, menu items, delivery charges, QR posters, offers, and customer loyalty rewards.'}
              </p>
            </div>

            <div className="relative z-10 mt-8 pt-4 border-t border-white/15 space-y-2 text-xs text-white/80">
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
                  Powered by
                </div>
                <SnapOrderLogo variant="full" size="sm" inverted />
                {brandSettings.brandTagline && brandSettings.brandTagline !== OFFICIAL_BRAND_TAGLINE && (
                  <p className="text-[11px] text-white/75">{brandSettings.brandTagline}</p>
                )}
              </div>
              {showLocalHint && assignedOwner && (
                <div className="mt-2 rounded-lg bg-black/25 border border-white/15 p-3 space-y-1.5">
                  <div className="font-semibold text-white">Dev Hint — Assigned Owner</div>
                  <div className="font-mono text-[11px] text-white/90 break-all">
                    {assignedOwner.email}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setEmail(assignedOwner.email);
                      setPassword('');
                      setError('');
                      setStatusMsg(`Prefilled ${assignedOwner.email}. Enter the owner password to sign in.`);
                    }}
                    className="text-[11px] font-semibold underline underline-offset-2 text-white hover:text-emerald-200 cursor-pointer"
                  >
                    Prefill email
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Login Form */}
          <div className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
            {isWrongOwner && currentUser && (
              <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-amber-900">
                  <div className="font-semibold">Signed in to another store ({currentUser.email})</div>
                  <p className="mt-0.5 text-amber-800">
                    Sign out or enter {shop.name}&apos;s owner credentials below to switch stores.
                  </p>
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
              <h2 className="text-2xl font-bold text-slate-900 font-display">
                {mode === 'login' && 'Owner Sign In'}
                {mode === 'forgot' && 'Reset Owner Password'}
                {mode === 'reset' && 'Set a New Password'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {mode === 'login' && `Sign in to open the ${shop.name} management dashboard.`}
                {mode === 'forgot' &&
                  (isSupabaseConfigured
                    ? 'Enter your registered owner email to receive a reset link.'
                    : 'Enter your registered owner email to generate a reset code.')}
                {mode === 'reset' &&
                  (isSupabaseConfigured
                    ? 'Choose a new password for your owner account.'
                    : 'Enter the 6-digit code and choose a new password.')}
              </p>
            </div>

            {error && (
              <div role="alert" className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {statusMsg && (
              <div role="status" className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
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
                  <label htmlFor="owner-login-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="owner-login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@yourstore.app"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="owner-login-password" className="text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-semibold hover:underline cursor-pointer"
                      style={{ color: theme.primaryColor }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="owner-login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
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
                  className="w-full rounded-xl py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  {submitting ? 'Signing In...' : `Sign In to ${shop.name}`}
                </button>

                <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
                  Accounts are provisioned by your {brandSettings.brandName} administrator. Customer ordering requires no login.
                </div>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div>
                  <label htmlFor="owner-fp-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Owner Email Address
                  </label>
                  <input
                    id="owner-fp-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourstore.app"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting || (isSupabaseConfigured && isCoolingDown)}
                  className="w-full rounded-lg py-2.5 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: theme.primaryColor }}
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
                  className="w-full text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Back to Sign In
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                {!isSupabaseConfigured && (
                  <div>
                    <label htmlFor="owner-rs-code" className="block text-xs font-semibold text-slate-700 mb-1">
                      6-Digit Verification Code
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        id="owner-rs-code"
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
                    <label htmlFor="owner-rs-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                      New Password
                    </label>
                    <input
                      id="owner-rs-pass"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F9FAFB] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label htmlFor="owner-rs-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="owner-rs-confirm"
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
                  className="w-full rounded-lg py-2.5 text-sm font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  Update Password &amp; Sign In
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
      <footer className="py-5 px-4 border-t border-slate-100 bg-white">
        <BrandFooterCredit />
      </footer>
    </div>
  );
};
