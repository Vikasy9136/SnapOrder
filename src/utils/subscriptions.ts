import type {
  BillingCycle,
  OrderPaymentStatus,
  SubscriptionPlanRecord,
  SubscriptionPayment,
  Shop,
} from '../types';

export function isOrderPaymentPaid(status?: OrderPaymentStatus): boolean {
  return status === 'paid' || status === 'verified';
}

/**
 * Strips spaces/dashes and validates a 12-digit UPI UTR / Reference Number.
 * When `options.required` is true (checkout UPI flow), empty input returns invalid.
 */
export function validateUtrNumber(
  raw: string,
  options?: { required?: boolean }
): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const cleaned = raw.trim().replace(/[\s-]+/g, '');
  if (!cleaned) {
    if (options?.required) {
      return {
        valid: false,
        normalized: '',
        error: 'Please enter the valid 12-digit UTR number from your UPI app',
      };
    }
    return { valid: true, normalized: '' };
  }
  if (!/^\d{12}$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: options?.required
        ? 'Please enter the valid 12-digit UTR number from your UPI app'
        : 'UTR / Reference Number must be exactly 12 digits.',
    };
  }
  return { valid: true, normalized: cleaned };
}

export function getPaymentStatusMeta(status?: OrderPaymentStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'paid':
    case 'verified':
      return {
        label: 'Payment Verified',
        className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'pending_verification':
      return {
        label: 'Pending Verification',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'rejected':
    case 'failed' as OrderPaymentStatus:
      return {
        label: 'Payment Failed / Rejected',
        className: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'cod_pending':
    default:
      return {
        label: 'COD Pending',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

export function getRemainingPlanDays(expiresAtIso?: string, now: Date = new Date()): number | null {
  if (!expiresAtIso) return null;
  const expiry = new Date(expiresAtIso);
  if (Number.isNaN(expiry.getTime())) return null;
  const diffMs = expiry.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

export function isPlanExpired(expiresAtIso?: string, now: Date = new Date()): boolean {
  if (!expiresAtIso) return false;
  const expiry = new Date(expiresAtIso);
  if (Number.isNaN(expiry.getTime())) return false;
  return expiry.getTime() < now.getTime();
}

export function addDaysIso(days: number, from: Date = new Date()): string {
  const base = new Date(from);
  base.setDate(base.getDate() + Math.max(1, Math.floor(days)));
  return base.toISOString();
}

export function formatBillingCycle(cycle: BillingCycle): string {
  if (cycle === 'trial') return 'Free Trial';
  if (cycle === 'yearly') return 'per year';
  return 'per month';
}

export function resolveDefaultTrialPlan(
  plans: SubscriptionPlanRecord[]
): SubscriptionPlanRecord | undefined {
  const sorted = [...plans].filter((p) => p.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    sorted.find((p) => p.billingCycle === 'trial') ||
    sorted.find((p) => p.priceInr <= 0) ||
    plans.find((p) => p.billingCycle === 'trial' || p.priceInr <= 0)
  );
}

export function isPlanCurrentlyActive(
  shop: Shop,
  plan: SubscriptionPlanRecord
): boolean {
  const isTrialPlan = plan.billingCycle === 'trial' || plan.priceInr <= 0;
  if (shop.plan === 'trial') {
    if (!isTrialPlan) return false;
    return !shop.planId || shop.planId === plan.id || plan.billingCycle === 'trial';
  }
  if (isTrialPlan) return false;
  if (shop.planId) return shop.planId === plan.id;
  return shop.plan === plan.billingCycle;
}

export function findShopPlan(
  shop: Shop,
  plans: SubscriptionPlanRecord[]
): SubscriptionPlanRecord | undefined {
  if (shop.plan === 'trial') {
    const trialById = shop.planId
      ? plans.find((p) => p.id === shop.planId && (p.billingCycle === 'trial' || p.priceInr <= 0))
      : undefined;
    if (trialById) return trialById;
    return resolveDefaultTrialPlan(plans);
  }
  if (shop.planId) {
    const byId = plans.find((p) => p.id === shop.planId);
    if (byId) return byId;
  }
  const byCycle = plans.find((p) => p.billingCycle === shop.plan && p.isActive);
  if (byCycle) return byCycle;
  return plans.find((p) => p.billingCycle === shop.plan);
}

export function computeSubscriptionRevenueSummary(payments: SubscriptionPayment[]) {
  const paid = payments.filter((p) => p.status === 'paid' || p.status === 'simulated');
  const totalCollected = paid.reduce((sum, p) => sum + p.amountInr, 0);
  const simulatedCount = payments.filter((p) => p.status === 'simulated').length;
  const liveCount = payments.filter((p) => p.status === 'paid').length;
  const pendingCount = payments.filter((p) => p.status === 'pending').length;
  return {
    totalCollected: Math.round(totalCollected),
    paidCount: paid.length,
    liveCount,
    simulatedCount,
    pendingCount,
  };
}

export type PricingBillingCycle = 'monthly' | 'yearly';

export const YEARLY_DISCOUNT_PERCENT = 20;

export interface PlanPricingDisplay {
  isTrial: boolean;
  displayPriceInr: number;
  periodLabel: string;
  originalPriceInr?: number;
  savingsInr?: number;
  savingsLabel?: string;
  billingNote: string;
  chargeAmountInr: number;
  durationDays: number;
  effectiveCycle: BillingCycle;
}

/**
 * Computes consistent dynamic ₹ pricing for any Super Admin plan record under the
 * Landing Page / Owner Dashboard Monthly vs Yearly (Save 20%) billing toggle.
 */
export function computePricingDisplay(
  plan: SubscriptionPlanRecord,
  selectedBilling: PricingBillingCycle
): PlanPricingDisplay {
  const isTrial = plan.billingCycle === 'trial' || plan.priceInr <= 0;
  if (isTrial) {
    const trialDays = Math.max(1, plan.durationDays || 14);
    return {
      isTrial: true,
      displayPriceInr: 0,
      periodLabel: `/ ${trialDays} days`,
      billingNote: `${trialDays}-Day Free Trial · No card required`,
      chargeAmountInr: 0,
      durationDays: trialDays,
      effectiveCycle: 'trial',
    };
  }

  if (plan.billingCycle === 'yearly') {
    const annualPrice = Math.round(plan.priceInr);
    const equivMonthly = Math.round(annualPrice / 12);
    const unDiscountedAnnual = Math.round(annualPrice / (1 - YEARLY_DISCOUNT_PERCENT / 100));
    const savings = Math.max(0, unDiscountedAnnual - annualPrice);
    if (selectedBilling === 'yearly') {
      return {
        isTrial: false,
        displayPriceInr: annualPrice,
        periodLabel: '/yr',
        originalPriceInr: savings > 0 ? unDiscountedAnnual : undefined,
        savingsInr: savings > 0 ? savings : undefined,
        savingsLabel: savings > 0 ? `Save ${YEARLY_DISCOUNT_PERCENT}%` : undefined,
        billingNote: `₹${equivMonthly.toLocaleString('en-IN')}/mo billed annually`,
        chargeAmountInr: annualPrice,
        durationDays: Math.max(365, plan.durationDays || 365),
        effectiveCycle: 'yearly',
      };
    }
    return {
      isTrial: false,
      displayPriceInr: equivMonthly,
      periodLabel: '/mo',
      billingNote: `Billed annually at ₹${annualPrice.toLocaleString('en-IN')}/yr`,
      chargeAmountInr: annualPrice,
      durationDays: Math.max(365, plan.durationDays || 365),
      effectiveCycle: 'yearly',
    };
  }

  // Monthly base plan
  const monthlyPrice = Math.round(plan.priceInr);
  if (selectedBilling === 'yearly') {
    const fullYearPrice = monthlyPrice * 12;
    const discountedYearPrice = Math.round(fullYearPrice * (1 - YEARLY_DISCOUNT_PERCENT / 100));
    const savings = fullYearPrice - discountedYearPrice;
    const effectiveMonthly = Math.round(discountedYearPrice / 12);
    return {
      isTrial: false,
      displayPriceInr: discountedYearPrice,
      periodLabel: '/yr',
      originalPriceInr: fullYearPrice,
      savingsInr: savings,
      savingsLabel: `Save ${YEARLY_DISCOUNT_PERCENT}%`,
      billingNote: `₹${effectiveMonthly.toLocaleString('en-IN')}/mo · Save ₹${savings.toLocaleString('en-IN')}/yr`,
      chargeAmountInr: discountedYearPrice,
      durationDays: 365,
      effectiveCycle: 'yearly',
    };
  }

  return {
    isTrial: false,
    displayPriceInr: monthlyPrice,
    periodLabel: '/mo',
    billingNote: 'Billed monthly · Cancel anytime',
    chargeAmountInr: monthlyPrice,
    durationDays: Math.max(1, plan.durationDays || 30),
    effectiveCycle: 'monthly',
  };
}

/**
 * Returns an adjusted plan snapshot reflecting the selected Monthly or Yearly billing toggle
 * for Razorpay checkout and invoice records.
 */
export function buildEffectiveBillingPlan(
  plan: SubscriptionPlanRecord,
  selectedBilling: PricingBillingCycle
): SubscriptionPlanRecord {
  const display = computePricingDisplay(plan, selectedBilling);
  if (display.isTrial) return plan;
  return {
    ...plan,
    name:
      display.effectiveCycle === 'yearly' && plan.billingCycle !== 'yearly'
        ? `${plan.name} (Yearly)`
        : plan.name,
    priceInr: display.chargeAmountInr,
    billingCycle: display.effectiveCycle,
    durationDays: display.durationDays,
  };
}

export interface TrialStatus {
  isTrial: boolean;
  expired: boolean;
  daysLeft: number;
  totalTrialDays: number;
  progressPercent: number;
  label: string;
}

export function computeTrialStatus(
  shop: Shop,
  totalTrialDays = 14,
  now: Date = new Date()
): TrialStatus {
  const isTrial = shop.plan === 'trial';
  const expired = isPlanExpired(shop.planExpiresAt, now);
  const rawRemaining = getRemainingPlanDays(shop.planExpiresAt, now);
  const daysLeft = rawRemaining ?? (isTrial ? totalTrialDays : 0);
  const clampedDays = Math.min(totalTrialDays, Math.max(0, daysLeft));
  const progressPercent = isTrial
    ? Math.min(100, Math.max(0, Math.round((clampedDays / totalTrialDays) * 100)))
    : 100;

  let label = 'Active subscription';
  if (isTrial) {
    if (expired) {
      label = 'Free Trial Ended';
    } else if (daysLeft === 1) {
      label = '1 day left in Free Trial';
    } else {
      label = `${daysLeft} days left in Free Trial`;
    }
  } else if (expired) {
    label = 'Plan Expired';
  } else if (rawRemaining !== null) {
    label = `${rawRemaining} ${rawRemaining === 1 ? 'day' : 'days'} remaining`;
  }

  return {
    isTrial,
    expired,
    daysLeft,
    totalTrialDays,
    progressPercent,
    label,
  };
}

