import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Gift,
  Loader2,
  Save,
  Settings2,
  Tag,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ReferralMode,
  ReferralRecord,
  ReferralRewardType,
  ReferralRewardUnit,
  ReferralSettings,
  ReferralStatus,
  ReferralTrigger,
  Shop,
} from '../../types';
import { SearchableSelect } from '../SearchableSelect';
import {
  formatReferralRewardValue,
  getReferralStatusMeta,
} from '../../utils/referrals';

interface AdminReferralsTabProps {
  shops: Shop[];
  settings: ReferralSettings;
  referrals: ReferralRecord[];
  onSaveSettings: (next: ReferralSettings) => Promise<{ ok: boolean; error?: string }>;
  onUpdateReferral: (params: {
    referralId: string;
    status: ReferralStatus;
    rewardType?: ReferralRewardType;
    adminNote?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const AdminReferralsTab: React.FC<AdminReferralsTabProps> = ({
  shops,
  settings,
  referrals,
  onSaveSettings,
  onUpdateReferral,
}) => {
  const [subTab, setSubTab] = useState<'tracking' | 'settings'>('tracking');
  const [draft, setDraft] = useState<ReferralSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  const [storeFilter, setStoreFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [actionTarget, setActionTarget] = useState<{
    row: ReferralRecord;
    status: ReferralStatus;
    rewardType: ReferralRewardType;
    label: string;
  } | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const shopById = useMemo(() => {
    const map = new Map<string, Shop>();
    for (const s of shops) map.set(s.id, s);
    return map;
  }, [shops]);

  const filteredReferrals = useMemo(() => {
    return referrals.filter((row) => {
      if (storeFilter && row.referrerStoreId !== storeFilter && row.refereeStoreId !== storeFilter) {
        return false;
      }
      if (statusFilter && row.status !== statusFilter) return false;
      return true;
    });
  }, [referrals, statusFilter, storeFilter]);

  const storeFilterOptions = useMemo(
    () => [
      { value: '', label: 'All Stores', subtitle: `${shops.length} stores` },
      ...shops.map((s) => ({
        value: s.id,
        label: s.name,
        subtitle: `/${s.slug}${s.referralCode ? ` · ${s.referralCode}` : ''}`,
        keywords: [s.slug, s.referralCode || '', s.ownerPhone || '', s.phoneWhatsApp || '', s.id],
      })),
    ],
    [shops]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onSaveSettings(draft);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!actionTarget) return;
    setActionBusy(true);
    try {
      const res = await onUpdateReferral({
        referralId: actionTarget.row.id,
        status: actionTarget.status,
        rewardType: actionTarget.rewardType,
        adminNote,
      });
      if (res.ok) {
        setActionTarget(null);
        setAdminNote('');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const totals = useMemo(() => {
    let pending = 0;
    let eligible = 0;
    let rewarded = 0;
    for (const r of referrals) {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'eligible') eligible += 1;
      else if (r.status === 'paid' || r.status === 'applied_discount') rewarded += 1;
    }
    return { total: referrals.length, pending, eligible, rewarded };
  }, [referrals]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display flex items-center gap-2">
            <Gift className="w-6 h-6 text-[#FF6B00]" aria-hidden="true" />
            Referrals &amp; Rewards
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure store-to-store referral rewards and approve cashback or subscription discounts.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('tracking')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer ${
              subTab === 'tracking'
                ? 'bg-[#FF6B00] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            Tracking Table
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer ${
              subTab === 'settings'
                ? 'bg-[#FF6B00] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Settings
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Total Referrals</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{totals.total}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs font-semibold text-amber-700">Pending</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{totals.pending}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs font-semibold text-sky-700">Eligible</div>
          <div className="text-2xl font-extrabold text-sky-700 mt-1 tabular-nums">{totals.eligible}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs font-semibold text-[#0C831F]">Rewarded</div>
          <div className="text-2xl font-extrabold text-[#0C831F] mt-1 tabular-nums">{totals.rewarded}</div>
        </div>
      </div>

      {subTab === 'settings' ? (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5 max-w-2xl"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Enable Referral Program</h3>
              <p className="text-xs text-slate-500">
                When turned off, new referral codes will pause gracefully across onboarding and dashboards.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={draft.isEnabled}
                onChange={(e) => setDraft((p) => ({ ...p, isEnabled: e.target.checked }))}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:bg-[#0C831F] transition-colors after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ref-reward-type" className="block text-xs font-bold text-slate-700 mb-1.5">
                Reward Type
              </label>
              <select
                id="ref-reward-type"
                value={draft.rewardType}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, rewardType: e.target.value as ReferralMode }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium focus:outline-none focus:border-[#FF6B00]"
              >
                <option value="both">Both (Cashback or Discount)</option>
                <option value="cashback">Cashback Only</option>
                <option value="discount">Subscription Discount Only</option>
              </select>
            </div>

            <div>
              <label htmlFor="ref-reward-unit" className="block text-xs font-bold text-slate-700 mb-1.5">
                Reward Unit
              </label>
              <select
                id="ref-reward-unit"
                value={draft.rewardUnit}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, rewardUnit: e.target.value as ReferralRewardUnit }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium focus:outline-none focus:border-[#FF6B00]"
              >
                <option value="flat">Flat Amount (₹)</option>
                <option value="percent">Percentage (%)</option>
              </select>
            </div>

            <div>
              <label htmlFor="ref-referrer-amt" className="block text-xs font-bold text-slate-700 mb-1.5">
                Referrer Reward ({draft.rewardUnit === 'percent' ? '%' : '₹'})
              </label>
              <input
                id="ref-referrer-amt"
                type="number"
                min={0}
                step="0.01"
                value={draft.referrerRewardAmount}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    referrerRewardAmount: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>

            <div>
              <label htmlFor="ref-referee-amt" className="block text-xs font-bold text-slate-700 mb-1.5">
                Referee (New Store) Reward ({draft.rewardUnit === 'percent' ? '%' : '₹'})
              </label>
              <input
                id="ref-referee-amt"
                type="number"
                min={0}
                step="0.01"
                value={draft.refereeRewardAmount}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    refereeRewardAmount: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ref-trigger" className="block text-xs font-bold text-slate-700 mb-1.5">
              Minimum Trigger Rule
            </label>
            <select
              id="ref-trigger"
              value={draft.minTrigger}
              onChange={(e) =>
                setDraft((p) => ({ ...p, minTrigger: e.target.value as ReferralTrigger }))
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium focus:outline-none focus:border-[#FF6B00]"
            >
              <option value="first_paid_subscription">First Paid Subscription (Recommended)</option>
              <option value="signup">Store Signup Immediately</option>
            </select>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-5 py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              {savingSettings ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {savingSettings ? 'Saving...' : 'Save Referral Settings'}
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
          {/* Filters */}
          <div className="p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label htmlFor="admin-ref-store-filter" className="block text-[11px] font-bold text-slate-500 mb-1">
                Filter by Store
              </label>
              <SearchableSelect
                id="admin-ref-store-filter"
                value={storeFilter}
                onChange={setStoreFilter}
                options={storeFilterOptions}
                placeholder="All Stores"
                searchPlaceholder="Search store name, code, or phone..."
                clearable
                triggerClassName="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#FF6B00]"
              />
            </div>

            <div>
              <label htmlFor="admin-ref-status-filter" className="block text-[11px] font-bold text-slate-500 mb-1">
                Status
              </label>
              <select
                id="admin-ref-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#FF6B00]"
              >
                <option value="">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="eligible">Eligible</option>
                <option value="paid">Cashback Paid</option>
                <option value="applied_discount">Discount Applied</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>

          {filteredReferrals.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Gift className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-800">No referral records match</div>
              <p className="text-xs text-slate-500">
                When stores sign up using a referral link (?ref=CODE), they will appear here for reward approval.
              </p>
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredReferrals.map((row) => {
                  const referrer = shopById.get(row.referrerStoreId);
                  const referee = shopById.get(row.refereeStoreId);
                  const badge = getReferralStatusMeta(row.status);
                  return (
                    <div key={row.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900">
                            {referrer?.name || 'Unknown Store'}{' '}
                            <span className="text-slate-400 font-normal">→</span>{' '}
                            {referee?.name || 'New Store'}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {new Date(row.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                            {row.adminNote ? ` · Note: ${row.adminNote}` : ''}
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-2">
                        <div>
                          <div className="text-[10px] font-semibold text-slate-400 uppercase">Code</div>
                          <div className="font-mono font-bold text-slate-800">{row.referralCodeUsed}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] font-semibold text-slate-400 uppercase capitalize">
                            {row.rewardType} Reward
                          </div>
                          <div className="font-mono font-bold text-slate-900">
                            {formatReferralRewardValue(row.referrerRewardAmount, settings.rewardUnit)}
                            <span className="text-[10px] font-normal text-slate-500">
                              {' '}
                              (referee {formatReferralRewardValue(row.refereeRewardAmount, settings.rewardUnit)})
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {row.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget({
                                row,
                                status: 'eligible',
                                rewardType: row.rewardType,
                                label: 'Approve as Eligible',
                              });
                              setAdminNote(row.adminNote || '');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Approve
                          </button>
                        )}
                        {row.status !== 'paid' && row.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget({
                                row,
                                status: 'paid',
                                rewardType: 'cashback',
                                label: 'Mark Cashback Paid',
                              });
                              setAdminNote(row.adminNote || '');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            <Wallet className="w-3 h-3" />
                            Cashback Paid
                          </button>
                        )}
                        {row.status !== 'applied_discount' && row.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget({
                                row,
                                status: 'applied_discount',
                                rewardType: 'discount',
                                label: 'Apply Subscription Discount',
                              });
                              setAdminNote(row.adminNote || '');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 text-violet-800 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            <Tag className="w-3 h-3" />
                            Discount
                          </button>
                        )}
                        {row.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget({
                                row,
                                status: 'rejected',
                                rewardType: row.rewardType,
                                label: 'Reject Referral',
                              });
                              setAdminNote(row.adminNote || '');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 text-red-700 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Referrer → Joined</th>
                    <th className="px-3 py-3 font-bold">Code</th>
                    <th className="px-3 py-3 font-bold">Reward</th>
                    <th className="px-3 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReferrals.map((row) => {
                    const referrer = shopById.get(row.referrerStoreId);
                    const referee = shopById.get(row.refereeStoreId);
                    const badge = getReferralStatusMeta(row.status);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-slate-900">
                            {referrer?.name || 'Unknown Store'}{' '}
                            <span className="text-slate-400 font-normal">→</span>{' '}
                            {referee?.name || 'New Store'}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {new Date(row.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                            {row.adminNote ? ` · Note: ${row.adminNote}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 font-mono font-bold text-slate-700">
                          {row.referralCodeUsed}
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="font-mono font-bold text-slate-900">
                            {formatReferralRewardValue(row.referrerRewardAmount, settings.rewardUnit)}
                          </div>
                          <div className="text-[10px] text-slate-500 capitalize">
                            {row.rewardType} · Referee: {formatReferralRewardValue(row.refereeRewardAmount, settings.rewardUnit)}
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {row.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionTarget({
                                    row,
                                    status: 'eligible',
                                    rewardType: row.rewardType,
                                    label: 'Approve as Eligible',
                                  });
                                  setAdminNote(row.adminNote || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Approve
                              </button>
                            )}
                            {row.status !== 'paid' && row.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionTarget({
                                    row,
                                    status: 'paid',
                                    rewardType: 'cashback',
                                    label: 'Mark Cashback Paid',
                                  });
                                  setAdminNote(row.adminNote || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                              >
                                <Wallet className="w-3 h-3" />
                                Cashback Paid
                              </button>
                            )}
                            {row.status !== 'applied_discount' && row.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionTarget({
                                    row,
                                    status: 'applied_discount',
                                    rewardType: 'discount',
                                    label: 'Apply Subscription Discount',
                                  });
                                  setAdminNote(row.adminNote || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                              >
                                <Tag className="w-3 h-3" />
                                Apply Discount
                              </button>
                            )}
                            {row.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionTarget({
                                    row,
                                    status: 'rejected',
                                    rewardType: row.rewardType,
                                    label: 'Reject Referral',
                                  });
                                  setAdminNote(row.adminNote || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                              >
                                <XCircle className="w-3 h-3" />
                                Reject
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Action Confirmation Modal */}
      {actionTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{actionTarget.label}</h3>
              <button
                type="button"
                onClick={() => setActionTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Code <span className="font-mono font-bold text-slate-900">{actionTarget.row.referralCodeUsed}</span> · Referrer reward{' '}
              <strong>
                {formatReferralRewardValue(actionTarget.row.referrerRewardAmount, settings.rewardUnit)}
              </strong>
              .
            </p>
            <div>
              <label htmlFor="admin-ref-note" className="block text-xs font-bold text-slate-700 mb-1">
                Admin Note (optional)
              </label>
              <textarea
                id="admin-ref-note"
                rows={3}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="e.g. UPI Ref #123456 paid or applied to Monthly plan invoice"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleConfirmAction()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {actionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
