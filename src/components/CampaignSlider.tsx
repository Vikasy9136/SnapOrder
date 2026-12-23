import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Store,
} from 'lucide-react';
import type { Campaign, PortalRoute } from '../types';

interface CampaignSliderProps {
  campaigns: Campaign[];
  onNavigate: (route: PortalRoute) => void;
}

export const CampaignSlider: React.FC<CampaignSliderProps> = ({
  campaigns,
  onNavigate,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = campaigns.length > 0 ? activeIndex % campaigns.length : 0;

  useEffect(() => {
    if (campaigns.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % campaigns.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [campaigns.length, paused]);

  // Graceful Empty State when no active spotlight campaigns are running
  if (campaigns.length === 0) {
    return (
      <section
        aria-label="Featured shop spotlight"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6"
      >
        <div className="rounded-2xl border border-dashed border-[#FED7AA] bg-[#FFFBF7] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4 max-w-2xl">
            <div className="w-11 h-11 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] text-[#FF6B00] flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#FF6B00]">
                Featured Placement · Open Slot
              </p>
              <h2 className="mt-1 text-lg sm:text-xl font-bold text-[#111827]">
                Promote your shop on the SnapOrder homepage
              </h2>
              <p className="mt-1.5 text-sm text-[#4B5563] leading-relaxed">
                No active campaign banners are running right now. Merchants on eligible plans can request a featured homepage spotlight to drive direct store orders.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'contact' })}
              className="inline-flex items-center gap-2 rounded-full btn-brand-orange px-5 py-2.5 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              Request Spotlight
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'auth', mode: 'login' })}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-4 py-2.5 text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" aria-hidden="true" />
              Store Owner Sign In
            </button>
          </div>
        </div>
      </section>
    );
  }

  const current = campaigns[safeIndex];
  const goPrev = () =>
    setActiveIndex((prev) => (prev - 1 + campaigns.length) % campaigns.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % campaigns.length);

  return (
    <section
      aria-label="Promoted shop campaigns"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="flex items-center justify-between gap-4 mb-3">
        <div className="text-xs font-semibold text-slate-600">
          Spotlight Campaigns · Direct Store Links
        </div>
        {campaigns.length > 1 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {safeIndex + 1} / {campaigns.length}
            </span>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous campaign slide"
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next campaign slide"
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[220px] sm:min-h-[250px] flex items-end group">
        {current.imageUrl ? (
          <img
            key={current.id}
            src={current.imageUrl}
            alt={current.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        ) : (
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(125deg, ${current.accentColor} 0%, #0f172a 100%)`,
            }}
          />
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/68 to-black/35" />

        <div className="relative z-10 w-full p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="text-xs font-medium text-white/85 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{current.label || 'Sponsored'}</span>
              <span aria-hidden="true">·</span>
              <span>{current.shopName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-white/75">/{current.shopSlug}</span>
            </div>
            <h2 className="mt-2 text-xl sm:text-2xl lg:text-3xl font-bold text-white tracking-tight leading-tight">
              {current.title}
            </h2>
            {current.subtitle && (
              <p className="mt-2 text-xs sm:text-sm text-white/85 leading-relaxed max-w-xl">
                {current.subtitle}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                onNavigate({ view: 'storefront', shopSlug: current.shopSlug })
              }
              className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 whitespace-nowrap cursor-pointer"
              style={{ backgroundColor: current.accentColor || '#FF6B00' }}
            >
              {current.ctaText || `Visit ${current.shopName}`}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            {campaigns.length > 1 && (
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Campaign slides">
                {campaigns.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === safeIndex}
                    aria-label={`Show campaign: ${c.title}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === safeIndex
                        ? 'w-7 bg-white'
                        : 'w-2 bg-white/45 hover:bg-white/70'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
