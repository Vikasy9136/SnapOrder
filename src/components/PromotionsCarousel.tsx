import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Check,
  Sparkles,
  Tag,
} from 'lucide-react';
import type { Promotion } from '../types';
import { getPromotionBadgeText } from '../utils/promotions';

export interface PromotionsCarouselProps {
  promotions: Promotion[];
  themeColor?: string;
  appliedPromoCode?: string;
  onAction: (promo: Promotion) => void;
}

const SLIDE_PALETTES = [
  'linear-gradient(135deg, #064E3B 0%, #0B6E4F 58%, #0F766E 100%)',
  'linear-gradient(135deg, #7C2D12 0%, #B45309 60%, #D97706 100%)',
  'linear-gradient(135deg, #1E293B 0%, #334155 60%, #0F766E 100%)',
];

export const PromotionsCarousel: React.FC<PromotionsCarouselProps> = ({
  promotions,
  themeColor,
  appliedPromoCode,
  onAction,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (activeIndex >= promotions.length) {
      setActiveIndex(0);
    }
  }, [promotions.length, activeIndex]);

  useEffect(() => {
    if (paused || promotions.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % promotions.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, promotions.length]);

  if (!promotions.length) return null;

  const goPrev = () =>
    setActiveIndex((prev) => (prev - 1 + promotions.length) % promotions.length);
  const goNext = () =>
    setActiveIndex((prev) => (prev + 1) % promotions.length);

  return (
    <section
      className="relative group"
      aria-label="Store offers and promotions"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      <div className="overflow-hidden rounded-2xl shadow-sm border border-stone-200/80">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {promotions.map((promo, idx) => {
            const badge = getPromotionBadgeText(promo);
            const isApplied =
              Boolean(promo.promoCode) &&
              Boolean(appliedPromoCode) &&
              promo.promoCode!.toUpperCase() === appliedPromoCode!.toUpperCase();
            const bgStyle =
              idx === 0 && themeColor
                ? {
                    background: `linear-gradient(135deg, ${themeColor} 0%, #064E3B 100%)`,
                  }
                : { background: SLIDE_PALETTES[idx % SLIDE_PALETTES.length] };
            const hasCta = Boolean(promo.ctaText && promo.ctaText.trim());

            return (
              <div
                key={promo.id}
                className="w-full shrink-0 relative overflow-hidden min-h-[138px] sm:min-h-[156px] flex items-center"
                style={bgStyle}
              >
                {promo.imageUrl && (
                  <img
                    src={promo.imageUrl}
                    alt={promo.title}
                    className="absolute inset-0 w-full h-full object-cover opacity-30"
                    loading="lazy"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/30 to-transparent" />

                <div className="relative z-10 w-full px-4 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="min-w-0 max-w-xl">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      {badge && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-stone-950 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-xs">
                          <Sparkles className="w-2.5 h-2.5" />
                          {badge}
                        </span>
                      )}
                      {promo.promoCode && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 border border-white/25 text-white px-2.5 py-0.5 text-[10px] font-mono font-bold tracking-wider">
                          <Tag className="w-2.5 h-2.5" />
                          {promo.promoCode}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold text-white leading-tight line-clamp-2">
                      {promo.title}
                    </h3>
                    {promo.subtitle && (
                      <p className="text-xs sm:text-sm text-white/85 mt-1 line-clamp-2">
                        {promo.subtitle}
                      </p>
                    )}
                    {promo.promoCode && promo.minOrderAmount > 0 && (
                      <p className="text-[11px] text-amber-200/95 font-semibold mt-1">
                        Min. order ₹{Math.round(promo.minOrderAmount)}
                      </p>
                    )}
                  </div>

                  {hasCta && (
                    <button
                      type="button"
                      onClick={() => onAction(promo)}
                      className={`shrink-0 self-start sm:self-center inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition shadow-md cursor-pointer ${
                        isApplied
                          ? 'bg-emerald-400 text-emerald-950'
                          : 'bg-white text-stone-900 hover:bg-amber-50'
                      }`}
                    >
                      {isApplied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Applied
                        </>
                      ) : (
                        <>
                          {promo.ctaText}
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {promotions.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous offer"
            className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-stone-800 items-center justify-center shadow hover:bg-white transition opacity-0 group-hover:opacity-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next offer"
            className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-stone-800 items-center justify-center shadow hover:bg-white transition opacity-0 group-hover:opacity-100"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="flex items-center justify-center gap-1.5 mt-2">
            {promotions.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Show slide ${idx + 1}`}
                onClick={() => setActiveIndex(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === activeIndex ? 'w-5 bg-emerald-700' : 'w-1.5 bg-stone-300'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};
