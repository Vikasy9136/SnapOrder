import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Download,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import { fetchCustomerOrdersInSupabase } from '../services/api';
import { useRealtimeOrdersByIds } from '../hooks/useRealtimeTable';
import {
  getOrderLiveBannerMeta,
  isOrderPaymentRejected,
  mergeRealtimeRecord,
} from '../utils/realtime';
import type { Order, PortalRoute, Shop, StoreReview } from '../types';
import { formatINR, normalizePhone } from '../utils/commerce';
import {
  getOrderStepperIndex,
  groupOrdersByGroupId,
  loadLastCustomerPhone,
  saveLastCustomerPhone,
  TRACKING_STEPS,
} from '../utils/splitOrders';
import { getPaymentStatusMeta, isOrderPaymentPaid, validateUtrNumber } from '../utils/subscriptions';
import { formatQueueCode } from '../utils/orderQueue';
import {
  buildOrderNotFoundMessage,
  isUuidString,
  matchesOrderLookup,
  normalizeOrderLookupQuery,
} from '../utils/orderLookup';
import { isTableOrder, formatTableBadgeLabel, resolveEnableTableOrdering } from '../utils/tableOrdering';
import { downloadOrderReceiptPdf, isOrderReceiptExpired } from '../utils/receiptPdf';
import { CallWaiterWidget } from './CallWaiterWidget';
import { AppearanceControls } from './AppearanceControls';
import { OrderReviewCard } from './StoreReviews';
import { SnapOrderLogo } from './SnapOrderLogo';
import { BrandFooterCredit } from './BrandFooterCredit';
import { RealtimeLiveBadge } from './RealtimeLiveBadge';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';

interface CustomerOrdersPageProps {
  shopSlug?: string;
  initialGroupOrderId?: string;
  initialPhone?: string;
  initialTableNumber?: string;
  shops: Shop[];
  localOrders: Order[];
  onSubmitOrderUtr: (orderId: string, utrNumber: string) => Promise<Order | void>;
  reviews?: StoreReview[];
  onSubmitReview?: (payload: {
    storeId: string;
    orderId: string;
    customerName: string;
    customerPhone: string;
    rating: number;
    comment: string;
    tags: string[];
  }) => Promise<{ review?: StoreReview; error?: string }>;
  onNavigate: (route: PortalRoute) => void;
}

const STEP_ICONS = [Clock, PackageCheck, Truck, CheckCircle2] as const;

export const CustomerOrdersPage: React.FC<CustomerOrdersPageProps> = ({
  shopSlug,
  initialGroupOrderId,
  initialPhone,
  initialTableNumber,
  shops,
  localOrders,
  onSubmitOrderUtr,
  reviews = [],
  onSubmitReview,
  onNavigate,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [phoneInput, setPhoneInput] = useState<string>(
    () => initialPhone || loadLastCustomerPhone() || ''
  );
  const [groupInput, setGroupInput] = useState<string>(() => initialGroupOrderId || '');
  const [activeFilterPhone, setActiveFilterPhone] = useState<string>(() =>
    normalizePhone(initialPhone || loadLastCustomerPhone() || '')
  );
  const [activeFilterGroup, setActiveFilterGroup] = useState<string>(
    () => normalizeOrderLookupQuery(initialGroupOrderId || '')
  );
  const [remoteOrders, setRemoteOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [hasSearched, setHasSearched] = useState(
    Boolean(
      normalizeOrderLookupQuery(initialGroupOrderId || '') ||
        normalizePhone(initialPhone || loadLastCustomerPhone() || '').length >= 10
    )
  );

  const [utrDrafts, setUtrDrafts] = useState<Record<string, string>>({});
  const [utrErrors, setUtrErrors] = useState<Record<string, string>>({});
  const [utrSubmitting, setUtrSubmitting] = useState<Record<string, boolean>>({});
  const [utrSaved, setUtrSaved] = useState<Record<string, boolean>>({});
  const [copiedUpiOrderId, setCopiedUpiOrderId] = useState<string | null>(null);

  const shopById = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const activeShop = useMemo(
    () => (shopSlug ? shops.find((s) => s.slug === shopSlug) : undefined),
    [shops, shopSlug]
  );

  const fetchOrders = useCallback(
    async (opts: { phone?: string; groupOrderId?: string }) => {
      const cleanPhone = opts.phone ? normalizePhone(opts.phone) : '';
      const cleanQuery = normalizeOrderLookupQuery(opts.groupOrderId || '');
      const hasValidQuery = isUuidString(cleanQuery) || cleanQuery.length >= 3;
      if (!isSupabaseConfigured || (!hasValidQuery && cleanPhone.length < 10)) return;
      setLoading(true);
      setLookupError('');
      try {
        const fetched = await fetchCustomerOrdersInSupabase({
          phone: cleanPhone.length >= 10 ? cleanPhone : undefined,
          query: cleanQuery || undefined,
        });
        setRemoteOrders(fetched);
      } catch (err) {
        console.error('[CUSTOMER_ORDER_TRACKING_ERROR]', err);
        setRemoteOrders([]);
        setLookupError(
          err instanceof Error ? err.message : 'Unable to fetch orders right now. Please try again.'
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const hasValidQuery = isUuidString(activeFilterGroup) || activeFilterGroup.length >= 3;
    if (hasValidQuery || activeFilterPhone.length >= 10) {
      void fetchOrders({ phone: activeFilterPhone, groupOrderId: activeFilterGroup });
    }
  }, [activeFilterGroup, activeFilterPhone, fetchOrders]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    const cleanQuery = normalizeOrderLookupQuery(groupInput);
    const cleanPhone = normalizePhone(phoneInput);
    const hasValidQuery = isUuidString(cleanQuery) || cleanQuery.length >= 3;

    if (cleanQuery && !hasValidQuery && cleanPhone.length < 10) {
      setLookupError(
        'Enter at least 3 characters of your Order ID (e.g., #SO-1024 or 1024) or a 10-digit mobile number.'
      );
      return;
    }

    if (!hasValidQuery && cleanPhone.length < 10) {
      setLookupError(
        'Enter your Order ID (e.g., #SO-1024 or 1024) or a 10-digit mobile number.'
      );
      return;
    }

    if (cleanPhone.length >= 10) {
      saveLastCustomerPhone(cleanPhone);
    }

    const isSameSearch =
      cleanQuery === activeFilterGroup && cleanPhone === activeFilterPhone;
    setActiveFilterGroup(cleanQuery);
    setActiveFilterPhone(cleanPhone);
    setHasSearched(true);

    if (isSameSearch) {
      void fetchOrders({ phone: cleanPhone, groupOrderId: cleanQuery });
    }
  };

  const mergedOrders = useMemo(() => {
    const cleanQuery = normalizeOrderLookupQuery(activeFilterGroup);
    const cleanPhone = activeFilterPhone;
    const hasFilter = Boolean(cleanQuery) || cleanPhone.length >= 10;

    const byId = new Map<string, Order>();
    // Only filter localOrders client-side; remoteOrders are already matched server-side by
    // lookup_order_by_code (which intentionally omits customer_phone for privacy).
    for (const o of localOrders) {
      if (!hasFilter || matchesOrderLookup(o, cleanQuery, cleanPhone)) {
        byId.set(o.id, o);
      }
    }
    for (const o of remoteOrders) {
      byId.set(o.id, o);
    }

    const all = Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return hasFilter ? all : all.slice(0, 20);
  }, [localOrders, remoteOrders, activeFilterGroup, activeFilterPhone]);

  const trackedOrderIds = useMemo(() => mergedOrders.map((o) => o.id), [mergedOrders]);

  const ordersLiveStatus = useRealtimeOrdersByIds(trackedOrderIds, {
    onOrderUpdate: (updated) => {
      setRemoteOrders((prev) => mergeRealtimeRecord(prev, 'UPDATE', updated));
      if (isOrderPaymentRejected(updated.paymentStatus)) {
        setUtrSaved((p) => ({ ...p, [updated.id]: false }));
      }
    },
    onOrderDelete: (deletedId) => {
      setRemoteOrders((prev) => mergeRealtimeRecord(prev, 'DELETE', null, deletedId));
    },
    onReconnect: () => {
      const hasValidQuery = isUuidString(activeFilterGroup) || activeFilterGroup.length >= 3;
      if (hasValidQuery || activeFilterPhone.length >= 10) {
        void fetchOrders({ phone: activeFilterPhone, groupOrderId: activeFilterGroup });
      }
    },
  });

  const groupedOrders = useMemo(() => groupOrdersByGroupId(mergedOrders), [mergedOrders]);

  const focusUtrInputForRetry = (order: Order) => {
    // Clear draft if retrying a rejected UTR so customer can immediately type the corrected one
    if (isOrderPaymentRejected(order.paymentStatus)) {
      setUtrDrafts((p) => ({ ...p, [order.id]: '' }));
    }
    setUtrSaved((p) => ({ ...p, [order.id]: false }));
    setUtrErrors((p) => ({ ...p, [order.id]: '' }));
    window.setTimeout(() => {
      const el = document.getElementById(`utr-retry-input-${order.id}`);
      if (el instanceof HTMLInputElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
    }, 40);
  };

  const handleSubmitUtr = async (order: Order) => {
    const raw = (utrDrafts[order.id] ?? order.utrNumber ?? '').trim();
    const check = validateUtrNumber(raw);
    if (!check.valid || !check.normalized) {
      setUtrErrors((p) => ({
        ...p,
        [order.id]: check.error || 'Enter a valid 12-digit UTR number.',
      }));
      return;
    }
    setUtrErrors((p) => ({ ...p, [order.id]: '' }));
    setUtrSubmitting((p) => ({ ...p, [order.id]: true }));
    try {
      await onSubmitOrderUtr(order.id, check.normalized);
      setUtrSaved((p) => ({ ...p, [order.id]: true }));
      setRemoteOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                utrNumber: check.normalized,
                paymentStatus: 'pending_verification',
                paymentRejectionNote: undefined,
              }
            : o
        )
      );
    } catch (err) {
      setUtrErrors((p) => ({
        ...p,
        [order.id]: err instanceof Error ? err.message : 'Could not save UTR right now.',
      }));
    } finally {
      setUtrSubmitting((p) => ({ ...p, [order.id]: false }));
    }
  };

  const handleCopyUpi = async (orderId: string, upiId: string) => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpiOrderId(orderId);
      window.setTimeout(() => setCopiedUpiOrderId(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFBF7] text-[#111827]">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() =>
                activeShop
                  ? onNavigate({ view: 'storefront', shopSlug: activeShop.slug })
                  : onNavigate({ view: 'landing' })
              }
              aria-label={activeShop ? `Back to ${activeShop.name}` : 'Back to home'}
              className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#111827] truncate">
                My Orders &amp; Live Tracking
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {activeShop ? activeShop.name : `${brandSettings.brandName} Marketplace`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <AppearanceControls compact />
            <RealtimeLiveBadge status={ordersLiveStatus} />
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="hidden sm:inline-flex items-center cursor-pointer shrink-0"
            >
              <SnapOrderLogo size="sm" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Lookup Card */}
        <section className="rounded-2xl border border-[#FED7AA] bg-white p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#111827]">
                Track Your Orders
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Look up split multi-store or single-store orders by mobile number or Group Order ID.
              </p>
            </div>
            {(activeFilterPhone.length >= 10 || activeFilterGroup) && isSupabaseConfigured && (
              <button
                type="button"
                onClick={() =>
                  void fetchOrders({ phone: activeFilterPhone, groupOrderId: activeFilterGroup })
                }
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
          </div>

          <form onSubmit={handleSearch} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label htmlFor="track-group" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Order ID / Group Order ID
              </label>
              <input
                id="track-group"
                type="text"
                value={groupInput}
                onChange={(e) => setGroupInput(e.target.value)}
                placeholder="#SO-1024 or 1024"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="track-phone" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mobile Number (optional)
              </label>
              <input
                id="track-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="9876543210"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div className="sm:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-70"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                {loading ? 'Searching...' : 'Find Orders'}
              </button>
            </div>
          </form>

          {lookupError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {lookupError}
            </div>
          )}
        </section>

        {/* Results */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#FF6B00]" />
            <span>Searching for your order...</span>
          </div>
        ) : lookupError && groupedOrders.length === 0 ? null : groupedOrders.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-10 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#FFF5EB] text-[#FF6B00] flex items-center justify-center">
              <Store className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-[#111827]">
              {hasSearched ? 'No matching orders found' : 'No recent orders on this device'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              {hasSearched
                ? buildOrderNotFoundMessage(groupInput.trim() || activeFilterGroup || phoneInput.trim())
                : 'Enter your Order ID (e.g., #SO-1024) or mobile number above to check live status, submit UPI UTR proofs, or download receipts.'}
            </p>
            <button
              type="button"
              onClick={() =>
                activeShop
                  ? onNavigate({ view: 'storefront', shopSlug: activeShop.slug })
                  : onNavigate({ view: 'landing' })
              }
              className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#FF6B00] hover:bg-[#E65A00] text-white px-5 py-2.5 text-xs font-bold cursor-pointer"
            >
              Browse Stores
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedOrders.map((group) => {
              const isMulti = group.orders.length >= 2 || Boolean(group.groupOrderId);
              const groupTotal = group.orders.reduce((sum, o) => sum + o.totalAmount, 0);
              const placedAt = new Date(group.createdAt);
              const formattedDate = Number.isNaN(placedAt.getTime())
                ? ''
                : placedAt.toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

              return (
                <section
                  key={group.groupKey}
                  className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                >
                  {/* Group Banner */}
                  <div className="px-4 sm:px-5 py-3.5 bg-[#FFF5EB] border-b border-[#FED7AA] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[#111827] font-mono">
                          {group.groupOrderId
                            ? `Group #${group.groupOrderId.replace(/^#/, '')}`
                            : `Order #${group.orders[0].orderCode}`}
                        </span>
                        {isMulti && (
                          <span className="inline-flex items-center rounded-full bg-white border border-[#FED7AA] px-2.5 py-0.5 text-[11px] font-bold text-[#C2410C]">
                            {group.orders.length} Store{group.orders.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                      {formattedDate && (
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          Placed {formattedDate}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                        Combined Total
                      </div>
                      <div className="text-base font-extrabold font-mono tabular-nums text-[#111827]">
                        {formatINR(groupTotal)}
                      </div>
                    </div>
                  </div>

                  {/* Per-store Sub-order Cards */}
                  <div className="divide-y divide-slate-200">
                    {group.orders.map((order) => {
                      const store = shopById.get(order.shopId);
                      const paymentMeta = getPaymentStatusMeta(order.paymentStatus);
                      const bannerMeta = getOrderLiveBannerMeta(order);
                      const isRejected = isOrderPaymentRejected(order.paymentStatus);
                      const stepIdx = getOrderStepperIndex(order.status);
                      const isCancelled = order.status === 'cancelled';
                      const canSubmitUtr =
                        order.paymentMethod === 'upi' && !isOrderPaymentPaid(order.paymentStatus);
                      const draftValue = utrDrafts[order.id] ?? order.utrNumber ?? '';
                      const bannerToneClass =
                        bannerMeta.tone === 'red'
                          ? 'bg-red-50 border-red-300 text-red-900'
                          : bannerMeta.tone === 'emerald'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : bannerMeta.tone === 'amber'
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : bannerMeta.tone === 'orange'
                                ? 'bg-[#FFF5EB] border-[#FED7AA] text-[#9A3412]'
                                : 'bg-slate-50 border-slate-200 text-slate-800';

                      return (
                        <article key={order.id} className="p-4 sm:p-5 space-y-4">
                          {/* Sub-order Header */}
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    store && onNavigate({ view: 'storefront', shopSlug: store.slug })
                                  }
                                  className="text-sm sm:text-base font-bold text-[#111827] hover:text-[#FF6B00] transition-colors cursor-pointer"
                                >
                                  {store?.name || 'Local Store'}
                                </button>
                                <span className="font-mono text-xs font-semibold text-slate-500">
                                  #{order.orderCode}
                                </span>
                                {isTableOrder(order) && (
                                  <span className="rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-2 py-0.5 text-[10px] font-bold text-[#C2410C]">
                                    {formatTableBadgeLabel(order.tableNumber || '')}
                                  </span>
                                )}
                                {order.queuePosition && (
                                  <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-mono font-bold text-[#111827]">
                                    {formatQueueCode(order.queuePosition)}
                                  </span>
                                )}
                                {order.estimatedWaitMins &&
                                  (order.status === 'new' || order.status === 'preparing') && (
                                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-[#065F46]">
                                      Est. ~{order.estimatedWaitMins} min
                                    </span>
                                  )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {order.items.length} item{order.items.length === 1 ? '' : 's'} ·{' '}
                                <span className="font-mono font-bold text-[#111827]">
                                  {formatINR(order.totalAmount)}
                                </span>
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-semibold ${paymentMeta.className}`}
                            >
                              {paymentMeta.label}
                            </span>
                          </div>

                          {/* Live Order / Payment Status Alert Banner */}
                          <div
                            role={bannerMeta.tone === 'red' ? 'alert' : 'status'}
                            aria-live="polite"
                            className={`rounded-xl border px-3.5 py-3 flex flex-wrap items-start justify-between gap-3 ${bannerToneClass}`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              {bannerMeta.tone === 'red' ? (
                                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                              ) : bannerMeta.tone === 'emerald' ? (
                                <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
                              ) : (
                                <Clock className="w-4 h-4 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs sm:text-sm font-bold leading-snug">
                                  {bannerMeta.title}
                                </div>
                                <p className="text-[11px] sm:text-xs opacity-90 mt-0.5 leading-relaxed">
                                  {bannerMeta.description}
                                </p>
                              </div>
                            </div>
                            {bannerMeta.showRetryUtr && (
                              <button
                                type="button"
                                onClick={() => focusUtrInputForRetry(order)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white px-3 py-2 text-xs font-bold shadow-xs shrink-0 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                                Retry / Re-submit UTR
                              </button>
                            )}
                          </div>

                          {/* 4-Step Live Status Stepper */}
                          {isCancelled ? (
                            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                              <XCircle className="w-4 h-4 shrink-0" />
                              Order Cancelled
                            </div>
                          ) : (
                            <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 sm:p-4">
                              <div className="grid grid-cols-4 gap-1 sm:gap-2">
                                {TRACKING_STEPS.map((st, idx) => {
                                  const Icon = STEP_ICONS[idx];
                                  const reached = stepIdx >= idx;
                                  const isCurrent = stepIdx === idx;
                                  return (
                                    <div key={st.status} className="relative flex flex-col items-center text-center">
                                      {idx > 0 && (
                                        <span
                                          aria-hidden="true"
                                          className={`absolute top-3.5 -left-1/2 w-full h-0.5 ${
                                            stepIdx >= idx ? 'bg-[#0C831F]' : 'bg-slate-200'
                                          }`}
                                        />
                                      )}
                                      <span
                                        className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center border text-xs transition-colors ${
                                          isCurrent
                                            ? 'bg-[#FF6B00] border-[#FF6B00] text-white shadow-xs'
                                            : reached
                                              ? 'bg-[#0C831F] border-[#0C831F] text-white'
                                              : 'bg-white border-slate-300 text-slate-400'
                                        }`}
                                      >
                                        <Icon className="w-3.5 h-3.5" />
                                      </span>
                                      <span
                                        className={`mt-1.5 text-[10px] sm:text-[11px] leading-tight font-semibold ${
                                          reached ? 'text-[#111827]' : 'text-slate-400'
                                        }`}
                                      >
                                        {st.label}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Itemized Breakdown */}
                          <ul className="space-y-1 text-xs text-slate-700">
                            {order.items.map((item, idx) => (
                              <li key={`${order.id}-${idx}`} className="flex justify-between gap-2">
                                <span className="truncate">
                                  {item.quantity}× {item.name}
                                  {item.variantLabel && !item.name.toLowerCase().includes(item.variantLabel.toLowerCase())
                                    ? ` (${item.variantLabel})`
                                    : ''}
                                </span>
                                <span className="font-mono tabular-nums text-slate-900 shrink-0">
                                  {formatINR(item.price * item.quantity)}
                                </span>
                              </li>
                            ))}
                            {order.deliveryFee > 0 && (
                              <li className="flex justify-between gap-2 text-slate-500 pt-1 border-t border-slate-100">
                                <span>Delivery fee</span>
                                <span className="font-mono tabular-nums">{formatINR(order.deliveryFee)}</span>
                              </li>
                            )}
                            {order.loyaltyDiscount > 0 && (
                              <li className="flex justify-between gap-2 text-[#0C831F] font-semibold">
                                <span>Loyalty discount</span>
                                <span className="font-mono tabular-nums">-{formatINR(order.loyaltyDiscount)}</span>
                              </li>
                            )}
                          </ul>

                          {/* UPI Proof Inline Update / Retry */}
                          {canSubmitUtr && (
                            <div
                              className={`rounded-xl border p-3 space-y-2 ${
                                isRejected
                                  ? 'border-red-300 bg-red-50/70'
                                  : 'border-slate-200 bg-slate-50'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className={`font-bold ${isRejected ? 'text-red-800' : 'text-slate-800'}`}>
                                  {isRejected ? 'Re-submit Corrected 12-digit UTR' : 'Direct UPI Payment Proof'}
                                </span>
                                {store?.upiId && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyUpi(order.id, store.upiId)}
                                    className="inline-flex items-center gap-1 font-mono text-slate-600 hover:text-[#FF6B00] cursor-pointer"
                                  >
                                    <span>{store.upiId}</span>
                                    {copiedUpiOrderId === order.id ? (
                                      <Check className="w-3 h-3 text-[#0C831F]" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  id={`utr-retry-input-${order.id}`}
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={12}
                                  value={draftValue}
                                  onChange={(e) => {
                                    const cleaned = e.target.value.replace(/\D/g, '').slice(0, 12);
                                    setUtrDrafts((p) => ({ ...p, [order.id]: cleaned }));
                                    if (utrErrors[order.id]) {
                                      setUtrErrors((p) => ({ ...p, [order.id]: '' }));
                                    }
                                    if (utrSaved[order.id]) {
                                      setUtrSaved((p) => ({ ...p, [order.id]: false }));
                                    }
                                  }}
                                  placeholder={
                                    isRejected
                                      ? 'Enter corrected 12-digit UTR'
                                      : 'Enter 12-digit UTR number'
                                  }
                                  aria-label={`12-digit UTR for order ${order.orderCode}`}
                                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                                />
                                <button
                                  type="button"
                                  disabled={utrSubmitting[order.id]}
                                  onClick={() => void handleSubmitUtr(order)}
                                  className={`rounded-lg px-4 py-2 text-xs font-bold text-white shrink-0 cursor-pointer disabled:opacity-60 ${
                                    isRejected
                                      ? 'bg-red-600 hover:bg-red-700'
                                      : 'bg-[#111827] hover:bg-slate-800'
                                  }`}
                                >
                                  {utrSubmitting[order.id]
                                    ? 'Saving...'
                                    : isRejected
                                      ? 'Re-submit UTR'
                                      : 'Submit Proof'}
                                </button>
                              </div>
                              {utrErrors[order.id] && (
                                <p className="text-[11px] font-medium text-red-600">
                                  {utrErrors[order.id]}
                                </p>
                              )}
                              {utrSaved[order.id] && (
                                <p className="text-[11px] font-semibold text-[#0C831F]">
                                  UTR proof saved. The store owner will verify shortly.
                                </p>
                              )}
                            </div>
                          )}

                          {isOrderPaymentPaid(order.paymentStatus) && order.utrNumber && (
                            <div className="text-[11px] text-[#0C831F] font-semibold">
                              Verified UPI · UTR <span className="font-mono">{order.utrNumber}</span>
                            </div>
                          )}

                          {/* Receipt PDF Download (with 30-day expiry handling) */}
                          {store && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {isOrderReceiptExpired(order) ? (
                                <>
                                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    PDF expired after 30 days
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => downloadOrderReceiptPdf(order, store)}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#111827] px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                                    Regenerate Receipt
                                  </button>
                                </>
                              ) : order.receiptUrl ? (
                                <a
                                  href={order.receiptUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#111827] px-3.5 py-2 text-xs font-bold transition-colors"
                                >
                                  <Download className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                                  Download Receipt PDF
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => downloadOrderReceiptPdf(order, store)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#111827] px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                                  Download Receipt PDF
                                </button>
                              )}
                            </div>
                          )}
                          {/* Verified Customer Review Card (Delivered / Served orders) */}
                          {order.status === 'delivered' && onSubmitReview && (
                            <div className="pt-2">
                              <OrderReviewCard
                                order={order}
                                existingReview={reviews.find((r) => r.orderId === order.id)}
                                onSubmitReview={onSubmitReview}
                              />
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>

      <footer className="max-w-4xl mx-auto px-4 py-6">
        <BrandFooterCredit />
      </footer>

      {(() => {
        const dineInOrder = mergedOrders.find((o) => isTableOrder(o));
        const targetShop = activeShop || (dineInOrder ? shopById.get(dineInOrder.shopId) : undefined);
        const tableNo = initialTableNumber || dineInOrder?.tableNumber || '';
        if (!targetShop || !resolveEnableTableOrdering(targetShop) || !tableNo) return null;
        return <CallWaiterWidget shop={targetShop} tableNumber={tableNo} />;
      })()}
    </div>
  );
};
