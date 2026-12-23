import React, { useMemo, useState } from 'react';
import { ArrowRight, Search, Sparkles, Store, UtensilsCrossed, X } from 'lucide-react';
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

export const StoreLoginFinderModal: React.FC<StoreLoginFinderModalProps> = ({
  shops,
  selectedPlan,
  onStartFreeTrial,
  onClose,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return shops.slice(0, 6);
    return shops.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q)
    );
  }, [shops, query]);

  const goOwnerLogin = (shopSlug: string) => {
    onClose();
    onNavigate({
      view: 'owner_login',
      shopSlug,
      upgradePlanId: selectedPlan?.id,
      billing: selectedPlan?.billing,
    });
  };

  const handleGoToSlug = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeSlug(query);
    if (!cleaned) return;
    goOwnerLogin(cleaned);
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
              {selectedPlan ? 'Upgrade From Dashboard' : 'Existing Store Owner'}
            </p>
            <h2 className="text-lg font-bold text-[#111827] mt-0.5">
              {selectedPlan
                ? `Log in to activate ${selectedPlan.name}`
                : 'Log in to upgrade your plan'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close store login finder"
            className="p-1.5 rounded-lg text-[#6B7280] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {selectedPlan && (
          <div className="rounded-xl bg-[#FFF5EB] border border-[#FED7AA] px-3.5 py-2.5 text-xs text-[#9A3412] leading-relaxed">
            Paid plans are activated right after payment is verified inside your Owner Dashboard
            (<strong>Subscription</strong> tab). Choose your store below to sign in and upgrade to{' '}
            <strong>{selectedPlan.name}</strong> ({selectedPlan.billing}).
          </div>
        )}

        <form onSubmit={handleGoToSlug} className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search store name or slug..."
              className="w-full rounded-xl border border-[#E5E7EB] pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <button
            type="submit"
            disabled={!normalizeSlug(query)}
            className="rounded-xl bg-[#111827] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            Open Login
          </button>
        </form>

        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-[#6B7280] text-center py-5">
              No matching store found. Enter your exact store slug above to continue.
            </p>
          ) : (
            filtered.map((shop) => (
              <button
                key={shop.id}
                type="button"
                onClick={() => goOwnerLogin(shop.slug)}
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 flex items-center justify-between gap-3 hover:border-[#FED7AA] hover:bg-[#FFF5EB]/60 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `${shop.themeColor}18`,
                      color: shop.themeColor,
                    }}
                  >
                    {shop.businessType === 'restaurant' ? (
                      <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Store className="w-4 h-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#111827] truncate">{shop.name}</div>
                    <div className="text-[11px] font-mono text-[#6B7280] truncate">
                      /{shop.slug}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#FF6B00] shrink-0" aria-hidden="true" />
              </button>
            ))
          )}
        </div>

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
              New store? Start Free Trial first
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
