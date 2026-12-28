import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  ExternalLink,
  Gift,
  Link2,
  Megaphone,
  Package,
  Percent,
  Sparkles,
  Store,
  Tag,
  Ticket,
  X,
} from 'lucide-react';
import type {
  Product,
  Promotion,
  PromotionDiscountType,
  PromotionScope,
  PromotionTargetType,
  PromotionType,
  Shop,
} from '../types';
import { resolveAutoCta } from '../utils/promotions';
import { SearchableSelect } from './SearchableSelect';
import { upsertPromotion } from '../services/promotionsService';

export interface PromotionFormModalProps {
  open: boolean;
  onClose: () => void;
  scope: PromotionScope;
  /** Required when scope === 'store' */
  fixedShop?: Shop;
  /** Available shops (Super Admin picks target shop for platform or store-targeted promos) */
  shops?: Shop[];
  /** Catalog products across all shops (for admin) or current shop (for owner) */
  products?: Product[];
  editingPromotion?: Promotion | null;
  onSaved: (promotion: Promotion, message?: string) => void;
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function fromDatetimeLocalValue(local: string): string | null {
  if (!local || !local.trim()) return null;
  const dt = new Date(local);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

export const PromotionFormModal: React.FC<PromotionFormModalProps> = ({
  open,
  onClose,
  scope,
  fixedShop,
  shops = [],
  products = [],
  editingPromotion,
  onSaved,
}) => {
  const [type, setType] = useState<PromotionType>('banner');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [targetType, setTargetType] = useState<PromotionTargetType>(
    scope === 'platform' ? 'store' : 'category'
  );
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [discountType, setDiscountType] = useState<PromotionDiscountType>('percent');
  const [discountValue, setDiscountValue] = useState<string>('15');
  const [minOrderAmount, setMinOrderAmount] = useState<string>('0');
  const [overrideCtaText, setOverrideCtaText] = useState(false);
  const [customCtaText, setCustomCtaText] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Reset form when opened / switching edited promotion
  useEffect(() => {
    if (!open) return;
    setFormError('');
    if (editingPromotion) {
      setType(editingPromotion.type);
      setTitle(editingPromotion.title);
      setSubtitle(editingPromotion.subtitle || '');
      setBadgeText(editingPromotion.badgeText || '');
      setImageUrl(editingPromotion.imageUrl || '');
      setSelectedStoreId(fixedShop?.id || editingPromotion.storeId || '');
      setTargetType(editingPromotion.targetType || 'none');
      setSelectedProductId(
        editingPromotion.targetType === 'product' ? editingPromotion.targetId || '' : ''
      );
      setSelectedCategory(
        editingPromotion.targetType === 'category' ? editingPromotion.targetId || '' : ''
      );
      setCustomUrl(
        editingPromotion.targetType === 'custom_url'
          ? editingPromotion.targetId || editingPromotion.ctaLink || ''
          : ''
      );
      setPromoCode(editingPromotion.promoCode || '');
      setDiscountType(editingPromotion.discountType || 'percent');
      setDiscountValue(
        editingPromotion.discountValue ? String(editingPromotion.discountValue) : ''
      );
      setMinOrderAmount(String(editingPromotion.minOrderAmount || 0));
      setOverrideCtaText(false);
      setCustomCtaText(editingPromotion.ctaText || '');
      setStartsAt(toDatetimeLocalValue(editingPromotion.startsAt));
      setExpiresAt(toDatetimeLocalValue(editingPromotion.expiresAt));
      setSortOrder(String(editingPromotion.sortOrder ?? 0));
      setIsActive(editingPromotion.isActive);
    } else {
      setType('banner');
      setTitle('');
      setSubtitle('');
      setBadgeText('');
      setImageUrl('');
      setSelectedStoreId(fixedShop?.id || (scope === 'platform' ? '' : shops[0]?.id || ''));
      setTargetType(scope === 'platform' ? 'store' : 'none');
      setSelectedProductId('');
      setSelectedCategory('');
      setCustomUrl('');
      setPromoCode('');
      setDiscountType('percent');
      setDiscountValue('15');
      setMinOrderAmount('0');
      setOverrideCtaText(false);
      setCustomCtaText('');
      setStartsAt('');
      setExpiresAt('');
      setSortOrder('0');
      setIsActive(true);
    }
  }, [open, editingPromotion, scope, fixedShop?.id, shops]);

  const activeShop = useMemo(() => {
    if (fixedShop) return fixedShop;
    return shops.find((s) => s.id === selectedStoreId) || null;
  }, [fixedShop, shops, selectedStoreId]);

  const scopedProducts = useMemo(() => {
    if (!activeShop) return products;
    return products.filter((p) => p.shopId === activeShop.id);
  }, [products, activeShop]);

  const categoryOptions = useMemo(() => {
    const names = Array.from(
      new Set(scopedProducts.map((p) => (p.category || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    return names.map((cat) => ({
      value: cat,
      label: cat,
      keywords: [cat.toLowerCase()],
    }));
  }, [scopedProducts]);

  const productOptions = useMemo(() => {
    return scopedProducts.map((p) => ({
      value: p.id,
      label: p.name,
      sublabel: `${p.category} • ₹${Math.round(p.price)}`,
      keywords: [p.name.toLowerCase(), p.category.toLowerCase(), (p.unit || '').toLowerCase()],
    }));
  }, [scopedProducts]);

  const shopOptions = useMemo(() => {
    return shops.map((s) => ({
      value: s.id,
      label: s.name,
      sublabel: `/${s.slug}${s.city ? ` • ${s.city}` : ''}`,
      keywords: [s.name.toLowerCase(), s.slug.toLowerCase(), (s.city || '').toLowerCase(), (s.area || '').toLowerCase()].filter(Boolean),
    }));
  }, [shops]);

  const showPromoFields =
    type === 'offer' || type === 'promo_code' || Boolean(promoCode.trim());

  const autoPreview = useMemo(() => {
    const effTargetType: PromotionTargetType =
      type === 'promo_code' ? 'none' : targetType;
    return resolveAutoCta({
      type,
      targetType: effTargetType,
      storeSlug: activeShop?.slug,
      productId: selectedProductId,
      categoryName: selectedCategory,
      promoCode,
      customUrl,
      customCtaText,
      overrideCtaText,
    });
  }, [
    type,
    targetType,
    activeShop?.slug,
    selectedProductId,
    selectedCategory,
    promoCode,
    customUrl,
    customCtaText,
    overrideCtaText,
  ]);

  if (!open) return null;

  const targetChoices: Array<{
    value: PromotionTargetType;
    label: string;
    hint: string;
    icon: React.ReactNode;
    adminOnly?: boolean;
  }> = [
    {
      value: 'product',
      label: 'Product',
      hint: 'Opens item directly',
      icon: <Package className="w-3.5 h-3.5" />,
    },
    {
      value: 'category',
      label: 'Category',
      hint: 'Filters catalog',
      icon: <Tag className="w-3.5 h-3.5" />,
    },
    {
      value: 'store',
      label: 'Store / Shop',
      hint: 'Opens storefront',
      icon: <Store className="w-3.5 h-3.5" />,
      adminOnly: true,
    },
    {
      value: 'referral',
      label: 'Refer & Earn',
      hint: 'Opens referrals',
      icon: <Gift className="w-3.5 h-3.5" />,
    },
    {
      value: 'custom_url',
      label: 'External Link',
      hint: 'Custom URL',
      icon: <ExternalLink className="w-3.5 h-3.5" />,
    },
    {
      value: 'none',
      label: 'No Link',
      hint: promoCode.trim() ? 'Applies promo code' : 'Display only',
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
  ];

  const availableTargetChoices = targetChoices.filter(
    (c) => !c.adminOnly || scope === 'platform'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!title.trim()) {
      setFormError('Please enter a headline for this promotion.');
      return;
    }
    if (type === 'promo_code' && !promoCode.trim()) {
      setFormError('Please enter a promo code (e.g. SAVE20).');
      return;
    }
    if (showPromoFields && promoCode.trim() && Number(discountValue) <= 0) {
      setFormError('Please enter a valid discount value greater than 0.');
      return;
    }
    if (targetType === 'product' && !selectedProductId && type !== 'promo_code') {
      setFormError('Please pick a product for the tap action.');
      return;
    }
    if (targetType === 'category' && !selectedCategory && type !== 'promo_code') {
      setFormError('Please pick a category for the tap action.');
      return;
    }
    if (targetType === 'store' && !activeShop && scope === 'platform' && type !== 'promo_code') {
      setFormError('Please choose which store to link this promotion to.');
      return;
    }
    if (targetType === 'custom_url' && !customUrl.trim() && type !== 'promo_code') {
      setFormError('Please enter a valid https:// or /... destination URL.');
      return;
    }

    const effectiveTargetType: PromotionTargetType =
      type === 'promo_code' ? 'none' : targetType;
    const effectiveTargetId =
      effectiveTargetType === 'product'
        ? selectedProductId
        : effectiveTargetType === 'category'
          ? selectedCategory
          : effectiveTargetType === 'store'
            ? activeShop?.slug || ''
            : effectiveTargetType === 'custom_url'
              ? customUrl.trim()
              : effectiveTargetType === 'referral'
                ? 'referrals'
                : promoCode.trim().toUpperCase();

    setSaving(true);
    try {
      const res = await upsertPromotion({
        id: editingPromotion?.id,
        scope,
        storeId: scope === 'store' ? fixedShop?.id : selectedStoreId || null,
        storeSlug: activeShop?.slug,
        type,
        title: title.trim(),
        subtitle: subtitle.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        badgeText: badgeText.trim() || undefined,
        targetType: effectiveTargetType,
        targetId: effectiveTargetId || undefined,
        ctaText: overrideCtaText ? customCtaText.trim() : undefined,
        overrideCtaText,
        promoCode: promoCode.trim().toUpperCase() || undefined,
        discountType: showPromoFields ? discountType : undefined,
        discountValue: showPromoFields ? Number(discountValue || 0) : undefined,
        minOrderAmount: showPromoFields ? Number(minOrderAmount || 0) : 0,
        isActive,
        sortOrder: Number(sortOrder || 0),
        startsAt: fromDatetimeLocalValue(startsAt),
        expiresAt: fromDatetimeLocalValue(expiresAt),
      });
      if (!res.savedToDb && res.error) {
        onSaved(res.promotion, res.error);
      } else {
        onSaved(res.promotion, editingPromotion ? 'Promotion updated live!' : 'Promotion published live!');
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save promotion.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-stone-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-100 bg-white/95 backdrop-blur px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-stone-900">
                {editingPromotion ? 'Edit Promotion' : 'New Banner / Offer / Ad'}
              </h3>
              <p className="text-xs text-stone-500">
                {scope === 'platform'
                  ? 'Global Duklo promotion with automatic CTA link'
                  : `Storefront promotion for ${fixedShop?.name || 'your store'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-stone-500 hover:bg-stone-100"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}

          {/* Promotion type */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
              Promotion Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'banner', label: 'Banner' },
                  { id: 'offer', label: 'Offer' },
                  { id: 'ad', label: 'Ad / Featured' },
                  { id: 'promo_code', label: 'Promo Code' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setType(item.id);
                    if (item.id === 'promo_code') {
                      setTargetType('none');
                    }
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                    type === item.id
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Core content */}
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Headline *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fresh Dairy Weekend Sale"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:border-emerald-600 focus:outline-none"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Subtitle (optional)
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="e.g. Flat 20% off on pure paneer, ghee & curd"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Badge Text (optional)
              </label>
              <input
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="Auto from discount, or HOT DEAL"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Banner Image URL (optional)
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Discount / Promo Code section */}
          {showPromoFields && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                <Ticket className="w-3.5 h-3.5" />
                Promo Code & Discount Rules
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Promo Code {type === 'promo_code' ? '*' : '(optional)'}
                  </label>
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                    placeholder="SAVE20"
                    className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white text-sm font-mono font-bold uppercase focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Type
                  </label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as PromotionDiscountType)}
                    className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white text-sm focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="percent">% Off</option>
                    <option value="flat">Flat ₹ Off</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Value {discountType === 'percent' ? '(%)' : '(₹)'}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={discountType === 'percent' ? 100 : undefined}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      placeholder="15"
                      className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white text-sm font-bold focus:border-emerald-600 focus:outline-none"
                    />
                    {discountType === 'percent' && (
                      <Percent className="w-3.5 h-3.5 text-stone-400 absolute right-3 top-2.5 pointer-events-none" />
                    )}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Min. Order Amount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Super Admin Store picker */}
          {scope === 'platform' && (
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Linked Store {targetType === 'store' || targetType === 'product' || targetType === 'category' ? '*' : '(optional)'}
              </label>
              <SearchableSelect
                options={shopOptions}
                value={selectedStoreId}
                onChange={(val) => {
                  setSelectedStoreId(val);
                  setSelectedProductId('');
                  setSelectedCategory('');
                }}
                placeholder="Select a store..."
                searchPlaceholder="Search stores by name or slug..."
                clearable
              />
            </div>
          )}

          {/* Auto-CTA target selector */}
          {type !== 'promo_code' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                  What should happen when tapped?
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {availableTargetChoices.map((choice) => (
                    <button
                      key={choice.value}
                      type="button"
                      onClick={() => setTargetType(choice.value)}
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                        targetType === choice.value
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-600/30'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <span className="mt-0.5 shrink-0">{choice.icon}</span>
                      <span className="min-w-0">
                        <span className="block text-xs font-bold leading-tight">{choice.label}</span>
                        <span className="block text-[10px] text-stone-500 truncate">{choice.hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {targetType === 'product' && (
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Pick Product
                  </label>
                  <SearchableSelect
                    options={productOptions}
                    value={selectedProductId}
                    onChange={setSelectedProductId}
                    placeholder={
                      productOptions.length === 0
                        ? scope === 'platform' && !activeShop
                          ? 'Pick a store above first'
                          : 'No products found in this store'
                        : 'Select a product...'
                    }
                    searchPlaceholder="Search product name or category..."
                    disabled={productOptions.length === 0}
                  />
                </div>
              )}

              {targetType === 'category' && (
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Pick Category
                  </label>
                  <SearchableSelect
                    options={categoryOptions}
                    value={selectedCategory}
                    onChange={setSelectedCategory}
                    placeholder={
                      categoryOptions.length === 0
                        ? scope === 'platform' && !activeShop
                          ? 'Pick a store above first'
                          : 'No categories found'
                        : 'Select a category...'
                    }
                    searchPlaceholder="Search category..."
                    disabled={categoryOptions.length === 0}
                  />
                </div>
              )}

              {targetType === 'custom_url' && (
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    External / Custom URL *
                  </label>
                  <div className="relative">
                    <Link2 className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="https://example.com/offer or /some-page"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live Auto-Generated CTA Preview */}
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                Auto-Generated Action Button
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideCtaText}
                  onChange={(e) => {
                    setOverrideCtaText(e.target.checked);
                    if (e.target.checked && !customCtaText) {
                      setCustomCtaText(autoPreview.ctaText);
                    }
                  }}
                  className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
                />
                Customize text
              </label>
            </div>

            {overrideCtaText && (
              <input
                type="text"
                value={customCtaText}
                onChange={(e) => setCustomCtaText(e.target.value)}
                placeholder="Custom button label"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-sm font-semibold focus:border-emerald-600 focus:outline-none"
              />
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {autoPreview.ctaText ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-bold shadow-xs">
                  {autoPreview.ctaText}
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-stone-200 text-stone-600 px-3 py-1 text-xs font-semibold">
                  Display-only banner (no CTA button)
                </span>
              )}
              {autoPreview.ctaLink && (
                <code className="text-[11px] font-mono text-stone-600 bg-white px-2.5 py-1 rounded-lg border border-stone-200 break-all">
                  {autoPreview.ctaLink}
                </code>
              )}
            </div>
          </div>

          {/* Schedule & status */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-stone-700 mb-1">
                <Calendar className="w-3.5 h-3.5 text-stone-400" />
                Starts At (optional)
              </label>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-stone-700 mb-1">
                <Calendar className="w-3.5 h-3.5 text-stone-400" />
                Expires At (optional)
              </label>
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Display Order
              </label>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-stone-100">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
              />
              Active immediately
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50"
              >
                {saving
                  ? 'Saving...'
                  : editingPromotion
                    ? 'Save Changes'
                    : 'Publish Live'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
