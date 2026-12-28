import React, { useMemo, useState } from 'react';
import { SearchableSelect } from '../SearchableSelect';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Loader2,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { uploadMediaFile } from '../../lib/mediaUpload';
import { isSupabaseConfigured } from '../../lib/supabase';
import type {
  Campaign,
  CampaignBillingType,
  CampaignPaymentStatus,
  PortalRoute,
  Product,
  Shop,
} from '../../types';
import { computeCampaignBillingSummary } from '../../utils/campaigns';
import { formatINR } from '../../utils/commerce';
import { PromotionsManagerSection } from '../PromotionsManagerSection';
import { useToast } from '../Toast';

interface CampaignsManagerProps {
  shops: Shop[];
  products?: Product[];
  campaigns: Campaign[];
  onAddCampaign: (campaign: Campaign) => void;
  onUpdateCampaign: (campaign: Campaign) => void;
  onDeleteCampaign: (campaignId: string) => void;
  onNavigate: (route: PortalRoute) => void;
}

interface CampaignFormState {
  id?: string;
  shopId: string;
  title: string;
  subtitle: string;
  label: string;
  ctaText: string;
  accentColor: string;
  imageUrl: string;
  billingType: CampaignBillingType;
  amountCharged: number;
  paymentStatus: CampaignPaymentStatus;
  durationDays: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() + Math.max(1, days));
  return d.toISOString().slice(0, 10);
}

function createDefaultForm(shops: Shop[]): CampaignFormState {
  const first = shops[0];
  const today = new Date().toISOString().slice(0, 10);
  return {
    shopId: first?.id || '',
    title: '',
    subtitle: '',
    label: 'Featured Campaign',
    ctaText: first ? `Visit ${first.name}` : 'Visit Store',
    accentColor: first?.themeColor || '#FF6B00',
    imageUrl: first?.heroImageUrl || '',
    billingType: 'paid',
    amountCharged: 1499,
    paymentStatus: 'pending',
    durationDays: 14,
    startDate: today,
    endDate: addDays(today, 14),
    isActive: true,
  };
}

export const CampaignsManager: React.FC<CampaignsManagerProps> = ({
  shops,
  products = [],
  campaigns,
  onAddCampaign,
  onUpdateCampaign,
  onDeleteCampaign,
  onNavigate,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CampaignFormState>(() => createDefaultForm(shops));
  const [formError, setFormError] = useState('');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const { showToast } = useToast();

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const selectedShop = shops.find((s) => s.id === form.shopId);
    setUploadingBanner(true);
    try {
      const res = await uploadMediaFile(file, 'campaigns', selectedShop?.slug || 'campaigns');
      setForm((prev) => ({ ...prev, imageUrl: res.url }));
      showToast({ title: 'Campaign banner uploaded', variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not upload banner image.';
      setFormError(msg);
      showToast({ title: 'Banner upload failed', description: msg, variant: 'error' });
    } finally {
      setUploadingBanner(false);
    }
  };

  const sortedCampaigns = useMemo(
    () => [...campaigns].sort((a, b) => a.sortOrder - b.sortOrder),
    [campaigns]
  );

  const summary = useMemo(
    () => computeCampaignBillingSummary(campaigns),
    [campaigns]
  );

  const openCreate = () => {
    setForm(createDefaultForm(shops));
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (c: Campaign) => {
    setForm({
      id: c.id,
      shopId: c.shopId,
      title: c.title,
      subtitle: c.subtitle,
      label: c.label,
      ctaText: c.ctaText,
      accentColor: c.accentColor,
      imageUrl: c.imageUrl || '',
      billingType: c.billingType,
      amountCharged: c.amountCharged,
      paymentStatus: c.paymentStatus,
      durationDays: c.durationDays,
      startDate: c.startDate,
      endDate: c.endDate,
      isActive: c.isActive,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleShopChange = (shopId: string) => {
    const selected = shops.find((s) => s.id === shopId);
    setForm((prev) => ({
      ...prev,
      shopId,
      ctaText: prev.id ? prev.ctaText : selected ? `Visit ${selected.name}` : 'Visit Store',
      accentColor: selected?.themeColor || prev.accentColor,
      imageUrl: selected?.heroImageUrl || prev.imageUrl,
    }));
  };

  const handleBillingTypeChange = (billingType: CampaignBillingType) => {
    setForm((prev) => ({
      ...prev,
      billingType,
      amountCharged: billingType === 'subscription' ? 0 : prev.amountCharged || 1499,
      paymentStatus: billingType === 'subscription' ? 'included' : 'pending',
    }));
  };

  const handleDurationChange = (days: number) => {
    const safeDays = Math.max(1, Number(days) || 1);
    setForm((prev) => ({
      ...prev,
      durationDays: safeDays,
      endDate: addDays(prev.startDate, safeDays),
    }));
  };

  const handleStartDateChange = (startDate: string) => {
    setForm((prev) => ({
      ...prev,
      startDate,
      endDate: addDays(startDate, prev.durationDays),
    }));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sortedCampaigns.length) return;
    const current = sortedCampaigns[index];
    const neighbor = sortedCampaigns[targetIdx];
    onUpdateCampaign({ ...current, sortOrder: neighbor.sortOrder });
    onUpdateCampaign({ ...neighbor, sortOrder: current.sortOrder });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const shop = shops.find((s) => s.id === form.shopId);
    if (!shop) {
      setFormError('Please select a shop to promote.');
      return;
    }
    if (!form.title.trim()) {
      setFormError('Campaign headline is required.');
      return;
    }
    if (form.endDate < form.startDate) {
      setFormError('End date must be on or after the start date.');
      return;
    }

    const amount = form.billingType === 'subscription' ? 0 : Math.max(0, Number(form.amountCharged) || 0);
    const payStatus: CampaignPaymentStatus =
      form.billingType === 'subscription' ? 'included' : form.paymentStatus;

    if (form.id) {
      const existing = campaigns.find((c) => c.id === form.id);
      if (!existing) return;
      onUpdateCampaign({
        ...existing,
        shopId: shop.id,
        shopSlug: shop.slug,
        shopName: shop.name,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        label: form.label.trim() || 'Featured',
        ctaText: form.ctaText.trim() || `Visit ${shop.name}`,
        accentColor: form.accentColor || shop.themeColor,
        imageUrl: form.imageUrl.trim() || undefined,
        billingType: form.billingType,
        amountCharged: amount,
        paymentStatus: payStatus,
        durationDays: Math.max(1, Number(form.durationDays) || 14),
        startDate: form.startDate,
        endDate: form.endDate,
        isActive: form.isActive,
      });
    } else {
      const maxOrder = campaigns.reduce((max, c) => Math.max(max, c.sortOrder), -1);
      onAddCampaign({
        id: `camp-${Date.now()}`,
        shopId: shop.id,
        shopSlug: shop.slug,
        shopName: shop.name,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        label: form.label.trim() || 'Featured',
        ctaText: form.ctaText.trim() || `Visit ${shop.name}`,
        accentColor: form.accentColor || shop.themeColor,
        imageUrl: form.imageUrl.trim() || undefined,
        billingType: form.billingType,
        amountCharged: amount,
        paymentStatus: payStatus,
        durationDays: Math.max(1, Number(form.durationDays) || 14),
        startDate: form.startDate,
        endDate: form.endDate,
        isActive: form.isActive,
        sortOrder: maxOrder + 1,
        createdAt: new Date().toISOString(),
      });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PromotionsManagerSection
        scope="platform"
        shops={shops}
        products={products}
        heading="Dynamic Platform Banners, Ads & Offers"
        subheading="Pick a Store, Product, Category, Promo Code, or Refer & Earn — CTA buttons and links are generated automatically and update live."
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">
            Homepage Campaign Banners
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Run clickable slider banners for shops — bill one-off fees or include as a subscription perk.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          New Campaign
        </button>
      </div>

      {/* Campaign Revenue & Status KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Active Banners</div>
          <div className="mt-1 text-2xl font-bold text-[#0C831F] tabular-nums">
            {summary.activeCount} / {summary.totalCount}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Collected Ad Revenue</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.collectedRevenue)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pending Invoices</div>
          <div className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {formatINR(summary.pendingRevenue)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Subscription Perks</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.subscriptionCount}
          </div>
        </div>
      </div>

      {/* Campaign Directory — Mobile Cards + Desktop Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="md:hidden divide-y divide-slate-100">
          {sortedCampaigns.length === 0 ? (
            <div className="py-10 px-4 text-center">
              <Megaphone className="w-8 h-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
              <div className="text-sm font-semibold text-slate-800">
                No campaigns configured yet
              </div>
              <p className="text-xs text-slate-500 mt-1">
                The homepage currently shows a &ldquo;Promote Your Shop&rdquo; placeholder card until you add a banner.
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Create First Campaign
              </button>
            </div>
          ) : (
            sortedCampaigns.map((c, idx) => (
              <div key={c.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="w-2 h-10 rounded-full shrink-0 mt-0.5"
                      style={{ backgroundColor: c.accentColor }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {idx + 1}. {c.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {c.shopName} · <span className="font-mono">/{c.shopSlug}</span>
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      c.isActive ? 'text-[#0C831F]' : 'text-amber-700'
                    }`}
                  >
                    {c.isActive ? 'Live' : 'Paused'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-2">
                  <div>
                    <span className="font-semibold text-slate-800">
                      {c.billingType === 'subscription' ? 'Subscription Perk' : 'Paid Banner'}
                    </span>
                    <span className="mx-1 text-slate-300">·</span>
                    <span className="font-mono font-bold text-slate-900">
                      {c.billingType === 'subscription' ? 'Included' : formatINR(c.amountCharged)}
                    </span>
                  </div>
                  <div className="font-mono text-slate-500">
                    {c.startDate} → {c.endDate}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      aria-label={`Move ${c.title} up`}
                      className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedCampaigns.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      aria-label={`Move ${c.title} down`}
                      className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'storefront', shopSlug: c.shopSlug })}
                      aria-label={`Preview ${c.shopName} storefront`}
                      className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      aria-label={`Edit campaign ${c.title}`}
                      className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateCampaign({ ...c, isActive: !c.isActive })}
                      aria-label={`${c.isActive ? 'Pause' : 'Activate'} campaign ${c.title}`}
                      className={`p-1.5 rounded-md border cursor-pointer ${
                        c.isActive
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {c.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCampaign(c.id)}
                      aria-label={`Delete campaign ${c.title}`}
                      className="p-1.5 rounded-md border border-red-200 bg-red-50 text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Campaign &amp; Shop Link</th>
                <th className="py-3 px-4">Billing Model</th>
                <th className="py-3 px-4 text-right">Fee</th>
                <th className="py-3 px-4">Schedule</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <Megaphone className="w-8 h-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
                    <div className="text-sm font-semibold text-slate-800">
                      No campaigns configured yet
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      The homepage currently shows a &ldquo;Promote Your Shop&rdquo; placeholder card until you add a banner.
                    </p>
                    <button
                      type="button"
                      onClick={openCreate}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      Create First Campaign
                    </button>
                  </td>
                </tr>
              ) : (
                sortedCampaigns.map((c, idx) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-xs text-slate-500 w-4 tabular-nums">
                          {idx + 1}
                        </span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMove(idx, -1)}
                          aria-label={`Move ${c.title} up`}
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedCampaigns.length - 1}
                          onClick={() => handleMove(idx, 1)}
                          aria-label={`Move ${c.title} down`}
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3 min-w-[220px]">
                        <span
                          className="w-2.5 h-9 rounded-full shrink-0"
                          style={{ backgroundColor: c.accentColor }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate max-w-[260px]">
                            {c.title}
                          </div>
                          <div className="text-xs text-slate-500">
                            {c.shopName} · <span className="font-mono">/{c.shopSlug}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                      <span className="font-semibold text-slate-800 capitalize">
                        {c.billingType === 'subscription' ? 'Subscription Perk' : 'Paid Banner'}
                      </span>
                      <div className="text-slate-500 capitalize">
                        {c.paymentStatus === 'included'
                          ? 'Included in plan'
                          : c.paymentStatus === 'paid'
                            ? 'Paid'
                            : 'Payment pending'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 font-semibold whitespace-nowrap">
                      {c.billingType === 'subscription' ? 'Included' : formatINR(c.amountCharged)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 font-mono tabular-nums">
                      <div>{c.startDate}</div>
                      <div className="text-slate-400">to {c.endDate} ({c.durationDays}d)</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          c.isActive ? 'text-[#0C831F]' : 'text-amber-700'
                        }`}
                      >
                        {c.isActive ? 'Live' : 'Paused'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate({ view: 'storefront', shopSlug: c.shopSlug })}
                          aria-label={`Preview ${c.shopName} storefront`}
                          className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit campaign ${c.title}`}
                          className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateCampaign({ ...c, isActive: !c.isActive })}
                          aria-label={`${c.isActive ? 'Pause' : 'Activate'} campaign ${c.title}`}
                          className={`p-1.5 rounded-md border cursor-pointer ${
                            c.isActive
                              ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          {c.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCampaign(c.id)}
                          aria-label={`Delete campaign ${c.title}`}
                          className="p-1.5 rounded-md border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Campaign Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="campaign-modal-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <h3 id="campaign-modal-title" className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Campaign Banner' : 'Create Homepage Campaign'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close campaign modal"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="camp-shop" className="block text-xs font-semibold text-slate-700 mb-1">
                    Linked Shop *
                  </label>
                  <SearchableSelect
                    id="camp-shop"
                    options={shops.map((s) => ({
                      value: s.id,
                      label: s.name,
                      subtitle: `/${s.slug}`,
                      keywords: [s.phoneWhatsApp || '', s.ownerEmail || '', s.id],
                    }))}
                    value={form.shopId}
                    onChange={(val) => handleShopChange(val)}
                    placeholder="Select store..."
                    searchPlaceholder="Search store by name, phone, or ID..."
                    emptyText="No stores found"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="camp-label" className="block text-xs font-semibold text-slate-700 mb-1">
                    Banner Tagline Label
                  </label>
                  <input
                    id="camp-label"
                    type="text"
                    value={form.label}
                    onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                    placeholder="Featured Campaign"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="camp-title" className="block text-xs font-semibold text-slate-700 mb-1">
                  Banner Headline *
                </label>
                <input
                  id="camp-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Weekend Biryani Festival — Flat 20% Off"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div>
                <label htmlFor="camp-sub" className="block text-xs font-semibold text-slate-700 mb-1">
                  Description Copy
                </label>
                <textarea
                  id="camp-sub"
                  rows={2}
                  value={form.subtitle}
                  onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
                  placeholder="Short message shown under the headline..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="camp-cta" className="block text-xs font-semibold text-slate-700 mb-1">
                    Button Text
                  </label>
                  <input
                    id="camp-cta"
                    type="text"
                    value={form.ctaText}
                    onChange={(e) => setForm((p) => ({ ...p, ctaText: e.target.value }))}
                    placeholder="Visit Store"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label htmlFor="camp-color" className="block text-xs font-semibold text-slate-700 mb-1">
                    Accent Color
                  </label>
                  <input
                    id="camp-color"
                    type="color"
                    value={form.accentColor}
                    onChange={(e) => setForm((p) => ({ ...p, accentColor: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 px-1 py-1 bg-white cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="camp-img" className="block text-xs font-semibold text-slate-700">
                    Banner Image URL (optional — uses gradient if blank)
                  </label>
                  {isSupabaseConfigured && (
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0C831F] hover:underline cursor-pointer">
                      {uploadingBanner ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload className="w-3 h-3" aria-hidden="true" />
                          Upload Banner
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingBanner}
                        onChange={handleBannerUpload}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
                <input
                  id="camp-img"
                  type="text"
                  value={form.imageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  placeholder={
                    isSupabaseConfigured
                      ? 'Upload above or paste banner image URL...'
                      : '/src/assets/images/hero_sharma_kirana_1797788368272.jpg'
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              {/* Billing Section */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="text-xs font-bold text-slate-800">Monetization &amp; Billing</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="camp-billing" className="block text-xs font-semibold text-slate-700 mb-1">
                      Billing Type
                    </label>
                    <select
                      id="camp-billing"
                      value={form.billingType}
                      onChange={(e) => handleBillingTypeChange(e.target.value as CampaignBillingType)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                    >
                      <option value="paid">Paid One-Off Fee</option>
                      <option value="subscription">Included in Subscription</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="camp-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                      Amount Charged (₹)
                    </label>
                    <input
                      id="camp-amount"
                      type="number"
                      min={0}
                      disabled={form.billingType === 'subscription'}
                      value={form.amountCharged}
                      onChange={(e) => setForm((p) => ({ ...p, amountCharged: Number(e.target.value) }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums disabled:bg-slate-100 focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>

                  <div>
                    <label htmlFor="camp-pay-status" className="block text-xs font-semibold text-slate-700 mb-1">
                      Payment Status
                    </label>
                    <select
                      id="camp-pay-status"
                      disabled={form.billingType === 'subscription'}
                      value={form.paymentStatus}
                      onChange={(e) => setForm((p) => ({ ...p, paymentStatus: e.target.value as CampaignPaymentStatus }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:border-[#FF6B00]"
                    >
                      <option value="paid">Paid</option>
                      <option value="pending">Pending</option>
                      <option value="included">Included</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="camp-days" className="block text-xs font-semibold text-slate-700 mb-1">
                      Duration (days)
                    </label>
                    <input
                      id="camp-days"
                      type="number"
                      min={1}
                      max={365}
                      value={form.durationDays}
                      onChange={(e) => handleDurationChange(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label htmlFor="camp-start" className="block text-xs font-semibold text-slate-700 mb-1">
                      Start Date
                    </label>
                    <input
                      id="camp-start"
                      type="date"
                      value={form.startDate}
                      onChange={(e) => handleStartDateChange(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label htmlFor="camp-end" className="block text-xs font-semibold text-slate-700 mb-1">
                      End Date
                    </label>
                    <input
                      id="camp-end"
                      type="date"
                      value={form.endDate}
                      onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="w-4 h-4 accent-[#FF6B00]"
                  />
                  Show live on homepage banner slider
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF6B00] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
                >
                  {form.id ? 'Save Campaign' : 'Publish Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
