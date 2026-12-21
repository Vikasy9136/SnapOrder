import React, { useMemo, useState } from 'react';
import { Pencil, Plus, ShieldCheck, Store, Trash2, X } from 'lucide-react';
import type { AuthUser, Shop } from '../../types';
import { deleteAdminUser, upsertAdminUser, upsertShopOwnerUser } from '../../utils/auth';

interface AdminAccountsTabProps {
  users: AuthUser[];
  shops: Shop[];
  currentUser: AuthUser;
  onUsersChange: (users: AuthUser[]) => void;
  onCurrentUserChange: (user: AuthUser) => void;
}

interface AdminModalState {
  mode: 'create_admin' | 'edit_admin' | 'edit_owner';
  id?: string;
  shopSlug?: string;
  name: string;
  email: string;
  password: string;
}

export const AdminAccountsTab: React.FC<AdminAccountsTabProps> = ({
  users,
  shops,
  currentUser,
  onUsersChange,
  onCurrentUserChange,
}) => {
  const [modal, setModal] = useState<AdminModalState | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const admins = useMemo(() => users.filter((u) => u.role === 'admin'), [users]);
  const owners = useMemo(() => users.filter((u) => u.role === 'owner'), [users]);
  const shopNameBySlug = useMemo(() => new Map(shops.map((s) => [s.slug, s.name])), [shops]);

  const openCreateAdmin = () => {
    setError('');
    setModal({ mode: 'create_admin', name: '', email: '', password: '' });
  };

  const openEditAdmin = (u: AuthUser) => {
    setError('');
    setModal({ mode: 'edit_admin', id: u.id, name: u.name, email: u.email, password: '' });
  };

  const openEditOwner = (u: AuthUser) => {
    setError('');
    setModal({
      mode: 'edit_owner',
      id: u.id,
      shopSlug: u.shopSlug,
      name: u.name,
      email: u.email,
      password: '',
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    setError('');
    setFeedback('');

    if (modal.mode === 'create_admin' || modal.mode === 'edit_admin') {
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
      return;
    }

    if (!modal.shopSlug) {
      setError('No store is assigned to this owner account.');
      return;
    }
    const res = upsertShopOwnerUser(users, {
      name: modal.name,
      email: modal.email,
      password: modal.password.trim() || undefined,
      shopSlug: modal.shopSlug,
      previousShopSlug: modal.shopSlug,
    });
    if (res.error || !res.users || !res.user) {
      setError(res.error || 'Could not update owner account.');
      return;
    }
    onUsersChange(res.users);
    setFeedback(`Updated shop owner login for ${res.user.email}.`);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Admin &amp; Access Accounts
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Update your Super Admin email &amp; password, add team admins, or reset shop owner logins.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateAdmin}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#095a40] whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Super Admin
        </button>
      </div>

      {feedback && (
        <div role="status" className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}

      {error && !modal && (
        <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Super Admin Accounts */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0B6E4F]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              Super Administrators ({admins.length})
            </h3>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {admins.map((u) => {
            const isSelf = u.id === currentUser.id;
            const isConfirming = confirmDeleteId === u.id;
            return (
              <div
                key={u.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">{u.name}</span>
                    {isSelf && (
                      <span className="text-[11px] font-semibold text-[#0B6E4F] bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                        You
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5 truncate">{u.email}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditAdmin(u)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit Credentials
                  </button>
                  {!isSelf && admins.length > 1 && (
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
      </section>

      {/* Shop Owner Accounts */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
          <Store className="w-4 h-4 text-amber-600" aria-hidden="true" />
          <h3 className="text-sm font-bold text-slate-900">
            Assigned Shop Owner Logins ({owners.length})
          </h3>
        </div>
        {owners.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No shop owner logins provisioned yet. Add owner credentials inside Stores &amp; Tenants.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {owners.map((u) => (
              <div
                key={u.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{u.name}</div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                    {u.email} · {u.shopSlug ? shopNameBySlug.get(u.shopSlug) || `/${u.shopSlug}` : 'Unassigned'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEditOwner(u)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit / Reset Password
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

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
                {modal.mode === 'edit_owner' && 'Edit Shop Owner Login'}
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
                <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700">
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
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F]"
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
                  value={modal.email}
                  onChange={(e) => setModal((p) => (p ? { ...p, email: e.target.value } : p))}
                  placeholder="admin@snaporder.app"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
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
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F]"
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
                  className="rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#095a40] cursor-pointer"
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
