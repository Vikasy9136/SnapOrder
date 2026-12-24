import React, { useMemo, useState } from 'react';
import { CheckCircle2, Star, X } from 'lucide-react';
import type { Order, StoreReview } from '../types';
import {
  computeStoreRatingSummary,
  REVIEW_NEGATIVE_TAGS,
  REVIEW_POSITIVE_TAGS,
  validateReviewSubmission,
} from '../utils/governance';

interface StoreRatingBadgeProps {
  avgRating: number;
  reviewCount: number;
  onClick?: () => void;
  compact?: boolean;
}

export const StoreRatingBadge: React.FC<StoreRatingBadgeProps> = ({
  avgRating,
  reviewCount,
  onClick,
  compact = false,
}) => {
  const hasReviews = reviewCount > 0 && avgRating > 0;
  const content = (
    <>
      <Star
        className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${
          hasReviews ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
        } shrink-0`}
        aria-hidden="true"
      />
      {hasReviews ? (
        <span className="font-bold text-[#111827] tabular-nums">
          {avgRating.toFixed(1)}
        </span>
      ) : (
        <span className="font-semibold text-slate-500">New</span>
      )}
      {hasReviews && (
        <span className="text-slate-500 font-medium">
          ({reviewCount}{compact ? '' : ` ${reviewCount === 1 ? 'review' : 'reviews'}`})
        </span>
      )}
    </>
  );

  if (!onClick) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-amber-200/80 bg-amber-50/70 ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
      data-testid="store-rating-badge"
    >
      {content}
    </button>
  );
};

interface StoreReviewsDrawerProps {
  open: boolean;
  onClose: () => void;
  shopName: string;
  reviews: StoreReview[];
}

export const StoreReviewsDrawer: React.FC<StoreReviewsDrawerProps> = ({
  open,
  onClose,
  shopName,
  reviews,
}) => {
  const summary = useMemo(() => computeStoreRatingSummary(reviews), [reviews]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label={`Customer reviews for ${shopName}`}
    >
      <div className="flex-1" onClick={onClose} />
      <aside className="w-full max-w-md h-full bg-[#F9FAFB] shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="bg-white border-b border-slate-200 px-4 sm:px-5 h-16 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#111827] truncate">
              Verified Reviews
            </h2>
            <p className="text-xs text-slate-500 truncate">{shopName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reviews"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Summary Card */}
          <div className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center gap-5">
            <div className="text-center shrink-0 pr-4 border-r border-slate-100">
              <div className="text-3xl font-extrabold text-[#111827] tabular-nums">
                {summary.reviewCount > 0 ? summary.avgRating.toFixed(1) : '—'}
              </div>
              <div className="flex items-center justify-center gap-0.5 mt-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-3.5 h-3.5 ${
                      star <= Math.round(summary.avgRating)
                        ? 'fill-amber-400 text-amber-500'
                        : 'text-slate-200'
                    }`}
                  />
                ))}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summary.reviewCount} verified
              </div>
            </div>
            <div className="flex-1 space-y-1.5">
              {([5, 4, 3, 2, 1] as const).map((star) => {
                const count = summary.breakdown[star];
                const pct =
                  summary.reviewCount > 0 ? Math.round((count / summary.reviewCount) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-2 text-xs">
                    <span className="w-6 font-semibold text-slate-700 tabular-nums">{star}★</span>
                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#FF6B00] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-7 text-right text-slate-500 tabular-nums">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Review List */}
          {reviews.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Star className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">No verified reviews yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Customers can rate their order right after delivery or table service.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#111827] truncate">
                        {rev.customerName || 'Verified Customer'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(rev.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-bold text-amber-800 shrink-0">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                      {rev.rating}.0
                    </span>
                  </div>
                  {rev.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {rev.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-2 py-0.5 text-[11px] font-semibold text-[#C2410C]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {rev.comment && (
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {rev.comment}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

interface OrderReviewCardProps {
  order: Order;
  existingReview?: StoreReview;
  onSubmitReview: (payload: {
    storeId: string;
    orderId: string;
    customerName: string;
    customerPhone: string;
    rating: number;
    comment: string;
    tags: string[];
  }) => Promise<{ review?: StoreReview; error?: string }>;
}

export const OrderReviewCard: React.FC<OrderReviewCardProps> = ({
  order,
  existingReview,
  onSubmitReview,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedReview, setSubmittedReview] = useState<StoreReview | undefined>(existingReview);

  const saved = submittedReview || existingReview;
  if (saved) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] p-3.5 flex items-start gap-2.5">
        <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1 text-xs">
          <div className="font-bold text-[#065F46] flex flex-wrap items-center gap-1.5">
            <span>Thanks for rating!</span>
            <span className="inline-flex items-center gap-0.5 bg-white border border-emerald-200 px-1.5 py-0.5 rounded-full text-amber-700">
              <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
              {saved.rating}/5
            </span>
          </div>
          {saved.comment && <p className="text-[#065F46]/90 mt-1">{saved.comment}</p>}
        </div>
      </div>
    );
  }

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 5)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const check = validateReviewSubmission({ orderId: order.id, rating, comment });
    if (!check.valid) {
      setError(check.error || 'Please check your review.');
      return;
    }
    setSubmitting(true);
    const res = await onSubmitReview({
      storeId: order.shopId,
      orderId: order.id,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      rating,
      comment,
      tags: selectedTags,
    });
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.review) setSubmittedReview(res.review);
  };

  const tagOptions = rating >= 4 ? REVIEW_POSITIVE_TAGS : REVIEW_NEGATIVE_TAGS;

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[#FED7AA] bg-[#FFF5EB]/60 p-3.5 sm:p-4 space-y-3"
      data-testid={`order-review-form-${order.id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs sm:text-sm font-bold text-[#111827]">
          Rate Your Experience
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => {
                setRating(star);
                setSelectedTags([]);
              }}
              aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
              className="p-0.5 cursor-pointer"
            >
              <Star
                className={`w-6 h-6 transition-transform hover:scale-110 ${
                  star <= rating
                    ? 'fill-amber-400 text-amber-500'
                    : 'text-slate-300'
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {tagOptions.map((tag) => {
          const active = selectedTags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              onClick={() => toggleTag(tag)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#FF6B00] border-[#FF6B00] text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-[#FF6B00]'
              }`}
            >
              {tag}
            </button>
          );
        })}
      </div>

      <textarea
        rows={2}
        maxLength={600}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Share a quick comment (optional)..."
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-[#FF6B00]"
      />

      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
      >
        {submitting ? 'Submitting...' : 'Submit Verified Review'}
      </button>
    </form>
  );
};
