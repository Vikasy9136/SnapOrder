import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  MessageCircle,
  RefreshCw,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import type { SalesAgent, Shop } from '../../types';
import { buildApprovalWhatsAppUrl } from '../../utils/governance';

interface AdminApprovalsTabProps {
  shops: Shop[];
  agents: SalesAgent[];
  onApproveStore: (shop: Shop) => Promise<{
    ok: boolean;
    tempPassword?: string;
    emailSent?: boolean;
    emailError?: string;
    error?: string;
  }>;
  onRejectStore: (shop: Shop, reason: string) => Promise<void>;
  onResendWelcomeEmail?: (
    shop: Shop,
    options?: { tempPassword?: string }
  ) => Promise<{ emailSent: boolean; note: string; emailError?: string }>;
}

export const AdminApprovalsTab: React.FC<AdminApprovalsTabProps> = ({
  shops,
  agents,
  onApproveStore,
  onRejectStore,
  onResendWelcomeEmail,
}) => {
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [retryingEmailId, setRetryingEmailId] = useState<string | null>(null);
  const [approvedInfo, setApprovedInfo] = useState<
    Record<
      string,
      {
        shop: Shop;
        tempPassword?: string;
        emailSent?: boolean;
        emailError?: string;
      }
    >
  >({});
  const [rejectTarget, setRejectTarget] = useState<Shop | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const pendingShops = useMemo(
    () => shops.filter((s) => s.approvalStatus === 'pending_approval'),
    [shops]
  );
  const rejectedShops = useMemo(
    () => shops.filter((s) => s.approvalStatus === 'rejected'),
    [shops]
  );

  const handleApprove = async (shop: Shop) => {
    setApprovingId(shop.id);
    try {
      const res = await onApproveStore(shop);
      if (res.ok) {
        setApprovedInfo((prev) => ({
          ...prev,
          [shop.id]: {
            shop,
            tempPassword: res.tempPassword,
            emailSent: res.emailSent,
            emailError: res.emailError,
          },
        }));
      }
    } finally {
      setApprovingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 5) {
      setRejectError('Please provide a clear rejection reason (at least 5 characters).');
      return;
    }
    await onRejectStore(rejectTarget, rejectReason.trim());
    setRejectTarget(null);
    setRejectReason('');
    setRejectError('');
  };

  const recentlyApprovedList = Object.values(approvedInfo);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display flex items-center gap-2">
          <ClipboardCheck className="w-6 h-6 text-[#FF6B00]" aria-hidden="true" />
          Pending Store Approvals
        </h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Review stores submitted by Sales Agents. Approved stores immediately go live and send owner credentials.
        </p>
      </div>

      {/* Just-Approved Confirmation Banners */}
      {recentlyApprovedList.length > 0 && (
        <div className="space-y-2.5">
          {recentlyApprovedList.map((entry) => (
            <div
              key={entry.shop.id}
              className="rounded-2xl border border-emerald-200 bg-[#ECFDF5] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 text-xs sm:text-sm text-[#065F46]">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0C831F]" />
                  {entry.shop.name} is now Approved &amp; Live!
                </div>
                {entry.emailSent ? (
                  <p className="text-xs mt-0.5 font-semibold text-[#0C831F]">
                    ✅ Welcome Email Sent to {entry.shop.ownerEmail}
                  </p>
                ) : (
                  <p className="text-xs mt-1 font-mono break-words rounded-lg bg-red-50 border border-red-200 px-2.5 py-1.5 text-red-800">
                    Email Error: {entry.emailError || 'SMTP not configured'}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!entry.emailSent && onResendWelcomeEmail && (
                  <button
                    type="button"
                    disabled={retryingEmailId === entry.shop.id}
                    onClick={async () => {
                      setRetryingEmailId(entry.shop.id);
                      try {
                        const retryRes = await onResendWelcomeEmail(entry.shop, {
                          tempPassword: entry.tempPassword,
                        });
                        setApprovedInfo((prev) => ({
                          ...prev,
                          [entry.shop.id]: {
                            ...entry,
                            emailSent: retryRes.emailSent,
                            emailError: retryRes.emailSent
                              ? undefined
                              : retryRes.emailError || retryRes.note,
                          },
                        }));
                      } finally {
                        setRetryingEmailId(null);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-3.5 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${retryingEmailId === entry.shop.id ? 'animate-spin' : ''}`}
                    />
                    {retryingEmailId === entry.shop.id ? 'Retrying...' : 'Retry Email'}
                  </button>
                )}
                <a
                  href={buildApprovalWhatsAppUrl({
                    phone: entry.shop.phoneWhatsApp || entry.shop.ownerPhone || '',
                    shopName: entry.shop.name,
                    shopSlug: entry.shop.slug,
                    ownerEmail: entry.shop.ownerEmail || '',
                    tempPassword: entry.tempPassword,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-3.5 py-2 text-xs font-bold shrink-0"
                >
                  <MessageCircle className="w-4 h-4" />
                  Send on WhatsApp
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pending Queue */}
      {pendingShops.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <Clock className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">Approval queue is clear!</h3>
          <p className="text-sm text-slate-500">
            Stores submitted by Sales Agents via <span className="font-mono">/sales</span> will appear here for review.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {pendingShops.map((shop) => {
            const agent = shop.onboardedByAgentId
              ? agentById.get(shop.onboardedByAgentId)
              : undefined;
            const busy = approvingId === shop.id;
            return (
              <article
                key={shop.id}
                className="rounded-2xl border-2 border-amber-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-bold mb-1.5">
                      <Clock className="w-3 h-3" />
                      Pending Admin Approval
                    </span>
                    <h3 className="text-base font-extrabold text-[#111827] truncate">
                      {shop.name}
                    </h3>
                    <div className="text-xs font-mono text-slate-500">
                      /{shop.slug} · <span className="capitalize">{shop.businessType}</span> ·{' '}
                      <span className="capitalize">{shop.plan}</span> plan
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#FFF5EB] text-[#FF6B00] flex items-center justify-center shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block">Owner Email</span>
                    <span className="font-mono font-semibold text-slate-900 break-all">
                      {shop.ownerEmail || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Mobile / WhatsApp</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {shop.phoneWhatsApp || shop.ownerPhone || '—'}
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 block">Address</span>
                    <span className="text-slate-800">
                      {[shop.address, shop.area, shop.city, shop.pincode].filter(Boolean).join(', ') || '—'}
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 block">Submitted By Sales Agent</span>
                    <span className="font-bold text-[#FF6B00]">
                      {agent ? `${agent.name} (${agent.referralCode})` : 'Sales Portal Agent'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApprove(shop)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-4 py-2.5 text-xs sm:text-sm font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    {busy ? 'Activating...' : 'Approve & Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRejectTarget(shop);
                      setRejectReason('');
                      setRejectError('');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 px-4 py-2.5 text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    Reject with Reason
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recently Rejected History */}
      {rejectedShops.length > 0 && (
        <div className="space-y-3 pt-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-600">
            Rejected Submissions ({rejectedShops.length})
          </h3>
          <div className="space-y-2.5">
            {rejectedShops.map((shop) => (
              <div
                key={shop.id}
                className="rounded-xl border border-red-200 bg-red-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-slate-900">{shop.name}</span>{' '}
                  <span className="font-mono text-slate-500">/{shop.slug}</span>
                  {shop.rejectionReason && (
                    <div className="text-red-700 mt-0.5">
                      <strong>Reason:</strong> {shop.rejectionReason}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleApprove(shop)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-emerald-200 px-3 py-1.5 font-bold text-[#0C831F] hover:bg-emerald-50 cursor-pointer shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve Now
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-red-700">
                Reject &ldquo;{rejectTarget.name}&rdquo;
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              This reason will be visible to the Sales Agent so they can correct details and resubmit.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Rejection Reason *
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Owner WhatsApp number is unreachable. Please verify and resubmit."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
              {rejectError && <p className="text-xs text-red-600 mt-1">{rejectError}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmReject()}
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
