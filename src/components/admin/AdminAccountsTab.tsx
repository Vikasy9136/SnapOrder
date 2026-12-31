import React, { useMemo, useState } from 'react';
import {
  LogOut,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  sendSupabasePasswordReset,
  updateOwnSupabaseProfile,
} from '../../services/authService';
import type { AuthUser } from '../../types';
import { deleteAdminUser, upsertAdminUser } from '../../utils/auth';
import { PasskeySecurityCard } from '../PasskeySecurityCard';

interface AdminAccountsTabProps {
  users: AuthUser[];
  currentUser: AuthUser;
  accountsLoading?: boolean;
  accountsRpcMissing?: boolean;
  accountsError?: string;
  onRefreshAccounts?: () => Promise<void>;
  onUsersChange: (users: AuthUser[]) => void;
  onCurrentUserChange: (user: AuthUser) => void;
  onSignOut: () => void;
}

interface AdminModalState {
  mode: 'create_admin' | 'edit_admin' | 'edit_self_supabase';
  id?: string;
  name: string;
  email: string;
  password: string;
}

function formatLastSeen(iso?: string): string {
  if (!iso) return 'Never signed in';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `Last sign-in ${d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })}`;
}

export const AdminAccountsTab: React.FC<AdminAccountsTabProps> = ({
  users,
  currentUser,
  accountsLoading = false,
  accountsRpcMissing = false,
  accountsError = '',
  onRefreshAccounts,
  onUsersChange,
  onCurrentUserChange,
  onSignOut,
}) => {
  const [modal, setModal] = useState<AdminModalState | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Always include the signed-in Super Admin even if the directory RPC is not installed yet
  const admins = useMemo(() => {
    const onlyAdmins = users.filter((u) => u.role === 'admin');
    if (onlyAdmins.some((u) => u.id === currentUser.id)) return onlyAdmins;
    return currentUser.role === 'admin' ? [currentUser, ...onlyAdmins] : onlyAdmins;
  }, [users, currentUser]);

  const otherAdmins = useMemo(
    () => admins.filter((u) => u.id !== currentUser.id),
    [admins, currentUser.id]
  );

  const openCreateAdmin = () => {
    setError('');
    setModal({ mode: 'create_admin', name: '', email: '', password: '' });
  };

  const openEditAdmin = (u: AuthUser) => {
    setError('');
    setModal({
      mode: isSupabaseConfigured ? 'edit_self_supabase' : 'edit_admin',
      id: u.id,
      name: u.name,
      email: u.email,
      password: '',
    });
  };

  const handleSendResetEmail = async (email: string) => {
    setError('');
    setFeedback('');
    setBusyId(email);
    const res = await sendSupabasePasswordReset(email, '/auth?mode=reset');
    setBusyId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setFeedback(`Password reset link sent to ${email}.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    setError('');
    setFeedback('');

    if (modal.mode === 'edit_self_supabase') {
      setBusyId(currentUser.id);
      const res = await updateOwnSupabaseProfile({
        name: modal.name,
        password: modal.password.trim() || undefined,
      });
      setBusyId(null);
      if (res.error || !res.user) {
        setError(res.error || 'Could not update profile.');
        return;
      }
      onCurrentUserChange(res.user);
      setFeedback(
        modal.password.trim()
          ? 'Admin profile name and password updated in Supabase Auth.'
          : 'Admin profile name updated in Supabase Auth.'
      );
      setModal(null);
      if (onRefreshAccounts) await onRefreshAccounts();
      return;
    }

    const res = upsertAdminUser(users, {
      id: modal.id,
      name: modal.name,
      email: modal.email,
      password: modal.password.trim() || undefined,
    });
    if (res.error || !res.users || !res.user) {
      setError(res.error || 'Could not save admin account.');
      return;
    }
    onUsersChange(res.users);
    if (res.user.id === currentUser.id) {
      onCurrentUserChange(res.user);
    }
    setFeedback(
      modal.mode === 'create_admin'
        ? `Super Admin account created for ${res.user.email}.`
        : `Updated admin credentials for ${res.user.email}.`
    );
    setModal(null);
  };

  const handleDeleteAdmin = (targetId: string) => {
    setFeedback('');
    setError('');
    const res = deleteAdminUser(users, targetId, currentUser.id);
    if (res.error || !res.users) {
      setError(res.error || 'Could not delete admin account.');
      return;
    }
    onUsersChange(res.users);
    setConfirmDeleteId(null);
    setFeedback('Admin account removed.');
  };

  const selfInitial = (currentUser.name || currentUser.email || 'A').trim().charAt(0).toUpperCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Admin &amp; Access
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Only Super Administrator details, credentials, and session controls appear here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {isSupabaseConfigured && onRefreshAccounts && (
            <button
              type="button"
              onClick={() => void onRefreshAccounts()}
              disabled={accountsLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${accountsLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {accountsLoading ? 'Syncing...' : 'Refresh'}
            </button>
          )}
          {!isSupabaseConfigured && (
            <button
              type="button"
              onClick={openCreateAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Super Admin
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Logout
          </button>
        </div>
      </div>

      {isSupabaseConfigured && accountsRpcMissing && (
        <div
          role="status"
          className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 leading-relaxed"
        >
          <div className="font-semibold">Showing your signed-in Super Admin account</div>
          <p className="mt-1 text-amber-800">
            To sync additional Super Admin accounts from Supabase Auth, run{' '}
            <span className="font-mono font-semibold">
              supabase/migrations/20261221090000_admin_accounts_rpc.sql
            </span>{' '}
            once in your Supabase SQL Editor, then click Refresh.
          </p>
        </div>
      )}

      {isSupabaseConfigured && accountsError && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {accountsError}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          {feedback}
        </div>
      )}

      {error && !modal && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}

      {/* Signed-in Admin Profile Card */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">Your Admin Account</h3>
          </div>
          <span className="text-[11px] font-semibold text-[#0C831F] bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
            Super Admin
          </span>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-12 h-12 rounded-xl bg-[#0F172A] text-white flex items-center justify-center text-lg font-bold shrink-0"
              aria-hidden="true"
            >
              {selfInitial}
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold text-slate-900 truncate">{currentUser.name}</div>
              <div className="text-xs font-mono text-slate-600 truncate mt-0.5">
                {currentUser.email}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                {isSupabaseConfigured ? formatLastSeen(currentUser.lastSignInAt) : 'Active admin session'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openEditAdmin(currentUser)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              {isSupabaseConfigured ? 'Edit My Profile' : 'Edit Credentials'}
            </button>

            {isSupabaseConfigured && (
              <button
                type="button"
                disabled={busyId === currentUser.email}
                onClick={() => void handleSendResetEmail(currentUser.email)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Password Email
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Logout
            </button>
          </div>
        </div>
      </section>

      <PasskeySecurityCard
        userId={currentUser.id}
        email={currentUser.email}
        role="admin"
        displayName={currentUser.name}
      />

      {/* Other Super Administrators */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              All Super Administrators ({admins.length})
            </h3>
          </div>
          {isSupabaseConfigured && (
            <span className="text-[11px] font-medium text-slate-500">
              Verified via Supabase Auth
            </span>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {admins.map((u) => {
            const isSelf = u.id === currentUser.id;
            const isConfirming = confirmDeleteId === u.id;
            const isBusy = busyId === u.id || busyId === u.email;
            return (
              <div
                key={u.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">{u.name}</span>
                    {isSelf && (
                      <span className="text-[11px] font-semibold text-[#0C831F] bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                        You
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                    {u.email}
                    {isSupabaseConfigured && u.lastSignInAt && (
                      <span className="font-sans text-slate-400">
                        {' '}
                        · {formatLastSeen(u.lastSignInAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(!isSupabaseConfigured || isSelf) && (
                    <button
                      type="button"
                      onClick={() => openEditAdmin(u)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      {isSupabaseConfigured ? 'Edit Profile' : 'Edit'}
                    </button>
                  )}

                  {isSupabaseConfigured && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSendResetEmail(u.email)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      Send Reset Email
                    </button>
                  )}

                  {!isSupabaseConfigured && !isSelf && admins.length > 1 && (
                    isConfirming ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteAdmin(u.id)}
                          className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(u.id)}
                        aria-label={`Remove admin ${u.email}`}
                        className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {otherAdmins.length === 0 && (
          <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 text-xs text-slate-500">
            No other Super Administrator accounts configured.
          </div>
        )}
      </section>

      {isSupabaseConfigured && (
        <p className="text-xs text-slate-500">
          To add another Super Administrator, create the user under{' '}
          <span className="font-semibold text-slate-700">Authentication → Users → Add User</span> in
          Supabase with role <span className="font-mono font-semibold text-slate-700">admin</span>,
          then click <span className="font-semibold text-slate-700">Refresh</span> above.
        </p>
      )}

      {/* Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 id="account-modal-title" className="text-lg font-bold text-slate-900">
                {modal.mode === 'create_admin' && 'Add Super Admin'}
                {modal.mode === 'edit_admin' && 'Edit Admin Credentials'}
                {modal.mode === 'edit_self_supabase' && 'Edit My Admin Profile'}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700"
                >
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="acc-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="acc-name"
                  type="text"
                  required
                  value={modal.name}
                  onChange={(e) => setModal((p) => (p ? { ...p, name: e.target.value } : p))}
                  placeholder="e.g. Vikash Kumar"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div>
                <label htmlFor="acc-email" className="block text-xs font-semibold text-slate-700 mb-1">
                  Email ID *
                </label>
                <input
                  id="acc-email"
                  type="email"
                  required
                  disabled={modal.mode === 'edit_self_supabase'}
                  value={modal.email}
                  onChange={(e) => setModal((p) => (p ? { ...p, email: e.target.value } : p))}
                  placeholder="duklo.app@gmail.com"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div>
                <label htmlFor="acc-password" className="block text-xs font-semibold text-slate-700 mb-1">
                  {modal.mode === 'create_admin' ? 'Password *' : 'New Password (optional)'}
                </label>
                <input
                  id="acc-password"
                  type="password"
                  required={modal.mode === 'create_admin'}
                  minLength={modal.mode === 'create_admin' ? 6 : undefined}
                  value={modal.password}
                  onChange={(e) => setModal((p) => (p ? { ...p, password: e.target.value } : p))}
                  placeholder={
                    modal.mode === 'create_admin'
                      ? 'Minimum 6 characters'
                      : 'Leave blank to keep current password'
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === currentUser.id}
                  className="rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] disabled:opacity-60 cursor-pointer"
                >
                  {modal.mode === 'create_admin' ? 'Create Admin' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
