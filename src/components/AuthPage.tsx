import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Store,
} from 'lucide-react';
import type { AuthMode, AuthUser, PortalRoute, Shop } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  sendSupabasePasswordReset,
  signInWithSupabase,
  updateSupabasePassword,
} from '../services/authService';
import {
  authenticateAdminUser,
  authenticateUser,
  generateResetCode,
  isValidEmail,
  normalizeEmail,
  verifyAndResetPassword,
} from '../utils/auth';

interface AuthPageProps {
  initialMode?: AuthMode;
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
  redirectTo,
  users,
  shops,
  currentUser,
  onAuthSuccess,
  onSignOut,
  onNavigate,
}) => {
  const [mode, setMode] = useState<AuthMode>(
    initialMode === 'forgot' || initialMode === 'reset' ? initialMode : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
        requireRole: redirectTo === 'admin' ? 'admin' : undefined,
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
    const result =
      redirectTo === 'admin'
        ? authenticateAdminUser(users, email, password)
        : authenticateUser(users, email, password);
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
      setSubmitting(true);
      const res = await sendSupabasePasswordReset(norm, '/auth?mode=reset');
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setSuccessMsg(
        `Password reset link sent to ${norm}. Open the email link to choose a new password.`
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
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>SnapOrder</span>
          </button>
          <div className="flex items-center gap-3 text-xs font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'developer' })}
              className="hover:text-slate-900 whitespace-nowrap cursor-pointer hidden sm:inline"
            >
              Developer
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'privacy' })}
              className="hover:text-slate-900 whitespace-nowrap cursor-pointer hidden sm:inline"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'terms' })}
              className="hover:text-slate-900 whitespace-nowrap cursor-pointer hidden sm:inline"
            >
              Terms
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className={`w-full ${showLocalDirectory ? 'max-w-4xl lg:grid-cols-12' : 'max-w-md'} grid grid-cols-1 gap-6 items-stretch`}>
          {/* Left Form Card (Sign In / Forgot / Reset only — no public register page) */}
          <div className={`${showLocalDirectory ? 'lg:col-span-7' : ''} bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-center`}>
            {currentUser && mode !== 'reset' ? (
              <div className="space-y-5 text-center sm:text-left">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-50 text-[#0B6E4F]">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Signed in as {currentUser.name}</h1>
                  <p className="text-sm text-slate-600 mt-1">
                    {currentUser.email} · {currentUser.role === 'admin' ? 'Super Admin' : `Store Owner${currentUser.shopSlug ? ` · ${shopNameBySlug.get(currentUser.shopSlug) || currentUser.shopSlug}` : ''}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      currentUser.role === 'admin'
                        ? onNavigate({ view: 'admin' })
                        : onNavigate({
                            view: 'dashboard',
                            shopSlug: currentUser.shopSlug || shops[0]?.slug,
                            tab: 'orders',
                          })
                    }
                    className="rounded-lg bg-[#0B6E4F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#095a40] cursor-pointer"
                  >
                    Go to Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <h1 className="text-2xl font-bold text-slate-900">
                    {mode === 'login' && (redirectTo === 'admin' ? 'Super Admin Sign In' : 'Sign in to SnapOrder')}
                    {mode === 'forgot' && 'Reset your password'}
                    {mode === 'reset' && 'Set a new password'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    {mode === 'login' &&
                      (redirectTo === 'admin'
                        ? 'Enter your Super Admin Email ID and Password to open the Admin Console.'
                        : 'Sign in with your Super Admin or assigned Shop Owner account.')}
                    {mode === 'forgot' &&
                      (isSupabaseConfigured
                        ? 'Enter your account email to receive a secure password reset link.'
                        : 'Enter your account email to generate a 6-digit verification code.')}
                    {mode === 'reset' &&
                      (isSupabaseConfigured
                        ? 'Choose a new password for your SnapOrder account.'
                        : 'Enter the verification code and choose a new password.')}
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

                {successMsg && (
                  <div
                    role="status"
                    className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
                  >
                    {successMsg}
                    {issuedCode && mode === 'reset' && (
                      <div className="mt-1.5 font-mono text-sm font-bold text-[#0B6E4F]">
                        Verification Code: {issuedCode}
                      </div>
                    )}
                  </div>
                )}

                {mode === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="auth-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Enter account email"
                          className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#0B6E4F]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="auth-password" className="text-xs font-semibold text-slate-700">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-semibold text-[#0B6E4F] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter password"
                          className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#0B6E4F]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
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
                      className="w-full rounded-lg bg-[#0B6E4F] py-2.5 text-sm font-semibold text-white hover:bg-[#095a40] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {submitting ? 'Signing In...' : 'Sign In'}
                    </button>

                    <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
                      Need a store owner login? Accounts are provisioned by the platform administrator inside the Super Admin Console when a store is onboarded.
                    </p>
                  </form>
                )}

                {mode === 'forgot' && (
                  <form onSubmit={handleForgotSubmit} className="space-y-4">
                    <div>
                      <label htmlFor="fp-email" className="block text-xs font-semibold text-slate-700 mb-1">
                        Account Email Address
                      </label>
                      <input
                        id="fp-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@yourstore.in"
                        className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#0B6E4F]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-lg bg-[#0B6E4F] py-2.5 text-sm font-semibold text-white hover:bg-[#095a40] disabled:opacity-60 cursor-pointer"
                    >
                      {submitting
                        ? 'Sending...'
                        : isSupabaseConfigured
                          ? 'Send Password Reset Email'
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
                  <form onSubmit={handleResetSubmit} className="space-y-4">
                    {!isSupabaseConfigured && (
                      <div>
                        <label htmlFor="rs-code" className="block text-xs font-semibold text-slate-700 mb-1">
                          6-Digit Verification Code
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                          <input
                            id="rs-code"
                            type="text"
                            required
                            inputMode="numeric"
                            maxLength={6}
                            value={resetCode}
                            onChange={(e) => setResetCode(e.target.value)}
                            placeholder="Enter 6-digit code"
                            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
                          />
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="rs-pass" className="block text-xs font-semibold text-slate-700 mb-1">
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
                          className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#0B6E4F]"
                        />
                      </div>
                      <div>
                        <label htmlFor="rs-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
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
                          className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#0B6E4F]"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-lg bg-[#0B6E4F] py-2.5 text-sm font-semibold text-white hover:bg-[#095a40] disabled:opacity-60 cursor-pointer"
                    >
                      {submitting ? 'Updating...' : 'Update Password & Sign In'}
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="w-full text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      {isSupabaseConfigured ? 'Request a new reset email' : 'Request a new code'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>

          {/* Right Panel: Dev-only Active Portal Accounts & demo credentials (local mode only) */}
          {showLocalDirectory && (
            <aside className="lg:col-span-5 bg-slate-900 text-white rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <h2 className="text-lg font-bold">Active Portal Accounts ({users.length})</h2>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Select any provisioned account to prefill its email. New shop owner accounts are created inside the Super Admin Console. Customer storefronts never require sign-in.
                </p>

                <div className="mt-5 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {users.map((u) => {
                    const storeLabel = u.shopSlug
                      ? shopNameBySlug.get(u.shopSlug) || `/${u.shopSlug}`
                      : 'All Stores';
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleQuickAccountFill(u)}
                        className="w-full text-left rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 p-3.5 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                          <span className="inline-flex items-center gap-2 min-w-0 truncate">
                            {u.role === 'admin' ? (
                              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                            ) : (
                              <Store className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">{u.name}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-300 uppercase shrink-0">
                            {u.role}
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
                Demo credentials: <span className="font-mono text-slate-200">admin@snaporder.app / admin123</span>,{' '}
                <span className="font-mono text-slate-200">sharma@snaporder.app / sharma123</span>,{' '}
                <span className="font-mono text-slate-200">spicehub@snaporder.app / spice123</span>.
              </div>
            </aside>
          )}
        </div>
      </main>
    </div>
  );
};
