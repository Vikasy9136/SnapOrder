import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { useRealtimeTable } from '../hooks/useRealtimeTable';
import {
  deletePromotion,
  fetchPromotions,
  mapPromotionRow,
  togglePromotionActive,
} from '../services/promotionsService';
import type { Product, Promotion, PromotionScope, Shop } from '../types';
import { getPromotionBadgeText, isPromotionCurrentlyActive } from '../utils/promotions';
import { PromotionFormModal } from './PromotionFormModal';
import { useToast } from './Toast';

export interface PromotionsManagerSectionProps {
  scope: PromotionScope;
  fixedShop?: Shop;
  shops?: Shop[];
  products?: Product[];
  heading?: string;
  subheading?: string;
}

export const PromotionsManagerSection: React.FC<PromotionsManagerSectionProps> = ({
  scope,
  fixedShop,
  shops = [],
  products = [],
  heading,
  subheading,
}) => {
  const { showToast } = useToast();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [usingFallback, setUsingFallback] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);

  const loadPromotions = useCallback(async () => {
    const res = await fetchPromotions({
      scope,
      storeId: scope === 'store' ? fixedShop?.id : undefined,
    });
    setPromotions(res.promotions);
    setUsingFallback(res.usingFallback);
    setLoading(false);
  }, [scope, fixedShop?.id]);

  useEffect(() => {
    loadPromotions();
  }, [loadPromotions]);

  // Live Supabase Realtime sync on public.promotions
  useRealtimeTable<Record<string, unknown>>({
    table: 'promotions',
    channelKey: `mgr-promotions-${scope}-${fixedShop?.id || 'global'}`,
    filter: scope === 'store' && fixedShop?.id ? `store_id=eq.${fixedShop.id}` : undefined,
    enabled: true,
    onInsert: (row) => {
      const mapped = mapPromotionRow(row);
      if (scope === 'platform' && mapped.scope !== 'platform') return;
      if (scope === 'store' && mapped.storeId !== fixedShop?.id) return;
      setPromotions((prev) => [mapped, ...prev.filter((p) => p.id !== mapped.id)]);
    },
    onUpdate: (row) => {
      const mapped = mapPromotionRow(row);
      if (scope === 'platform' && mapped.scope !== 'platform') return;
      if (scope === 'store' && mapped.storeId !== fixedShop?.id) return;
      setPromotions((prev) => {
        const exists = prev.some((p) => p.id === mapped.id);
        return exists ? prev.map((p) => (p.id === mapped.id ? mapped : p)) : [mapped, ...prev];
      });
    },
    onDelete: (oldRow) => {
      const deletedId = String(oldRow?.id || '');
      if (!deletedId) return;
      setPromotions((prev) => prev.filter((p) => p.id !== deletedId));
    },
    onReconnect: loadPromotions,
  });

  const sortedPromotions = useMemo(() => {
    return [...promotions].sort((a, b) => {
      const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      if (orderDiff !== 0) return orderDiff;
      return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
    });
  }, [promotions]);

  const handleToggle = async (promo: Promotion) => {
    const nextActive = !promo.isActive;
    setPromotions((prev) =>
      prev.map((p) => (p.id === promo.id ? { ...p, isActive: nextActive } : p))
    );
    const res = await togglePromotionActive(promo.id, nextActive);
    if (res.error) {
      showToast({ title: 'Could not update status', description: res.error, variant: 'error' });
      loadPromotions();
    } else {
      showToast({
        title: nextActive ? 'Promotion activated live' : 'Promotion paused',
        variant: 'success',
      });
    }
  };

  const handleDelete = async (promo: Promotion) => {
    setPromotions((prev) => prev.filter((p) => p.id !== promo.id));
    const res = await deletePromotion(promo.id);
    if (res.error) {
      showToast({ title: 'Could not delete promotion', description: res.error, variant: 'error' });
      loadPromotions();
    } else {
      showToast({ title: 'Promotion removed', variant: 'info' });
    }
  };

  const handleSaved = (saved: Promotion, message?: string) => {
    setPromotions((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
    });
    if (message) {
      showToast({
        title: message.includes('SQL migration') ? 'Saved locally' : message,
        description: message.includes('SQL migration') ? message : undefined,
        variant: message.includes('SQL migration') ? 'info' : 'success',
      });
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-slate-900">
              {heading ||
                (scope === 'platform'
                  ? 'Dynamic Platform Banners, Ads & Offers'
                  : 'Store Banners, Ads & Promo Codes')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {subheading ||
                'CTA buttons and deep links generate automatically when you pick a product, category, store, or promo code.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-bold shadow-xs cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Banner / Offer
        </button>
      </div>

      {usingFallback && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
          Local preview mode active until{' '}
          <code className="font-mono font-semibold">
            20261228_promotions_and_order_promo.sql
          </code>{' '}
          is run in Supabase SQL Editor.
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-slate-400">Loading promotions...</div>
      ) : sortedPromotions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
          <Sparkles className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
          <p className="text-sm font-bold text-slate-700">No dynamic banners or offers yet</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Create one to appear live in the storefront carousel with auto-generated action buttons.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {sortedPromotions.map((promo) => {
            const liveNow = isPromotionCurrentlyActive(promo);
            const badge = getPromotionBadgeText(promo);
            return (
              <div
                key={promo.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  {promo.imageUrl && (
                    <img
                      src={promo.imageUrl}
                      alt={promo.title}
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          liveNow
                            ? 'bg-emerald-100 text-emerald-800'
                            : promo.isActive
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {liveNow ? 'Live' : promo.isActive ? 'Scheduled / Expired' : 'Paused'}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                        {promo.type.replace('_', ' ')}
                      </span>
                      {badge && (
                        <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-extrabold">
                          {badge}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-extrabold text-slate-900 truncate">
                      {promo.title}
                    </h4>
                    {promo.subtitle && (
                      <p className="text-xs text-slate-600 line-clamp-1">{promo.subtitle}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {promo.promoCode && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-mono font-bold text-emerald-800">
                          <Tag className="w-2.5 h-2.5" />
                          {promo.promoCode}
                          {promo.minOrderAmount > 0 ? ` • Min ₹${Math.round(promo.minOrderAmount)}` : ''}
                        </span>
                      )}
                      {promo.ctaText && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                          {promo.ctaText}
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                        </span>
                      )}
                      {promo.expiresAt && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                          <Calendar className="w-2.5 h-2.5" />
                          Ends {new Date(promo.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <code className="text-[10px] font-mono text-slate-500 truncate max-w-[60%]">
                    {promo.ctaLink || 'Display only'}
                  </code>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggle(promo)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-emerald-700 hover:border-emerald-300 cursor-pointer"
                      title={promo.isActive ? 'Pause' : 'Activate'}
                      aria-label={promo.isActive ? 'Pause promotion' : 'Activate promotion'}
                    >
                      {promo.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(promo);
                        setModalOpen(true);
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
                      title="Edit"
                      aria-label="Edit promotion"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(promo)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-red-600 hover:border-red-200 cursor-pointer"
                      title="Delete"
                      aria-label="Delete promotion"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PromotionFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        scope={scope}
        fixedShop={fixedShop}
        shops={shops}
        products={products}
        editingPromotion={editing}
        onSaved={handleSaved}
      />
    </div>
  );
};
