import React, { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Mail,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { SalesAgent, Shop } from '../../types';
import {
  computeAgentPerformance,
  generateReferralCode,
  validateAgentForm,
  validateBanReason,
} from '../../utils/governance';

interface AdminSalesAgentsTabProps {
  agents: SalesAgent[];
  shops: Shop[];
  onCreateAgent: (params: {
    name: string;
    email: string;
    phone: string;
    referralCode: string;
    password: string;
  }) => Promise<SalesAgent>;
  onUpdateAgent: (agent: SalesAgent, newPassword?: string) => Promise<SalesAgent>;
  onDeleteAgent?: (agent: SalesAgent) => Promise<void>;
  onResendInviteEmail?: (agent: SalesAgent) => Promise<void>;
}

export const AdminSalesAgentsTab: React.FC<AdminSalesAgentsTabProps> = ({
  agents,
  shops,
  onCreateAgent,
  onUpdateAgent,
  onDeleteAgent,
  onResendInviteEmail,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SalesAgent | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [banTarget, setBanTarget] = useState<SalesAgent | null>(null);
  const [banReason, setBanReason] = useState('');
  const [banError, setBanError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SalesAgent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const portalUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.ai.studio';
    return `${origin}/sales`;
  }, []);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setEmail('');
    setPhone('');
    setReferralCode(generateReferralCode(agents.map((a) => a.referralCode)));
    setPassword('');
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (agent: SalesAgent) => {
    setEditing(agent);
    setName(agent.name);
    setEmail(agent.email);
    setPhone(agent.phone);
    setReferralCode(agent.referralCode);
    setPassword('');
    setErrors({});
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateAgentForm({
      name,
      email,
      phone,
      password,
      isEditing: Boolean(editing),
      existingAgents: agents,
      editingAgentId: editing?.id,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await onUpdateAgent(
          {
            ...editing,
            name: name.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            referralCode: referralCode.trim().toUpperCase(),
          },
          password.trim() || undefined
        );
      } else {
        await onCreateAgent({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          referralCode:
            referralCode.trim().toUpperCase() ||
            generateReferralCode(agents.map((a) => a.referralCode)),
          password: password.trim(),
        });
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPortalUrl = async () => {
    try {
      await navigator.clipboard.writeText(portalUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleConfirmBan = async () => {
    if (!banTarget) return;
    const check = validateBanReason(banReason);
    if (!check.valid) {
      setBanError(check.error || 'Enter a reason.');
      return;
    }
    await onUpdateAgent({
      ...banTarget,
      isBanned: true,
      isActive: false,
      banReason: banReason.trim(),
    });
    setBanTarget(null);
    setBanReason('');
    setBanError('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display flex items-center gap-2">
            <Users className="w-6 h-6 text-[#FF6B00]" aria-hidden="true" />
            Sales Team &amp; Agents
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Create reseller accounts, track onboarding leads, and manage portal access.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2.5 text-sm font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Sales Agent
        </button>
      </div>

      {/* Shareable Portal URL Banner */}
      <div className="rounded-2xl border border-[#FED7AA] bg-[#FFF5EB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-[#C2410C]">
            Sales Agent Portal Login URL
          </div>
          <div className="text-sm font-mono font-bold text-[#111827] truncate mt-0.5">
            {portalUrl}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyPortalUrl()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-[#FED7AA] px-3.5 py-2 text-xs font-bold text-[#111827] hover:bg-orange-50 cursor-pointer shrink-0"
        >
          {copiedUrl ? (
            <Check className="w-3.5 h-3.5 text-[#0C831F]" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          {copiedUrl ? 'Copied URL!' : 'Copy Login URL'}
        </button>
      </div>

      {/* Agent Cards */}
      {agents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No sales agents yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Add your first sales agent or reseller to let them pitch Duklo, demo stores, and submit shops for your approval.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {agents.map((agent) => {
            const perf = computeAgentPerformance(agent.id, shops);
            return (
              <article
                key={agent.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#111827] truncate">
                        {agent.name}
                      </h3>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                        {agent.referralCode}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 break-all">
                      {agent.email} · {agent.phone}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 border ${
                      agent.isBanned
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : agent.isActive
                          ? 'bg-[#ECFDF5] text-[#065F46] border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {agent.isBanned ? 'Banned' : agent.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {agent.isBanned && agent.banReason && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
                    <strong>Ban Reason:</strong> {agent.banReason}
                  </div>
                )}

                {/* Performance Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-2">
                    <div className="text-base font-extrabold text-[#111827] tabular-nums">
                      {perf.total}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500">Submitted</div>
                  </div>
                  <div className="rounded-xl bg-amber-50 border border-amber-100 p-2">
                    <div className="text-base font-extrabold text-amber-700 tabular-nums">
                      {perf.pending}
                    </div>
                    <div className="text-[10px] font-semibold text-amber-700">Pending</div>
                  </div>
                  <div className="rounded-xl bg-[#ECFDF5] border border-emerald-100 p-2">
                    <div className="text-base font-extrabold text-[#0C831F] tabular-nums">
                      {perf.approved}
                    </div>
                    <div className="text-[10px] font-semibold text-[#065F46]">Live</div>
                  </div>
                  <div className="rounded-xl bg-red-50 border border-red-100 p-2">
                    <div className="text-base font-extrabold text-red-600 tabular-nums">
                      {perf.rejected}
                    </div>
                    <div className="text-[10px] font-semibold text-red-700">Rejected</div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEdit(agent)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {!agent.isBanned && (
                    <button
                      type="button"
                      onClick={() => void onUpdateAgent({ ...agent, isActive: !agent.isActive })}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {agent.isActive ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5 text-amber-600" />
                          Deactivate
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F]" />
                          Activate
                        </>
                      )}
                    </button>
                  )}
                  {agent.isBanned ? (
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateAgent({
                          ...agent,
                          isBanned: false,
                          isActive: true,
                          banReason: '',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0C831F] hover:bg-[#096c19] text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Unban Agent
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setBanTarget(agent);
                        setBanReason('');
                        setBanError('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Ban Agent
                    </button>
                  )}
                  {onResendInviteEmail && (
                    <button
                      type="button"
                      disabled={resendingId === agent.id}
                      onClick={() => {
                        setResendingId(agent.id);
                        void onResendInviteEmail(agent).finally(() => setResendingId(null));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-[#FFF5EB] hover:bg-orange-100 text-[#C2410C] px-3 py-1.5 text-xs font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {resendingId === agent.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Mail className="w-3.5 h-3.5" />
                      )}
                      {resendingId === agent.id ? 'Sending...' : 'Resend Welcome Email'}
                    </button>
                  )}
                  {onDeleteAgent && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(agent)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:border-red-300 hover:bg-red-50 hover:text-red-700 text-slate-600 px-3 py-1.5 text-xs font-bold cursor-pointer ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Reseller
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Agent Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#111827]">
                {editing ? 'Edit Sales Agent' : 'Add Sales Agent / Reseller'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  placeholder="e.g. Rahul Verma"
                />
                {errors.name && <p className="text-xs text-red-600 mt-1">{errors.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  placeholder="agent@snaporder.in"
                />
                {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email}</p>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mobile *</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    placeholder="9876543210"
                  />
                  {errors.phone && <p className="text-xs text-red-600 mt-1">{errors.phone}</p>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Referral Code</label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-[#FF6B00]"
                    placeholder="SO-AGT-01"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {editing ? 'Reset Password (optional)' : 'Portal Login Password *'}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  placeholder={editing ? 'Leave blank to keep current' : 'Minimum 6 characters'}
                />
                {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password}</p>}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-5 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : editing ? 'Save Agent' : 'Create Agent'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ban Agent Modal */}
      {banTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-base font-bold text-red-700 flex items-center gap-2">
              <Ban className="w-5 h-5" />
              Ban Sales Agent — {banTarget.name}
            </h3>
            <p className="text-xs text-slate-600">
              Banned agents cannot log in to <span className="font-mono">/sales</span> or submit new stores.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ban Reason (Mandatory) *
              </label>
              <textarea
                rows={3}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="e.g. Submitting duplicate or unverified leads."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
              {banError && <p className="text-xs text-red-600 mt-1">{banError}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBan()}
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Confirm Ban
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Reseller Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-base font-bold text-red-700 flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              Delete Reseller — {deleteTarget.name}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove <strong>{deleteTarget.name}</strong> ({deleteTarget.email}) from your database, unlink any QR assignment references, and delete their Supabase Auth login account so their email can be reused. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  if (!onDeleteAgent) return;
                  setDeleting(true);
                  void onDeleteAgent(deleteTarget)
                    .then(() => setDeleteTarget(null))
                    .finally(() => setDeleting(false));
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deleting ? 'Deleting...' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
