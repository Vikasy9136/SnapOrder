import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CreditCard,
  Loader2,
  Receipt,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type {
  Shop,
  SubscriptionPayment,
  SubscriptionPlanRecord,
} from '../../types';
import { formatINR } from '../../utils/commerce';
import {
  addDaysIso,
  buildEffectiveBillingPlan,
  computePricingDisplay,
  computeTrialStatus,
  findShopPlan,
  formatBillingCycle,
  isPlanCurrentlyActive,
  isPlanExpired,
  type PricingBillingCycle,
} from '../../utils/subscriptions';
import { useToast } from '../Toast';

interface SubscriptionTabProps {
  shop: Shop;
  plans: SubscriptionPlanRecord[];
  payments: SubscriptionPayment[];
  highlightedPlanId?: string;
  initialBillingCycle?: PricingBillingCycle;
  onCompleteSubscription: (
    shopId: string,
    plan: SubscriptionPlanRecord,
    payment: SubscriptionPayment
  ) => void;
}

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export const SubscriptionTab: React.FC<SubscriptionTabProps> = ({
  shop,
  plans,
  payments,
  highlightedPlanId,
  initialBillingCycle,
  onCompleteSubscription,
}) => {
  const { showToast } = useToast();
  const [processingPlanId, setProcessingPlanId] = useState<string | null>(null);
  const [sandboxPlan, setSandboxPlan] = useState<SubscriptionPlanRecord | null>(null);
  const [billingCycle, setBillingCycle] = useState<PricingBillingCycle>(
    initialBillingCycle ||
      (shop.billingCycle === 'yearly' || shop.plan === 'yearly' ? 'yearly' : 'monthly')
  );

  useEffect(() => {
    if (initialBillingCycle) {
      setBillingCycle(initialBillingCycle);
    }
  }, [initialBillingCycle]);

  const razorpayKeyId = import.meta.env.VITE_RAZORPAY_KEY_ID?.trim() || '';
  const activePlans = useMemo(
    () => [...plans].filter((p) => p.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    [plans]
  );

  const currentPlan = useMemo(() => findShopPlan(shop, plans), [shop, plans]);
  const trialStatus = useMemo(() => computeTrialStatus(shop, 14), [shop]);
  const expired = trialStatus.expired;
  const expiringSoon = !expired && trialStatus.daysLeft > 0 && trialStatus.daysLeft <= 7;

  const shopInvoices = useMemo(
    () =>
      [...payments]
        .filter((p) => p.shopId === shop.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [payments, shop.id]
  );

  const buildPeriod = (plan: SubscriptionPlanRecord) => {
    const isUpgradingFromTrial =
      shop.plan === 'trial' && plan.billingCycle !== 'trial' && plan.priceInr > 0;
    const now = new Date();
    const baseDate =
      !isUpgradingFromTrial && shop.planExpiresAt && !isPlanExpired(shop.planExpiresAt)
        ? new Date(shop.planExpiresAt)
        : now;
    return {
      start: now.toISOString(),
      end: addDaysIso(plan.durationDays, baseDate),
    };
  };

  const completeSimulatedSandbox = (plan: SubscriptionPlanRecord) => {
    const period = buildPeriod(plan);
    const stamp = Date.now();
    const payment: SubscriptionPayment = {
      id: `subpay-${stamp}`,
      shopId: shop.id,
      shopName: shop.name,
      planId: plan.id,
      planName: plan.name,
      amountInr: plan.priceInr,
      status: 'simulated',
      provider: 'razorpay_sandbox',
      razorpayOrderId: `order_sim_${stamp.toString().slice(-8)}`,
      razorpayPaymentId: `pay_sim_${Math.random().toString(36).slice(2, 10)}`,
      periodStart: period.start,
      periodEnd: period.end,
      createdAt: period.start,
    };
    onCompleteSubscription(shop.id, plan, payment);
    setSandboxPlan(null);
    showToast({
      title: `${plan.name} activated (Sandbox)`,
      description: `Valid for ${plan.durationDays} days. Set VITE_RAZORPAY_KEY_ID for live billing.`,
      variant: 'success',
    });
  };

  const handlePayWithRazorpay = async (plan: SubscriptionPlanRecord) => {
    if (plan.priceInr <= 0) {
      const period = buildPeriod(plan);
      const payment: SubscriptionPayment = {
        id: `subpay-${Date.now()}`,
        shopId: shop.id,
        shopName: shop.name,
        planId: plan.id,
        planName: plan.name,
        amountInr: 0,
        status: 'paid',
        provider: 'manual',
        periodStart: period.start,
        periodEnd: period.end,
        createdAt: period.start,
      };
      onCompleteSubscription(shop.id, plan, payment);
      showToast({ title: `${plan.name} activated`, variant: 'success' });
      return;
    }

    // If VITE_RAZORPAY_KEY_ID is not configured or Supabase isn't ready for server-side verification,
    // open the safe simulated sandbox confirmation modal.
    if (!razorpayKeyId || !isSupabaseConfigured || !supabase) {
      setSandboxPlan(plan);
      return;
    }

    setProcessingPlanId(plan.id);
    try {
      const sdkLoaded = await loadRazorpayCheckoutScript();
      if (!sdkLoaded || !window.Razorpay) {
        setProcessingPlanId(null);
        setSandboxPlan(plan);
        return;
      }

      const { data: orderData, error: orderErr } = await supabase.functions.invoke(
        'razorpay-verify',
        {
          body: {
            action: 'create_order',
            shopId: shop.id,
            planId: plan.id,
          },
        }
      );

      if (orderErr || !orderData?.order?.id) {
        showToast({
          title: 'Live Razorpay unavailable',
          description: 'Switching to sandbox checkout preview so you can test the flow safely.',
          variant: 'info',
        });
        setProcessingPlanId(null);
        setSandboxPlan(plan);
        return;
      }

      const rz = new window.Razorpay({
        key: razorpayKeyId,
        amount: orderData.order.amount,
        currency: orderData.order.currency || 'INR',
        name: 'Duklo',
        description: `${plan.name} Subscription · ${shop.name}`,
        order_id: orderData.order.id,
        theme: { color: shop.themeColor || '#FF6B00' },
        handler: async (response: RazorpayHandlerResponse) => {
          try {
            const { data: verifyData, error: verifyErr } = await supabase!.functions.invoke(
              'razorpay-verify',
              {
                body: {
                  action: 'verify_payment',
                  shopId: shop.id,
                  planId: plan.id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                },
              }
            );
            if (verifyErr || !verifyData?.verified) {
              showToast({
                title: 'Payment verification failed',
                description: verifyErr?.message || 'Signature mismatch. Contact support.',
                variant: 'error',
              });
              return;
            }
            const period = buildPeriod(plan);
            onCompleteSubscription(shop.id, plan, {
              id: `subpay-${Date.now()}`,
              shopId: shop.id,
              shopName: shop.name,
              planId: plan.id,
              planName: plan.name,
              amountInr: plan.priceInr,
              status: 'paid',
              provider: 'razorpay',
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              periodStart: period.start,
              periodEnd: verifyData.planExpiresAt || period.end,
              createdAt: period.start,
            });
            showToast({
              title: 'Subscription renewed!',
              description: `${plan.name} verified and active.`,
              variant: 'success',
            });
          } finally {
            setProcessingPlanId(null);
          }
        },
        modal: {
          ondismiss: () => setProcessingPlanId(null),
        },
      });

      rz.on('payment.failed', (resp) => {
        setProcessingPlanId(null);
        showToast({
          title: 'Payment failed',
          description: resp.error?.description || 'Transaction was cancelled or declined.',
          variant: 'error',
        });
      });

      rz.open();
    } catch {
      setProcessingPlanId(null);
      setSandboxPlan(plan);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Subscription &amp; Billing</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage your Duklo store plan, renewal countdown, and payment invoices.
          </p>
        </div>
        {!razorpayKeyId && (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 self-start sm:self-auto">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Sandbox mode · live Razorpay key not set
          </div>
        )}
      </div>

      {/* Current Plan Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Current Plan
              </span>
              {shop.plan !== 'trial' && !expired && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 text-[11px] font-bold text-[#065F46]">
                  <ShieldCheck className="w-3 h-3 text-[#0C831F]" aria-hidden="true" />
                  Verified &amp; Active
                </span>
              )}
              {shop.plan === 'trial' && !expired && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] border border-[#FED7AA] px-2.5 py-0.5 text-[11px] font-bold text-[#9A3412]">
                  Free Trial
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h3 className="text-2xl font-bold text-slate-900 font-display">
                {currentPlan?.name || (shop.plan === 'trial' ? 'Free Trial' : shop.plan === 'yearly' ? 'Annual Storefront' : 'Monthly Growth')}
              </h3>
              <span className="font-mono text-sm font-semibold text-slate-600 tabular-nums">
                {currentPlan
                  ? (() => {
                      const activeCycle: PricingBillingCycle =
                        shop.billingCycle === 'yearly' || shop.plan === 'yearly'
                          ? 'yearly'
                          : 'monthly';
                      if (shop.plan === 'trial') {
                        return `${formatINR(currentPlan.priceInr)} ${formatBillingCycle(currentPlan.billingCycle)}`;
                      }
                      const cp = computePricingDisplay(currentPlan, activeCycle);
                      return `${formatINR(cp.displayPriceInr)} ${
                        activeCycle === 'yearly' ? 'per year' : 'per month'
                      }`;
                    })()
                  : ''}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Up to {currentPlan?.maxProducts ?? 100} catalog items
              {' · '}
              {currentPlan?.customThemesAllowed ? 'Custom themes unlocked' : 'Standard themes included'}
            </p>
          </div>

          <div
            className={`rounded-xl border px-4 py-3 flex items-center gap-3 shrink-0 min-w-[215px] ${
              expired
                ? 'bg-red-50 border-red-200 text-red-900'
                : expiringSoon
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
            }`}
          >
            {expired || expiringSoon ? (
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <CalendarClock className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold">{trialStatus.label}</div>
              <div className="text-[11px] font-mono tabular-nums opacity-85 mt-0.5">
                {shop.planExpiresAt
                  ? `${expired ? 'Ended' : 'Expires'} ${new Date(
                      shop.planExpiresAt
                    ).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}`
                  : 'No expiry date scheduled'}
              </div>
              {trialStatus.isTrial && (
                <div className="mt-2 h-1.5 w-full rounded-full bg-black/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      expired ? 'bg-red-600' : expiringSoon ? 'bg-amber-500' : 'bg-[#0C831F]'
                    }`}
                    style={{ width: `${trialStatus.progressPercent}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Available Dynamic Plans */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">Available Plans</h3>
          <div
            className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 p-1 self-start sm:self-auto"
            role="group"
            aria-label="Billing cycle"
          >
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              aria-pressed={billingCycle === 'monthly'}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              aria-pressed={billingCycle === 'yearly'}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                billingCycle === 'yearly'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Yearly</span>
              <span className="rounded-full bg-[#0C831F] text-white text-[10px] font-extrabold px-1.5 py-0.5">
                -20%
              </span>
            </button>
          </div>
        </div>

        {activePlans.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            No active subscription plans are currently published by the administrator.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {activePlans.map((plan) => {
              const isCurrent = isPlanCurrentlyActive(shop, plan);
              const isHighlighted = !isCurrent && highlightedPlanId === plan.id;
              const isBusy = processingPlanId === plan.id;
              const pricing = computePricingDisplay(plan, billingCycle);
              const effectivePlan = buildEffectiveBillingPlan(plan, billingCycle);
              const isTrialDisabled = pricing.isTrial && shop.plan !== 'trial';
              return (
                <article
                  key={plan.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-5 ${
                    isCurrent
                      ? 'border-[#0C831F] ring-1 ring-[#0C831F]/20'
                      : isHighlighted
                        ? 'border-[#FF6B00] ring-2 ring-[#FF6B00]/25 bg-[#FFFBF7]'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-slate-900">{plan.name}</h4>
                        <p className="text-xs text-slate-500 mt-0.5">{plan.description}</p>
                      </div>
                      {isCurrent && (
                        <span className="text-[11px] font-bold text-[#0C831F] bg-[#ECFDF5] border border-[#A7F3D0] rounded-full px-2.5 py-0.5 shrink-0 whitespace-nowrap">
                          {pricing.isTrial ? 'Current Trial' : 'Verified & Active'}
                        </span>
                      )}
                      {isHighlighted && (
                        <span className="text-[11px] font-bold text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-full px-2.5 py-0.5 shrink-0 whitespace-nowrap">
                          Selected
                        </span>
                      )}
                    </div>

                    <div className="pt-1 space-y-1">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                          {formatINR(pricing.displayPriceInr)}
                        </span>
                        <span className="text-xs text-slate-500">{pricing.periodLabel}</span>
                        {pricing.originalPriceInr && (
                          <span className="text-[11px] font-mono text-slate-400 line-through tabular-nums">
                            {formatINR(pricing.originalPriceInr)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{pricing.billingNote}</div>
                    </div>

                    <ul className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
                      {plan.features.length > 0 ? (
                        plan.features.map((feat, idx) => (
                          <li key={`${plan.id}-f-${idx}`} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{feat}</span>
                          </li>
                        ))
                      ) : (
                        <>
                          <li className="flex items-center gap-2">
                            <Check className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                            <span>Up to {plan.maxProducts} products</span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                            <span>
                              {plan.customThemesAllowed
                                ? 'Custom theme & banner overrides'
                                : 'Ready-made category templates'}
                            </span>
                          </li>
                        </>
                      )}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy || isTrialDisabled || (pricing.isTrial && isCurrent)}
                    onClick={() => void handlePayWithRazorpay(effectivePlan)}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isTrialDisabled || (pricing.isTrial && isCurrent)
                        ? 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
                        : isCurrent
                          ? 'bg-slate-900 text-white hover:bg-slate-800 cursor-pointer disabled:opacity-60'
                          : 'bg-[#FF6B00] text-white hover:bg-[#E65A00] cursor-pointer disabled:opacity-60'
                    }`}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        Opening Checkout...
                      </>
                    ) : (
                      <>
                        {pricing.isTrial ? (
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {pricing.isTrial
                          ? isCurrent
                            ? 'Active Free Trial'
                            : 'Free Trial Used'
                          : isCurrent && !trialStatus.isTrial
                            ? 'Renew Plan'
                            : `Upgrade · ${formatINR(pricing.chargeAmountInr)}`}
                      </>
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Store Invoices */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">Invoice History</h3>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {shopInvoices.length} {shopInvoices.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {shopInvoices.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No subscription invoices recorded for {shop.name} yet.
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-100">
              {shopInvoices.map((inv) => (
                <div key={`m-${inv.id}`} className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{inv.planName}</div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {inv.razorpayPaymentId || inv.id}
                      </div>
                    </div>
                    <div className="text-right font-mono font-bold text-sm tabular-nums text-slate-900 shrink-0">
                      {formatINR(inv.amountInr)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {new Date(inv.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <span
                      className={`font-semibold capitalize ${
                        inv.status === 'paid'
                          ? 'text-[#0C831F]'
                          : inv.status === 'simulated'
                            ? 'text-amber-700'
                            : inv.status === 'failed'
                              ? 'text-red-700'
                              : 'text-slate-600'
                      }`}
                    >
                      {inv.status === 'simulated' ? 'Sandbox Paid' : inv.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Plan</th>
                    <th className="px-5 py-3">Reference</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shopInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {new Date(inv.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="px-5 py-3 font-semibold text-slate-900">{inv.planName}</td>
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {inv.razorpayPaymentId || inv.id}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <span
                          className={`font-semibold capitalize ${
                            inv.status === 'paid'
                              ? 'text-[#0C831F]'
                              : inv.status === 'simulated'
                                ? 'text-amber-700'
                                : inv.status === 'failed'
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                          }`}
                        >
                          {inv.status === 'simulated' ? 'Sandbox Paid' : inv.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatINR(inv.amountInr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Safe Simulated Sandbox Checkout Modal */}
      {sandboxPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Razorpay Sandbox Checkout"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Razorpay Sandbox Preview
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  Confirm {sandboxPlan.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSandboxPlan(null)}
                aria-label="Close sandbox checkout"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Store</span>
                <span className="font-semibold text-slate-900">{shop.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Duration</span>
                <span className="font-mono font-semibold text-slate-900">
                  +{sandboxPlan.durationDays} days
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Total (Simulated)</span>
                <span className="font-mono tabular-nums">{formatINR(sandboxPlan.priceInr)}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              No live Razorpay key is configured in this environment, so this action simulates a
              verified payment, marks the invoice as <span className="font-mono">simulated</span>,
              and extends your store&apos;s plan expiry. No real money is charged.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSandboxPlan(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => completeSimulatedSandbox(sandboxPlan)}
                className="rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
              >
                Complete Sandbox Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
