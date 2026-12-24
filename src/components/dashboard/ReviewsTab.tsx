import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, Star } from 'lucide-react';
import type { StoreImprovementNotice, StoreReview } from '../../types';
import { computeStoreRatingSummary } from '../../utils/governance';

interface ImprovementNoticeBannerProps {
  notices: StoreImprovementNotice[];
  onAcknowledge: (noticeId: string) => void;
}

export const ImprovementNoticeBanner: React.FC<ImprovementNoticeBannerProps> = ({
  notices,
  onAcknowledge,
}) => {
  if (notices.length === 0) return null;

  return (
    <div className="space-y-2.5 mb-5" data-testid="owner-improvement-notices">
      {notices.map((ntc) => {
        const isCritical = ntc.priority === 'critical';
        const isInfo = ntc.priority === 'info';
        return (
          <div
            key={ntc.id}
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
              isCritical
                ? 'bg-red-50 border-red-300 text-red-900'
                : isInfo
                  ? 'bg-blue-50 border-blue-200 text-blue-900'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              {isCritical ? (
                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              ) : isInfo ? (
                <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 text-xs sm:text-sm">
                <div className="font-extrabold flex flex-wrap items-center gap-2">
                  <span>{ntc.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      isCritical
                        ? 'bg-red-200 text-red-900'
                        : isInfo
                          ? 'bg-blue-200 text-blue-900'
                          : 'bg-amber-200 text-amber-900'
                    }`}
                  >
                    {isCritical ? 'Critical' : isInfo ? 'Admin Tip' : 'Warning'}
                  </span>
                </div>
                <p className="mt-1 leading-relaxed opacity-90">{ntc.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onAcknowledge(ntc.id)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-[#111827] px-3.5 py-2 text-xs font-bold shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F]" />
              Mark as Working On It
            </button>
          </div>
        );
      })}
    </div>
  );
};

interface ReviewsTabProps {
  shopName: string;
  reviews: StoreReview[];
  notices: StoreImprovementNotice[];
  onAcknowledgeNotice: (noticeId: string) => void;
}

export const ReviewsTab: React.FC<ReviewsTabProps> = ({
  shopName,
  reviews,
  notices,
  onAcknowledgeNotice,
}) => {
  const summary = useMemo(() => computeStoreRatingSummary(reviews), [reviews]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-[#111827]">Ratings &amp; Reviews</h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Verified customer feedback for {shopName}. Only delivered or served orders can submit a review.
        </p>
      </div>

      {/* Rating Summary Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-5 items-center">
        <div className="text-center md:border-r border-slate-100 md:pr-5">
          <div className="text-4xl font-extrabold text-[#111827] tabular-nums">
            {summary.reviewCount > 0 ? summary.avgRating.toFixed(1) : '—'}
          </div>
          <div className="flex items-center justify-center gap-0.5 mt-1.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`w-4 h-4 ${
                  star <= Math.round(summary.avgRating)
                    ? 'fill-amber-400 text-amber-500'
                    : 'text-slate-200'
                }`}
              />
            ))}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {summary.reviewCount} verified review{summary.reviewCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="space-y-2">
          {([5, 4, 3, 2, 1] as const).map((star) => {
            const count = summary.breakdown[star];
            const pct =
              summary.reviewCount > 0 ? Math.round((count / summary.reviewCount) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-2.5 text-xs">
                <span className="w-7 font-bold text-slate-700 tabular-nums">{star}★</span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#FF6B00] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right text-slate-500 tabular-nums">{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Notices History */}
      {notices.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-slate-800">SnapOrder Quality Notices</h3>
          {notices.map((ntc) => (
            <div
              key={ntc.id}
              className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-900">{ntc.title}</div>
                <p className="text-slate-600 mt-0.5">{ntc.message}</p>
              </div>
              {ntc.status === 'open' ? (
                <button
                  type="button"
                  onClick={() => onAcknowledgeNotice(ntc.id)}
                  className="rounded-lg bg-[#0C831F] text-white px-3 py-1.5 font-bold cursor-pointer shrink-0"
                >
                  Acknowledge
                </button>
              ) : (
                <span className="rounded-full bg-[#ECFDF5] text-[#0C831F] px-2.5 py-0.5 font-bold uppercase text-[10px] shrink-0">
                  {ntc.status}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Customer Feedback Cards */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-800">Customer Feedback</h3>
        {reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Star className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">No reviews yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Deliver great orders and your verified ratings will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reviews.map((rev) => (
              <article
                key={rev.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#111827]">{rev.customerName}</div>
                    <div className="text-[11px] text-slate-400">
                      {new Date(rev.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                    {rev.rating}.0
                  </span>
                </div>
                {rev.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {rev.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {rev.comment && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{rev.comment}</p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
