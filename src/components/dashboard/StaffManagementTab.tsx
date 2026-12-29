import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  ChefHat,
  Copy,
  KeyRound,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  createWaiterAuthAccount,
  deleteStoreStaff,
  fetchStoreStaff,
  toggleWaiterOnDuty,
  upsertStoreStaff,
} from '../../services/staffService';
import type { PortalRoute, Shop, StaffRole, StoreStaff, SubscriptionPlanRecord, TableQrRecord } from '../../types';
import { countAssignedOccupiedTables } from '../../utils/waiterAssignment';
import {
  generateStaffPin,
  getStoreStaffQuota,
  STAFF_ROLE_LABELS,
  validateStaffPin,
} from '../../utils/staffLogic';
import { resolveEnableTableOrdering } from '../../utils/tableOrdering';
import { useToast } from '../Toast';

interface StaffManagementTabProps {
  shop: Shop;
  plans: SubscriptionPlanRecord[];
  tableQrCodes?: TableQrRecord[];
  onGoToSubscription: () => void;
  onNavigate: (route: PortalRoute) => void;
}

interface StaffFormState {
  id?: string;
  name: string;
  phone: string;
  email: string;
  password: string;
  role: StaffRole;
  pinCode: string;
  isOnDuty: boolean;
  isActive: boolean;
}

const ROLE_BADGE_CLASS: Record<StaffRole, string> = {
  chef: 'bg-orange-50 text-[#CC5500] border-orange-200',
  waiter: 'bg-emerald-50 text-[#065F46] border-emerald-200',
  captain: 'bg-teal-50 text-teal-800 border-teal-200',
  cashier: 'bg-blue-50 text-blue-800 border-blue-200',
  manager: 'bg-purple-50 text-purple-800 border-purple-200',
};

export const StaffManagementTab: React.FC<StaffManagementTabProps> = ({
  shop,
  plans,
  tableQrCodes = [],
  onGoToSubscription,
  onNavigate,
}) => {
  const { showToast } = useToast();
  const [staffList, setStaffList] = useState<StoreStaff[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [formError, setFormError] = useState('');
  const [revealedPinIds, setRevealedPinIds] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<StaffFormState>({
    name: '',
    phone: '',
    email: '',
    password: '',
    role: resolveEnableTableOrdering(shop) ? 'waiter' : 'cashier',
    pinCode: generateStaffPin(),
    isOnDuty: true,
    isActive: true,
  });

  const tableOrderingEnabled = resolveEnableTableOrdering(shop);
  const staffLoginUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/${shop.slug}/staff`
      : `/${shop.slug}/staff`;

  const quota = getStoreStaffQuota(shop, plans, staffList);

  const loadStaff = async () => {
    setLoading(true);
    try {
      const data = await fetchStoreStaff(shop.id);
      setStaffList(data);
    } catch (err) {
      showToast({
        title: 'Could not load staff',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStaff();
  }, [shop.id]);

  const openCreateModal = () => {
    if (quota.isAtLimit) return;
    setFormError('');
    setForm({
      name: '',
      phone: '',
      email: '',
      password: '',
      role: tableOrderingEnabled ? 'waiter' : 'cashier',
      pinCode: generateStaffPin(),
      isOnDuty: true,
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (member: StoreStaff) => {
    setFormError('');
    setForm({
      id: member.id,
      name: member.name,
      phone: member.phone,
      email: member.email,
      password: '',
      role: member.role,
      pinCode: member.pinCode,
      isOnDuty: member.isOnDuty !== false,
      isActive: member.isActive,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!form.name.trim()) {
      setFormError('Staff name is required.');
      return;
    }
    if (!form.phone.trim() && !form.email.trim()) {
      setFormError('Enter either a mobile number or email for staff login.');
      return;
    }
    const pinCheck = validateStaffPin(form.pinCode);
    if (!pinCheck.valid) {
      setFormError(pinCheck.error || 'Enter a valid 4–6 digit PIN.');
      return;
    }

    // Re-check quota when creating a new active member or reactivating an inactive one
    const existing = form.id ? staffList.find((s) => s.id === form.id) : undefined;
    const addsActiveSeat =
      (!existing && form.isActive) || (existing && !existing.isActive && form.isActive);
    if (addsActiveSeat && quota.activeCount >= quota.maxAllowed) {
      setFormError(
        `Your ${quota.planName} plan allows up to ${quota.maxAllowed} active staff member${quota.maxAllowed === 1 ? '' : 's'}. Upgrade to add more.`
      );
      return;
    }

    setSaving(true);
    try {
      let createdAuthUserId: string | undefined;
      let authNote = '';
      if (!form.id && form.email.trim() && form.password.trim().length >= 6) {
        const authRes = await createWaiterAuthAccount({
          email: form.email.trim(),
          password: form.password.trim(),
          name: form.name.trim(),
          storeId: shop.id,
        });
        if (authRes.authUserId) createdAuthUserId = authRes.authUserId;
        if (authRes.note) authNote = ` · ${authRes.note}`;
        if (authRes.error) {
          authNote = ` · (Email login skipped: ${authRes.error})`;
        }
      }

      const res = await upsertStoreStaff({
        id: form.id,
        storeId: shop.id,
        authUserId: createdAuthUserId ?? existing?.authUserId ?? null,
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        role: form.role,
        pinCode: pinCheck.normalized,
        isOnDuty: form.isOnDuty,
        isActive: form.isActive,
      });
      setStaffList((prev) =>
        prev.some((s) => s.id === res.staff.id)
          ? prev.map((s) => (s.id === res.staff.id ? res.staff : s))
          : [...prev, res.staff]
      );
      setModalOpen(false);
      showToast({
        title: form.id ? 'Staff member updated' : `${res.staff.name} added`,
        description: `Login PIN: ${res.staff.pinCode} · Role: ${STAFF_ROLE_LABELS[res.staff.role]}${authNote}`,
        variant: 'success',
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: StoreStaff) => {
    if (!member.isActive && quota.activeCount >= quota.maxAllowed) {
      showToast({
        title: 'Plan staff limit reached',
        description: `Upgrade from ${quota.planName} to reactivate more staff.`,
        variant: 'error',
      });
      return;
    }
    try {
      const res = await upsertStoreStaff({ ...member, isActive: !member.isActive });
      setStaffList((prev) => prev.map((s) => (s.id === res.staff.id ? res.staff : s)));
      showToast({
        title: res.staff.isActive ? `${member.name} activated` : `${member.name} deactivated`,
        variant: 'info',
      });
    } catch (err) {
      showToast({
        title: 'Could not update status',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (member: StoreStaff) => {
    try {
      await deleteStoreStaff(member.id);
      setStaffList((prev) => prev.filter((s) => s.id !== member.id));
      showToast({ title: `${member.name} removed`, variant: 'info' });
    } catch (err) {
      showToast({
        title: 'Could not remove staff',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleCopyStaffUrl = async () => {
    try {
      await navigator.clipboard.writeText(staffLoginUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
      showToast({ title: 'Staff login link copied', variant: 'success' });
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header + Quota Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl sm:text-2xl font-bold text-[#111827] font-display">
              Staff &amp; Role Management
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tabular-nums ${
                quota.isAtLimit
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-[#ECFDF5] text-[#065F46] border-emerald-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Staff Used: {quota.activeCount} / {quota.maxAllowed} ({quota.planName})
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Give Chefs, Waiters, Cashiers, and Managers quick 4-digit PIN access without sharing your owner password.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={quota.isAtLimit}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-4 py-2.5 text-sm font-bold shadow-xs shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Staff
        </button>
      </div>

      {/* Upgrade Gate Card when limit reached */}
      {quota.isAtLimit && (
        <div className="rounded-2xl border border-[#FED7AA] bg-gradient-to-r from-[#FFF5EB] to-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FF6B00] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#111827]">
                Staff limit reached on {quota.planName} ({quota.activeCount} / {quota.maxAllowed})
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Upgrade your plan to unlock more Chef, Waiter, Cashier, and Manager logins (Growth: 5 staff, Pro: 20 staff).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToSubscription}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2.5 text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
          >
            Upgrade Plan to Add More Staff
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Dedicated Staff Portal & Quick Launch Links */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Dedicated Staff Login URL
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="text-xs sm:text-sm font-mono font-bold text-[#111827] bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 break-all">
              {staffLoginUrl}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyStaffUrl()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#0C831F]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUrl ? 'Copied' : 'Copy Link'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'chef_kds', shopSlug: shop.slug })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 hover:bg-orange-100 text-[#CC5500] px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            <ChefHat className="w-4 h-4" aria-hidden="true" />
            Chef KDS
          </button>
          {tableOrderingEnabled && (
            <button
              type="button"
              onClick={() => onNavigate({ view: 'waiter_panel', shopSlug: shop.slug })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#065F46] px-3.5 py-2 text-xs font-bold cursor-pointer"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              Waiter Panel
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate({ view: 'staff_login', shopSlug: shop.slug })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            Open Login
          </button>
        </div>
      </div>

      {/* Staff Table / Cards */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading staff directory...
        </div>
      ) : staffList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FFF5EB] text-[#FF6B00] flex items-center justify-center">
            <UserPlus className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-[#111827]">No staff members added yet</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Add your first Chef or Waiter with a 4-digit PIN so they can manage live kitchen tickets and table calls from their own phone or tablet.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            disabled={quota.isAtLimit}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-5 py-2.5 text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Staff Member
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {staffList.map((member) => {
            const pinVisible = Boolean(revealedPinIds[member.id]);
            return (
              <article
                key={member.id}
                className={`rounded-2xl border bg-white p-4 sm:p-5 space-y-3 transition-opacity ${
                  member.isActive ? 'border-slate-200' : 'border-dashed border-slate-300 opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-[#111827] truncate">
                        {member.name}
                      </h3>
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${ROLE_BADGE_CLASS[member.role]}`}
                      >
                        {STAFF_ROLE_LABELS[member.role]}
                      </span>
                      {!member.isActive && (
                        <span className="text-[10px] font-bold uppercase text-slate-500">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 space-y-0.5">
                      {member.phone && <div className="font-mono">{member.phone}</div>}
                      {member.email && <div className="truncate">{member.email}</div>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedPinIds((p) => ({ ...p, [member.id]: !p[member.id] }))
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-xs font-mono font-bold text-slate-800 cursor-pointer shrink-0"
                    title="Click to reveal or hide PIN"
                  >
                    PIN: {pinVisible ? member.pinCode : '••••'}
                  </button>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                  {(member.role === 'waiter' || member.role === 'captain') && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextDuty = member.isOnDuty === false;
                          const updated = await toggleWaiterOnDuty(member, nextDuty);
                          setStaffList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
                          showToast({
                            title: `${member.name} is now ${nextDuty ? 'On Duty' : 'Off Duty'}`,
                            variant: 'info',
                          });
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                          member.isOnDuty === false
                            ? 'border-slate-200 bg-slate-100 text-slate-600'
                            : 'border-emerald-200 bg-[#ECFDF5] text-[#065F46]'
                        }`}
                      >
                        {member.isOnDuty === false ? 'Off Duty' : 'On Duty'}
                      </button>
                      <span className="text-[11px] font-mono font-bold text-slate-500 px-1">
                        {countAssignedOccupiedTables(member.id, tableQrCodes)} active table{countAssignedOccupiedTables(member.id, tableQrCodes) === 1 ? '' : 's'}
                      </span>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(member)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    {member.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(member)}
                    aria-label={`Remove ${member.name}`}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 py-1.5 text-xs font-semibold text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-modal-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[92vh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 id="staff-modal-title" className="text-base sm:text-lg font-bold text-[#111827]">
                {form.id ? 'Edit Staff Member' : 'Add Staff Member'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close staff modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
              {formError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="staff-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="staff-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Rajesh Kumar"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="staff-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    id="staff-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="9876543210"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label htmlFor="staff-role" className="block text-xs font-semibold text-slate-700 mb-1">
                    Role *
                  </label>
                  <select
                    id="staff-role"
                    value={form.role}
                    onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as StaffRole }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                  >
                    <option value="chef">Chef (Kitchen KDS)</option>
                    {tableOrderingEnabled && <option value="waiter">Waiter (Auto-Assigned Tables)</option>}
                    {tableOrderingEnabled && <option value="captain">Captain</option>}
                    <option value="cashier">Cashier</option>
                    <option value="manager">Manager</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="staff-email" className="block text-xs font-semibold text-slate-700 mb-1">
                  Email (optional if phone provided)
                </label>
                <input
                  id="staff-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="waiter@yourrestaurant.com"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              {!form.id && form.email.trim().length > 0 && (
                <div>
                  <label htmlFor="staff-password" className="block text-xs font-semibold text-slate-700 mb-1">
                    Waiter Login Password (optional, min 6 chars)
                  </label>
                  <input
                    id="staff-password"
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder="Set password for email login (or leave blank for PIN only)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="staff-pin" className="text-xs font-semibold text-slate-700">
                    Quick Login PIN (4–6 digits) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, pinCode: generateStaffPin() }))}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF6B00] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Generate
                  </button>
                </div>
                <input
                  id="staff-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={form.pinCode}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, pinCode: e.target.value.replace(/\D/g, '').slice(0, 6) }))
                  }
                  placeholder="1234"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-lg font-mono font-bold tracking-[0.25em] text-center focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                  className="w-4 h-4 accent-[#0C831F]"
                />
                Active (can log in immediately)
              </label>

              <div className="pt-3 border-t border-slate-100 flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-5 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Create Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
