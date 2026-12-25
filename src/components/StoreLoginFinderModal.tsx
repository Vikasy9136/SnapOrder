import React, { useState } from 'react';
import { ArrowRight, Sparkles, X } from 'lucide-react';
import type { PortalRoute, Shop } from '../types';
import { normalizeSlug } from '../utils/commerce';
import type { PricingBillingCycle } from '../utils/subscriptions';

interface StoreLoginFinderModalProps {
  shops: Shop[];
  selectedPlan?: { id: string; name: string; billing: PricingBillingCycle };
  onStartFreeTrial?: () => void;
  onClose: () => void;
  onNavigate: (route: PortalRoute) => void;
}

/**
 * Neutral plan upgrade login prompt — intentionally never lists other
 * merchants' individual store/restaurant names in the Choose Plan flow.
 */
export const StoreLoginFinderModal: React.FC<StoreLoginFinderModalProps> = ({
  selectedPlan,
  onStartFreeTrial,
  onClose,
  onNavigate,
}) => {
  const [slugInput, setSlugInput] = useState('');

  const handleGoToSlug = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeSlug(slugInput);
    if (!cleaned) return;
    onClose();
    onNavigate({
      view: 'owner_login',
      shopSlug: cleaned,
      upgradePlanId: selectedPlan?.id,
      billing: selectedPlan?.billing,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Log in to upgrade your store"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#E5E7EB] shadow-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B00]">
              {selectedPlan ? 'Choose Plan' : 'Existing Store Owner'}
            </p>
            <h2 className="text-lg font-bold text-[#111827] mt-0.5">
              {selectedPlan
                ? `Log in to activate ${selectedPlan.name}`
                : 'Log in to manage your plan'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plan login dialog"
            className="p-1.5 rounded-lg text-[#6B7280] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {selectedPlan && (
          <div className="rounded-xl bg-[#FFF5EB] border border-[#FED7AA] px-3.5 py-2.5 text-xs text-[#9A3412] leading-relaxed">
            Plans are activated inside your Owner Dashboard (<strong>Subscription</strong> tab).
            Enter your store URL slug below or sign in through the Owner Portal to continue with{' '}
            <strong>{selectedPlan.name}</strong> ({selectedPlan.billing}).
          </div>
        )}

        <form onSubmit={handleGoToSlug} className="space-y-3">
          <div>
            <label htmlFor="plan-store-slug" className="block text-xs font-semibold text-[#374151] mb-1">
              Your Store URL Slug
            </label>
            <div className="flex gap-2">
              <input
                id="plan-store-slug"
                type="text"
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value)}
                placeholder="e.g. your-store-slug"
                className="flex-1 rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
              />
              <button
                type="submit"
                disabled={!normalizeSlug(slugInput)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#111827] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                Continue
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>

        <div className="pt-3 border-t border-[#F3F4F6] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
          {onStartFreeTrial ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartFreeTrial();
              }}
              className="inline-flex items-center gap-1.5 font-bold text-[#0C831F] hover:underline cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              New merchant? Get Started Free
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate({ view: 'auth', mode: 'login', redirectTo: 'dashboard' });
            }}
            className="font-semibold text-[#FF6B00] hover:underline cursor-pointer"
          >
            Main Owner Portal →
          </button>
        </div>
      </div>
    </div>
  );
};
