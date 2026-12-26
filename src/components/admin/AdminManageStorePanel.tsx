import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Megaphone,
  Palette,
  Plus,
  RefreshCw,
  ShoppingBag,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { SearchableSelect } from '../SearchableSelect';
import type {
  BannerPlacement,
  BannerStyle,
  OfferTemplate,
  Order,
  Shop,
  StoreBanner,
  SubscriptionPlanRecord,
} from '../../types';
import {
  deleteStoreBanner,
  deleteStoreOfferAdmin,
  fetchStoreBanners,
  fetchStoreOrdersReadOnly,
  fetchStoreOffersAdmin,
  invokeResetTempPassword,
  saveStoreBanner,
  upsertStoreOfferAdmin,
} from '../../services/adminStoreService';
import { uploadStoreProductImage } from '../../services/productImageService';
import {
  computeStorePerformance,
  formatOfferBadge,
  isOfferCurrentlyValid,
  isSafeBannerLink,
} from '../../utils/adminStoreAnalytics';
import { formatINR } from '../../utils/commerce';
import { isSafeHttpOrRelativeUrl, resolveShopTheme } from '../../utils/theme';

type ManageTab = 'overview' | 'offers' | 'banners' | 'theme';

interface AdminManageStorePanelProps {
  shop: Shop;
  orders: Order[];
  subscriptionPlans: SubscriptionPlanRecord[];
  onBack: () => void;
  onUpdateShop: (shop: Shop) => void;
  onOpenStorefront: (shopSlug: string) => void;
  onNotify?: (title: string, description?: string, variant?: 'success' | 'error' | 'info') => void;
}

const BANNER_STYLES: Array<{ id: BannerStyle; label: string; desc: string }> = [
  { id: 'classic', label: 'Classic Overlay', desc: 'Tinted brand gradient over cover photo' },
  { id: 'gradient', label: 'Vibrant Gradient', desc: 'Bold primary-to-accent diagonal sweep' },
  { id: 'bold', label: 'High Contrast', desc: 'Deep dark backdrop with bright accents' },
  { id: 'minimal', label: 'Minimal Clean', desc: 'Soft crisp white card with colored border' },
];

export const AdminManageStorePanel: React.FC<AdminManageStorePanelProps> = ({
  shop,
  orders,
  subscriptionPlans,
  onBack,
  onUpdateShop,
  onOpenStorefront,
  onNotify,
}) => {
  const [tab, setTab] = useState<ManageTab>('overview');
  const [analyticsOrders, setAnalyticsOrders] = useState<Order[]>(() =>
    orders.filter((o) => o.shopId === shop.id)
  );
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Temp password reset state
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resettingPwd, setResettingPwd] = useState(false);
  const [resetResult, setResetResult] = useState<{
    tempPassword?: string;
    emailSent?: boolean;
    emailError?: string | null;
    error?: string;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // Offers state
  const [offers, setOffers] = useState<OfferTemplate[]>([]);
  const [offersLoading, setOffersLoading] = useState(false);
  const [offerEditingId, setOfferEditingId] = useState<string | null>(null);
  const [offerTitle, setOfferTitle] = useState('');
  const [offerCode, setOfferCode] = useState('');
  const [offerType, setOfferType] = useState<'percent' | 'flat'>('percent');
  const [offerValue, setOfferValue] = useState('10');
  const [offerMinOrder, setOfferMinOrder] = useState('0');
  const [offerExpiresAt, setOfferExpiresAt] = useState('');
  const [offerSaving, setOfferSaving] = useState(false);

  // Banners state
  const [banners, setBanners] = useState<StoreBanner[]>(shop.themeConfig?.promoBanners || []);
  const [bannersLoading, setBannersLoading] = useState(false);
  const [bannerEditingId, setBannerEditingId] = useState<string | null>(null);
  const [bannerHeadline, setBannerHeadline] = useState('');
  const [bannerSubtext, setBannerSubtext] = useState('');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [bannerCtaText, setBannerCtaText] = useState('');
  const [bannerCtaLink, setBannerCtaLink] = useState('');
  const [bannerPlacement, setBannerPlacement] = useState<BannerPlacement>('top');
  const [bannerSaving, setBannerSaving] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);

  // Dynamic theme state
  const resolved = useMemo(() => resolveShopTheme(shop), [shop]);
  const [primaryColor, setPrimaryColor] = useState(resolved.primaryColor);
  const [accentColor, setAccentColor] = useState(resolved.accentColor);
  const [bannerStyle, setBannerStyle] = useState<BannerStyle>(resolved.bannerStyle);
  const [bannerUrl, setBannerUrl] = useState(shop.themeConfig?.bannerUrl || shop.heroImageUrl || '');
  const [bannerHeadlineText, setBannerHeadlineText] = useState(
    shop.themeConfig?.bannerHeadline || ''
  );
  const [logoUrl, setLogoUrl] = useState(shop.themeConfig?.logoUrl || '');
  const [themeSaving, setThemeSaving] = useState(false);
  const [themeUploading, setThemeUploading] = useState<'logo' | 'cover' | null>(null);
  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setAnalyticsLoading(true);
    void fetchStoreOrdersReadOnly(shop.id, orders).then((res) => {
      if (!active) return;
      setAnalyticsOrders(res);
      setAnalyticsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [shop.id, orders]);

  useEffect(() => {
    let active = true;
    setOffersLoading(true);
    void fetchStoreOffersAdmin(shop.id).then((res) => {
      if (!active) return;
      setOffers(res);
      setOffersLoading(false);
    });
    setBannersLoading(true);
    void fetchStoreBanners(shop).then((res) => {
      if (!active) return;
      setBanners(res.banners);
      setBannersLoading(false);
    });
    return () => {
      active = false;
    };
  }, [shop.id]);

  const perf = useMemo(() => computeStorePerformance(analyticsOrders), [analyticsOrders]);
  const maxDailyRevenue = useMemo(
    () => Math.max(100, ...perf.dailyTrend7d.map((d) => d.revenue)),
    [perf.dailyTrend7d]
  );

  const handleToggleStoreStatus = () => {
    const nextStatus = shop.status === 'active' ? 'paused' : 'active';
    onUpdateShop({ ...shop, status: nextStatus });
    onNotify?.(
      nextStatus === 'active' ? 'Store activated' : 'Store suspended',
      `${shop.name} is now ${nextStatus === 'active' ? 'live for customers' : 'paused'}.`,
      'success'
    );
  };

  const handlePlanChange = (nextPlanId: string) => {
    const planRec = subscriptionPlans.find((p) => p.id === nextPlanId);
    const nextPlan: Shop['plan'] =
      planRec?.billingCycle === 'yearly'
        ? 'yearly'
        : planRec?.billingCycle === 'monthly'
          ? 'monthly'
          : 'trial';
    onUpdateShop({ ...shop, plan: nextPlan, planId: planRec?.id });
    onNotify?.('Plan updated', `${shop.name} moved to ${planRec?.name || nextPlan}.`, 'success');
  };

  const handleResetTempPassword = async () => {
    setResettingPwd(true);
    setResetResult(null);
    const res = await invokeResetTempPassword(shop);
    setResettingPwd(false);
    setResetConfirmOpen(false);
    if (!res.ok) {
      setResetResult({ error: res.error });
      onNotify?.('Password reset failed', res.error, 'error');
      return;
    }
    setResetResult({
      tempPassword: res.tempPassword,
      emailSent: res.emailSent,
      emailError: res.emailError,
    });
    onNotify?.(
      res.emailSent ? 'Temporary password emailed' : 'Temporary password reset',
      res.emailSent
        ? `Sent to ${shop.ownerEmail || 'store owner'}.`
        : res.emailError || 'Copy and share the new temporary password securely.',
      res.emailSent ? 'success' : 'info'
    );
  };

  const handleCopyTempPassword = async () => {
    if (!resetResult?.tempPassword) return;
    try {
      await navigator.clipboard.writeText(resetResult.tempPassword);
      setCopiedPwd(true);
      window.setTimeout(() => setCopiedPwd(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  /* ---------------- Offers Handlers ---------------- */
  const resetOfferForm = () => {
    setOfferEditingId(null);
    setOfferTitle('');
    setOfferCode('');
    setOfferType('percent');
    setOfferValue('10');
    setOfferMinOrder('0');
    setOfferExpiresAt('');
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerTitle.trim() || !offerCode.trim()) return;
    setOfferSaving(true);
    const val = Math.max(1, Number(offerValue) || 10);
    const draft: OfferTemplate = {
      id: offerEditingId || `off-${Date.now()}`,
      shopId: shop.id,
      templateType: offerType === 'flat' ? 'festival' : 'weekend_combo',
      title: offerTitle.trim(),
      promoCode: offerCode.trim().toUpperCase().replace(/\s+/g, ''),
      discountPercent: offerType === 'percent' ? Math.min(90, val) : val,
      discountType: offerType,
      discountValue: val,
      minOrderAmount: Math.max(0, Number(offerMinOrder) || 0),
      expiresAt: offerExpiresAt ? new Date(`${offerExpiresAt}T23:59:59`).toISOString() : undefined,
      messageBody: `Use code ${offerCode.trim().toUpperCase()} for ${
        offerType === 'flat' ? `₹${val} OFF` : `${val}% OFF`
      } at ${shop.name}!`,
      isActive: true,
    };
    const res = await upsertStoreOfferAdmin(draft);
    setOfferSaving(false);
    if (res.error) {
      onNotify?.('Could not save offer', res.error, 'error');
      return;
    }
    setOffers((prev) =>
      prev.some((o) => o.id === res.offer.id)
        ? prev.map((o) => (o.id === res.offer.id ? res.offer : o))
        : [res.offer, ...prev]
    );
    resetOfferForm();
    onNotify?.('Offer pushed to store', `${res.offer.promoCode} is now live on ${shop.name}.`, 'success');
  };

  const handleToggleOffer = async (offer: OfferTemplate) => {
    const res = await upsertStoreOfferAdmin({ ...offer, isActive: !offer.isActive });
    if (res.error) {
      onNotify?.('Could not update offer', res.error, 'error');
      return;
    }
    setOffers((prev) => prev.map((o) => (o.id === res.offer.id ? res.offer : o)));
  };

  const handleDeleteOffer = async (offerId: string) => {
    const res = await deleteStoreOfferAdmin(offerId);
    if (!res.ok) {
      onNotify?.('Could not delete offer', res.error, 'error');
      return;
    }
    setOffers((prev) => prev.filter((o) => o.id !== offerId));
  };

  /* ---------------- Banners Handlers ---------------- */
  const resetBannerForm = () => {
    setBannerEditingId(null);
    setBannerHeadline('');
    setBannerSubtext('');
    setBannerImageUrl('');
    setBannerCtaText('');
    setBannerCtaLink('');
    setBannerPlacement('top');
  };

  const handleUploadBannerImage = async (file: File) => {
    setBannerUploading(true);
    try {
      const uploaded = await uploadStoreProductImage({
        file,
        storeId: shop.id,
        storeSlug: shop.slug,
        productName: bannerHeadline.trim() || 'store-banner',
      });
      setBannerImageUrl(uploaded.url);
      onNotify?.('Banner image uploaded', undefined, 'success');
    } catch (err) {
      onNotify?.('Upload failed', err instanceof Error ? err.message : 'Try a smaller image.', 'error');
    } finally {
      setBannerUploading(false);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerHeadline.trim()) return;
    if (bannerCtaLink.trim() && !isSafeBannerLink(bannerCtaLink)) {
      onNotify?.('Invalid CTA link', 'Use https:// or a relative /path link.', 'error');
      return;
    }
    setBannerSaving(true);
    const draft: StoreBanner = {
      id: bannerEditingId || `bnr-${Date.now()}`,
      storeId: shop.id,
      headline: bannerHeadline.trim(),
      subtext: bannerSubtext.trim(),
      imageUrl: bannerImageUrl.trim() || undefined,
      ctaText: bannerCtaText.trim() || undefined,
      ctaLink: bannerCtaLink.trim() || undefined,
      placement: bannerPlacement,
      isActive: true,
      sortOrder: banners.length + 1,
      createdAt: new Date().toISOString(),
    };
    const res = await saveStoreBanner(draft, shop, banners);
    setBannerSaving(false);
    if (res.error) {
      onNotify?.('Could not save banner', res.error, 'error');
      return;
    }
    setBanners(res.banners);
    if (res.updatedShop) onUpdateShop(res.updatedShop);
    resetBannerForm();
    onNotify?.('Banner saved', `Live on ${shop.name}'s storefront & owner announcements.`, 'success');
  };

  const handleToggleBanner = async (banner: StoreBanner) => {
    const res = await saveStoreBanner({ ...banner, isActive: !banner.isActive }, shop, banners);
    if (res.error) {
      onNotify?.('Could not update banner', res.error, 'error');
      return;
    }
    setBanners(res.banners);
    if (res.updatedShop) onUpdateShop(res.updatedShop);
  };

  const handleDeleteBanner = async (bannerId: string) => {
    const res = await deleteStoreBanner(bannerId, shop, banners);
    if (res.error) {
      onNotify?.('Could not delete banner', res.error, 'error');
      return;
    }
    setBanners(res.banners);
    if (res.updatedShop) onUpdateShop(res.updatedShop);
  };

  /* ---------------- Theme Handlers ---------------- */
  const handleUploadThemeAsset = async (kind: 'logo' | 'cover', file: File) => {
    setThemeUploading(kind);
    try {
      const uploaded = await uploadStoreProductImage({
        file,
        storeId: shop.id,
        storeSlug: shop.slug,
        productName: `theme-${kind}`,
      });
      if (kind === 'logo') setLogoUrl(uploaded.url);
      else setBannerUrl(uploaded.url);
      onNotify?.(`${kind === 'logo' ? 'Logo' : 'Cover'} uploaded`, 'Click Save Theme to publish.', 'success');
    } catch (err) {
      onNotify?.('Upload failed', err instanceof Error ? err.message : 'Try a smaller image.', 'error');
    } finally {
      setThemeUploading(null);
    }
  };

  const handleSaveTheme = () => {
    if (bannerUrl.trim() && !isSafeHttpOrRelativeUrl(bannerUrl)) {
      onNotify?.('Invalid cover URL', 'Use a valid https:// or /path image URL.', 'error');
      return;
    }
    if (logoUrl.trim() && !isSafeHttpOrRelativeUrl(logoUrl)) {
      onNotify?.('Invalid logo URL', 'Use a valid https:// or /path image URL.', 'error');
      return;
    }
    setThemeSaving(true);
    const updatedShop: Shop = {
      ...shop,
      themeColor: primaryColor,
      heroImageUrl: bannerUrl.trim() || undefined,
      themeConfig: {
        ...(shop.themeConfig || {}),
        primaryColor,
        accentColor,
        bannerStyle,
        bannerUrl: bannerUrl.trim() || undefined,
        bannerHeadline: bannerHeadlineText.trim() || undefined,
        logoUrl: logoUrl.trim() || undefined,
        promoBanners: banners,
      },
    };
    onUpdateShop(updatedShop);
    setThemeSaving(false);
    onNotify?.('Theme updated live', `${shop.name}'s storefront now reflects your branding.`, 'success');
  };

  const tabs: Array<{ id: ManageTab; label: string; Icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Overview & Sales', Icon: BarChart3 },
    { id: 'offers', label: 'Offers & Promos', Icon: Tag },
    { id: 'banners', label: 'Banners & Ads', Icon: Megaphone },
    { id: 'theme', label: 'Theme & Brand', Icon: Palette },
  ];

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 p-2 text-slate-700 cursor-pointer shrink-0"
            aria-label="Back to stores"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">{shop.name}</h2>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  shop.status === 'active'
                    ? 'bg-[#ECFDF5] text-[#065F46] border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {shop.status === 'active' ? 'Active' : 'Suspended'}
              </span>
              <span className="text-xs font-mono text-slate-500">/{shop.slug}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Admin Store Management · Read-only sales insights, offers, banners, and live branding (no order/KDS fulfillment controls).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setResetConfirmOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] hover:bg-[#FFEDD5] px-3 py-2 text-xs font-bold text-[#C2410C] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resettingPwd ? 'animate-spin' : ''}`} />
            Reset &amp; Resend Temp Password
          </button>
          <button
            type="button"
            onClick={() => onOpenStorefront(shop.slug)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Storefront
          </button>
        </div>
      </div>

      {/* Inline Reset Confirm */}
      {resetConfirmOpen && (
        <div className="rounded-2xl border border-[#FED7AA] bg-[#FFF5EB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#9A3412]">
            <p className="font-bold text-sm">Reset owner password for {shop.name}?</p>
            <p className="mt-0.5">
              This generates a new secure temporary password, forces password change on next login, and emails it to{' '}
              <span className="font-mono font-semibold">{shop.ownerEmail || 'the registered owner email'}</span>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setResetConfirmOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={resettingPwd}
              onClick={() => void handleResetTempPassword()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
            >
              {resettingPwd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Confirm Reset &amp; Email
            </button>
          </div>
        </div>
      )}

      {/* Reset Result Banner */}
      {resetResult && (
        <div
          className={`rounded-2xl border p-4 text-xs ${
            resetResult.error
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-[#ECFDF5] text-[#065F46]'
          }`}
        >
          {resetResult.error ? (
            <p className="font-semibold">{resetResult.error}</p>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">
                  {resetResult.emailSent
                    ? 'New temporary password generated & emailed!'
                    : 'Password reset — share this temp password manually'}
                </p>
                {resetResult.emailError && (
                  <p className="mt-0.5 text-amber-800">SMTP note: {resetResult.emailError}</p>
                )}
              </div>
              {resetResult.tempPassword && (
                <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-xl px-3 py-2 shrink-0">
                  <span className="font-mono font-extrabold text-sm text-slate-900 select-all">
                    {resetResult.tempPassword}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyTempPassword()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0C831F] cursor-pointer"
                  >
                    {copiedPwd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedPwd ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4 Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-slate-200/70 p-1.5 rounded-2xl">
        {tabs.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF6B00]' : ''}`} />
              {label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview & Sales Performance */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {/* Store Controls & Details */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Store Profile</h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                <div>
                  <dt className="text-slate-500">Store Name</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{shop.name}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Category</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5 capitalize">
                    {shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Owner Email</dt>
                  <dd className="font-mono font-semibold text-slate-900 mt-0.5 break-all">
                    {shop.ownerEmail || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Phone / WhatsApp</dt>
                  <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                    {shop.phoneWhatsApp || shop.ownerPhone || '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Address</dt>
                  <dd className="font-medium text-slate-800 mt-0.5">{shop.address || '—'}</dd>
                </div>
              </dl>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Plan &amp; Status</h3>
              <div>
                <label htmlFor="manage-store-plan" className="text-[11px] font-semibold text-slate-500 block mb-1">
                  Subscription Plan
                </label>
                <SearchableSelect
                  id="manage-store-plan"
                  value={shop.planId || ''}
                  onChange={(val) => handlePlanChange(val)}
                  placeholder={`${shop.plan.toUpperCase()} Plan`}
                  searchPlaceholder="Search plan by name or billing cycle..."
                  options={[
                    {
                      value: '',
                      label: `${shop.plan.toUpperCase()} Plan`,
                      subtitle: 'Current fallback plan',
                    },
                    ...subscriptionPlans.map((p) => ({
                      value: p.id,
                      label: p.name,
                      subtitle: `${formatINR(p.priceInr)} / ${p.billingCycle}`,
                      keywords: [p.billingCycle, p.id],
                    })),
                  ]}
                  triggerClassName="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div>
                  <div className="text-xs font-bold text-slate-900">Store Status</div>
                  <div className="text-[11px] text-slate-500">
                    {shop.status === 'active' ? 'Live & accepting orders' : 'Paused / suspended'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleStoreStatus}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors ${
                    shop.status === 'active'
                      ? 'bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100'
                      : 'bg-[#0C831F] text-white hover:bg-[#096c19]'
                  }`}
                >
                  {shop.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              </div>
            </div>
          </div>

          {/* Read-Only KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-[#0C831F]" /> Total Revenue
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {analyticsLoading ? '—' : formatINR(perf.totalRevenue)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Excludes cancelled orders</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-[#FF6B00]" /> Total Orders
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {analyticsLoading ? '—' : perf.totalOrders}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {perf.cancelledOrders} cancelled
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-slate-600" /> Avg Order Value
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {analyticsLoading ? '—' : formatINR(perf.avgOrderValue)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Read-only snapshot</div>
            </div>
          </div>

          {/* 7-Day Sales Trend + Top-Selling Products */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-4">7-Day Sales Trend</h3>
              <div className="flex items-end gap-2 h-40">
                {perf.dailyTrend7d.map((day) => {
                  const pct = Math.max(4, Math.round((day.revenue / maxDailyRevenue) * 100));
                  return (
                    <div key={day.dateKey} className="flex-1 flex flex-col items-center gap-1.5">
                      <span className="text-[10px] font-mono text-slate-500">
                        {day.revenue > 0 ? `₹${day.revenue}` : '—'}
                      </span>
                      <div className="w-full h-28 flex items-end bg-slate-50 rounded-lg overflow-hidden">
                        <div
                          className="w-full rounded-t-lg transition-all"
                          style={{
                            height: `${day.revenue > 0 ? pct : 3}%`,
                            backgroundColor: day.revenue > 0 ? '#FF6B00' : '#E2E8F0',
                          }}
                          title={`${day.label}: ${formatINR(day.revenue)} (${day.orders} orders)`}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Top-Selling Products / Items</h3>
              {perf.topItems.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No completed or active item sales recorded yet for this store.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {perf.topItems.map((item, idx) => (
                    <li key={item.key} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-[#FFF5EB] text-[#C2410C] text-[11px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{item.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.quantitySold} sold{item.unit ? ` · ${item.unit}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-[#0C831F] tabular-nums shrink-0">
                        {formatINR(item.revenue)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Offers & Promotions */}
      {tab === 'offers' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <form
            onSubmit={(e) => void handleSaveOffer(e)}
            className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900">
              {offerEditingId ? 'Edit Store Offer' : 'Push New Store Offer'}
            </h3>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Offer Headline *</label>
              <input
                type="text"
                required
                value={offerTitle}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="e.g. Flat ₹50 Off Weekend Special"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Promo Code *</label>
                <input
                  type="text"
                  required
                  value={offerCode}
                  onChange={(e) => setOfferCode(e.target.value.toUpperCase())}
                  placeholder="SAVE50"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono uppercase focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Discount Type</label>
                <select
                  value={offerType}
                  onChange={(e) => setOfferType(e.target.value === 'flat' ? 'flat' : 'percent')}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#FF6B00]"
                >
                  <option value="percent">Percent (% Off)</option>
                  <option value="flat">Flat (₹ Off)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Value ({offerType === 'flat' ? '₹' : '%'})
                </label>
                <input
                  type="number"
                  min="1"
                  max={offerType === 'percent' ? 90 : 10000}
                  value={offerValue}
                  onChange={(e) => setOfferValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Min Order (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={offerMinOrder}
                  onChange={(e) => setOfferMinOrder(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Expiry Date (optional)</label>
              <input
                type="date"
                value={offerExpiresAt}
                onChange={(e) => setOfferExpiresAt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={offerSaving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                {offerEditingId ? 'Update Offer' : 'Push Offer Live'}
              </button>
              {offerEditingId && (
                <button
                  type="button"
                  onClick={resetOfferForm}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Active &amp; Saved Store Offers</h3>
            {offersLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[#FF6B00]" />
              </div>
            ) : offers.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No offers pushed yet. Create one to show it live on {shop.name}&apos;s storefront.
              </p>
            ) : (
              <div className="space-y-2.5">
                {offers.map((offer) => {
                  const valid = isOfferCurrentlyValid(offer);
                  return (
                    <div
                      key={offer.id}
                      className="rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex rounded-md bg-[#FFF5EB] border border-[#FED7AA] px-2 py-0.5 text-[10px] font-extrabold text-[#C2410C]">
                            {formatOfferBadge(offer)}
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {offer.promoCode}
                          </span>
                          {!valid && (
                            <span className="text-[10px] font-semibold text-slate-500">
                              (Inactive / Expired)
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-800">{offer.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {offer.minOrderAmount ? `Min order ${formatINR(offer.minOrderAmount)}` : 'No min order'}
                          {offer.expiresAt
                            ? ` · Expires ${new Date(offer.expiresAt).toLocaleDateString('en-IN')}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleOffer(offer)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer border ${
                            offer.isActive
                              ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          {offer.isActive ? 'Live' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOfferEditingId(offer.id);
                            setOfferTitle(offer.title);
                            setOfferCode(offer.promoCode);
                            setOfferType(offer.discountType === 'flat' ? 'flat' : 'percent');
                            setOfferValue(String(offer.discountValue ?? offer.discountPercent));
                            setOfferMinOrder(String(offer.minOrderAmount || 0));
                            setOfferExpiresAt(offer.expiresAt ? offer.expiresAt.slice(0, 10) : '');
                          }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOffer(offer.id)}
                          className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label={`Delete offer ${offer.promoCode}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Banner & Advertisement Controls */}
      {tab === 'banners' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <form
            onSubmit={(e) => void handleSaveBanner(e)}
            className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900">
              {bannerEditingId ? 'Edit Banner' : 'Add Promotional Banner'}
            </h3>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Headline *</label>
              <input
                type="text"
                required
                value={bannerHeadline}
                onChange={(e) => setBannerHeadline(e.target.value)}
                placeholder="e.g. Festival Combo Deal!"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Subtext</label>
              <input
                type="text"
                value={bannerSubtext}
                onChange={(e) => setBannerSubtext(e.target.value)}
                placeholder="Free delivery on orders above ₹299"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Placement</label>
              <select
                value={bannerPlacement}
                onChange={(e) => setBannerPlacement(e.target.value === 'middle' ? 'middle' : 'top')}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#FF6B00]"
              >
                <option value="top">Top of Storefront</option>
                <option value="middle">Middle of Catalog</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-600 block">Banner Image (optional)</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={bannerImageUrl}
                  onChange={(e) => setBannerImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
                <input
                  ref={bannerFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadBannerImage(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => bannerFileRef.current?.click()}
                  disabled={bannerUploading}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  {bannerUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">CTA Text</label>
                <input
                  type="text"
                  value={bannerCtaText}
                  onChange={(e) => setBannerCtaText(e.target.value)}
                  placeholder="Order Now"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">CTA Link</label>
                <input
                  type="text"
                  value={bannerCtaLink}
                  onChange={(e) => setBannerCtaLink(e.target.value)}
                  placeholder="https://... or /path"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={bannerSaving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                {bannerEditingId ? 'Update Banner' : 'Publish Banner'}
              </button>
              {bannerEditingId && (
                <button
                  type="button"
                  onClick={resetBannerForm}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Store Promotional Banners</h3>
            {bannersLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[#FF6B00]" />
              </div>
            ) : banners.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No banners added yet. Banners show dynamically on the storefront and owner announcements.
              </p>
            ) : (
              <div className="space-y-3">
                {banners.map((banner) => (
                  <div
                    key={banner.id}
                    className="rounded-xl border border-slate-200 overflow-hidden flex flex-col sm:flex-row"
                  >
                    {banner.imageUrl ? (
                      <img
                        src={banner.imageUrl}
                        alt={banner.headline}
                        loading="lazy"
                        className="w-full sm:w-28 h-24 sm:h-auto object-cover bg-slate-100 shrink-0"
                      />
                    ) : (
                      <div className="w-full sm:w-28 h-16 sm:h-auto bg-orange-50 flex items-center justify-center shrink-0">
                        <ImageIcon className="w-5 h-5 text-[#FF6B00]" />
                      </div>
                    )}
                    <div className="flex-1 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {banner.placement === 'top' ? 'Top' : 'Middle'}
                          </span>
                          {banner.ctaText && (
                            <span className="text-[10px] font-semibold text-[#FF6B00]">
                              CTA: {banner.ctaText}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-900 truncate">{banner.headline}</p>
                        {banner.subtext && (
                          <p className="text-[11px] text-slate-500 line-clamp-1">{banner.subtext}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleBanner(banner)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer border ${
                            banner.isActive
                              ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          {banner.isActive ? 'Active' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBannerEditingId(banner.id);
                            setBannerHeadline(banner.headline);
                            setBannerSubtext(banner.subtext);
                            setBannerImageUrl(banner.imageUrl || '');
                            setBannerCtaText(banner.ctaText || '');
                            setBannerCtaLink(banner.ctaLink || '');
                            setBannerPlacement(banner.placement);
                          }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBanner(banner.id)}
                          className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label={`Delete banner ${banner.headline}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Dynamic UI Theme & Brand Customization */}
      {tab === 'theme' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Customize Storefront Theme &amp; Branding</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1.5">Primary Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                  />
                  <input
                    type="text"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1.5">Secondary / Accent Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                  />
                  <input
                    type="text"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1.5">Banner Style</label>
              <div className="grid grid-cols-2 gap-2.5">
                {BANNER_STYLES.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setBannerStyle(style.id)}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      bannerStyle === style.id
                        ? 'border-[#FF6B00] bg-[#FFF5EB]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{style.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{style.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Hero Headline Override</label>
              <input
                type="text"
                value={bannerHeadlineText}
                onChange={(e) => setBannerHeadlineText(e.target.value)}
                placeholder={shop.tagline || 'Fresh daily essentials delivered fast'}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-600 block">Store Logo URL / Upload</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  ref={logoFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadThemeAsset('logo', f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={themeUploading === 'logo'}
                  onClick={() => logoFileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                >
                  {themeUploading === 'logo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-600 block">Cover / Hero Image URL / Upload</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  ref={coverFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadThemeAsset('cover', f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={themeUploading === 'cover'}
                  onClick={() => coverFileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                >
                  {themeUploading === 'cover' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={themeSaving}
              onClick={handleSaveTheme}
              className="w-full rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-4 py-3 text-xs font-bold cursor-pointer"
            >
              Save &amp; Publish Theme Live
            </button>
          </div>

          {/* Live Mini Storefront Preview */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900">Live Preview</h3>
            <div
              className={`relative rounded-2xl overflow-hidden min-h-[180px] flex items-end p-5 ${
                bannerStyle === 'minimal' ? 'border-2 bg-white' : 'text-white'
              }`}
              style={
                bannerStyle === 'minimal'
                  ? { borderColor: primaryColor }
                  : {
                      background:
                        bannerStyle === 'gradient'
                          ? `linear-gradient(135deg, ${primaryColor} 0%, ${accentColor} 100%)`
                          : bannerStyle === 'bold'
                            ? '#0F172A'
                            : `linear-gradient(125deg, ${primaryColor} 0%, #0F172A 100%)`,
                    }
              }
            >
              {bannerUrl && isSafeHttpOrRelativeUrl(bannerUrl) && bannerStyle !== 'minimal' && (
                <img
                  src={bannerUrl}
                  alt={shop.name}
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
              )}
              <div className="relative z-10 flex items-center gap-3">
                {logoUrl && isSafeHttpOrRelativeUrl(logoUrl) ? (
                  <img
                    src={logoUrl}
                    alt={`${shop.name} logo`}
                    className="w-12 h-12 rounded-xl object-cover bg-white border border-white/40 shrink-0"
                  />
                ) : (
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center font-extrabold text-white text-lg shrink-0"
                    style={{ backgroundColor: accentColor }}
                  >
                    {shop.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <div
                    className={`text-base font-extrabold leading-tight ${
                      bannerStyle === 'minimal' ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    {shop.name}
                  </div>
                  <div
                    className={`text-xs mt-0.5 ${
                      bannerStyle === 'minimal' ? 'text-slate-600' : 'text-white/90'
                    }`}
                  >
                    {bannerHeadlineText || shop.tagline || 'Order directly online'}
                  </div>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span
                className="flex-1 rounded-xl py-2 text-center text-xs font-bold text-white"
                style={{ backgroundColor: primaryColor }}
              >
                Primary Button
              </span>
              <span
                className="flex-1 rounded-xl py-2 text-center text-xs font-bold text-white"
                style={{ backgroundColor: accentColor }}
              >
                Accent Tag
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
