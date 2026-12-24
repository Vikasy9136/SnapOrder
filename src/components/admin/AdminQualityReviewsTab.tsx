import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronUp,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { NoticePriority, Shop, StoreImprovementNotice, StoreReview } from '../../types';
import {
  filterNeedsAttentionStores,
  IMPROVEMENT_NOTICE_PRESETS,
  NEEDS_ATTENTION_RATING_THRESHOLD,
  sortShopsByLowestRating,
  validateImprovementNotice,
} from '../../utils/governance';

interface AdminQualityReviewsTabProps {
  shops: Shop[];
  reviews: StoreReview[];
  notices: StoreImprovementNotice[];
  adminEmail: string;
  onDeleteReview: (reviewId: string) => Promise<void>;
  onSendNotice: (params: {
    storeId: string;
    title: string;
    message: string;
    priority: NoticePriority;
    createdBy: string;
  }) => Promise<StoreImprovementNotice>;
}

export const AdminQualityReviewsTab: React.FC<AdminQualityReviewsTabProps> = ({
  shops,
  reviews,
  notices,
  adminEmail,
  onDeleteReview,
  onSendNotice,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'attention'>('all');
  const [expandedShopId, setExpandedShopId] = useState<string | null>(null);
  const [noticeTarget, setNoticeTarget] = useState<Shop | null>(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticePriority, setNoticePriority] = useState<NoticePriority>('warning');
  const [noticeError, setNoticeError] = useState('');
  const [sending, setSending] = useState(false);

  const sortedEntries = useMemo(() => sortShopsByLowestRating(shops, reviews), [shops, reviews]);
  const attentionCount = useMemo(
    () => filterNeedsAttentionStores(sortedEntries).length,
    [sortedEntries]
  );

  const visibleEntries = useMemo(
    () =>
      filterMode === 'attention' ? filterNeedsAttentionStores(sortedEntries) : sortedEntries,
    [sortedEntries, filterMode]
  );

  const openNoticeModal = (shop: Shop) => {
    setNoticeTarget(shop);
    const preset = IMPROVEMENT_NOTICE_PRESETS[0];
    setNoticePriority(preset.priority);
    setNoticeTitle(preset.title);
    setNoticeMessage(preset.message);
    setNoticeError('');
  };

  const handleSendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTarget) return;
    const check = validateImprovementNotice({
      title: noticeTitle,
      message: noticeMessage,
      priority: noticePriority,
    });
    if (!check.valid) {
      setNoticeError(check.error || 'Please check notice fields.');
      return;
    }
    setSending(true);
    try {
      await onSendNotice({
        storeId: noticeTarget.id,
        title: noticeTitle.trim(),
        message: noticeMessage.trim(),
        priority: noticePriority,
        createdBy: adminEmail || 'SnapOrder Admin',
      });
      setNoticeTarget(null);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display flex items-center gap-2">
            <Star className="w-6 h-6 text-amber-500 fill-amber-400" aria-hidden="true" />
            Reviews &amp; Quality
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor store ratings, remove spam reviews, and send improvement or upgrade notices.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            All Stores ({sortedEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('attention')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1 ${
              filterMode === 'attention' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Needs Attention ({attentionCount})
          </button>
        </div>
      </div>

      {visibleEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <Star className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            {filterMode === 'attention'
              ? `No stores below ${NEEDS_ATTENTION_RATING_THRESHOLD}★ right now!`
              : 'No stores found.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleEntries.map(({ shop, avgRating, reviewCount }) => {
            const storeReviews = reviews.filter((r) => r.storeId === shop.id);
            const storeNotices = notices.filter((n) => n.storeId === shop.id);
            const openCount = storeNotices.filter((n) => n.status === 'open').length;
            const isLow = reviewCount > 0 && avgRating < NEEDS_ATTENTION_RATING_THRESHOLD;
            const isExpanded = expandedShopId === shop.id;

            return (
              <article
                key={shop.id}
                className={`rounded-2xl border bg-white p-4 sm:p-5 space-y-3 ${
                  isLow ? 'border-amber-300' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#111827] truncate">{shop.name}</h3>
                      {reviewCount > 0 ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                            isLow
                              ? 'bg-red-50 border-red-200 text-red-700'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                          {avgRating.toFixed(1)} ({reviewCount})
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
                          No ratings yet
                        </span>
                      )}
                      {openCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[11px] font-bold text-[#C2410C]">
                          <Bell className="w-3 h-3" />
                          {openCount} open notice{openCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                      /{shop.slug} · {shop.businessType}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openNoticeModal(shop)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send Improvement / Upgrade Notice
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedShopId(isExpanded ? null : shop.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          Hide Reviews <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Reviews ({storeReviews.length}) <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    {storeReviews.length === 0 ? (
                      <p className="text-xs text-slate-500">No individual reviews recorded yet.</p>
                    ) : (
                      storeReviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="rounded-xl bg-slate-50 border border-slate-100 p-3 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-bold text-slate-900">{rev.customerName}</span>
                              <span className="inline-flex items-center gap-0.5 font-bold text-amber-700">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                {rev.rating}.0
                              </span>
                              <span className="text-slate-400">
                                {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                              </span>
                            </div>
                            {rev.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {rev.tags.map((t) => (
                                  <span
                                    key={t}
                                    className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                            )}
                            {rev.comment && (
                              <p className="text-xs text-slate-700">{rev.comment}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void onDeleteReview(rev.id)}
                            title="Delete spam review"
                            aria-label="Delete review"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}

                    {storeNotices.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Sent Notices ({storeNotices.length})
                        </div>
                        {storeNotices.map((ntc) => (
                          <div
                            key={ntc.id}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-slate-900">{ntc.title}</span>{' '}
                              <span className="text-slate-500 capitalize">({ntc.priority})</span>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                ntc.status === 'acknowledged'
                                  ? 'bg-[#ECFDF5] text-[#0C831F]'
                                  : ntc.status === 'resolved'
                                    ? 'bg-slate-100 text-slate-600'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {ntc.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Send Improvement Notice Modal */}
      {noticeTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSendNotice}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#111827]">
                Send Notice — {noticeTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setNoticeTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {IMPROVEMENT_NOTICE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setNoticePriority(preset.priority);
                    setNoticeTitle(preset.title);
                    setNoticeMessage(preset.message);
                  }}
                  className="rounded-full border border-[#FED7AA] bg-[#FFF5EB] px-3 py-1 text-[11px] font-bold text-[#C2410C] hover:bg-orange-100 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Priority</label>
                <select
                  value={noticePriority}
                  onChange={(e) => setNoticePriority(e.target.value as NoticePriority)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                >
                  <option value="info">Info / Upgrade Tip</option>
                  <option value="warning">Warning (Amber Banner)</option>
                  <option value="critical">Critical / Suspension Risk (Red Banner)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Title *</label>
                <input
                  type="text"
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Message *</label>
                <textarea
                  rows={4}
                  value={noticeMessage}
                  onChange={(e) => setNoticeMessage(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              {noticeError && <p className="text-xs font-semibold text-red-600">{noticeError}</p>}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoticeTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-5 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {sending ? 'Sending...' : 'Send Notice to Owner'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
