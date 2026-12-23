import type {
  BillingCycle,
  OrderPaymentStatus,
  SubscriptionPlanRecord,
  SubscriptionPayment,
  Shop,
} from '../types';

/**
 * Validates an optional 12-digit UPI UTR / Reference Number.
 * Empty string is allowed (optional field). If provided, must be exactly 12 digits.
 */
export function validateUtrNumber(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) {
    return { valid: true, normalized: '' };
  }
  if (!/^\d{12}$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'UTR / Reference Number must be exactly 12 digits.',
    };
  }
  return { valid: true, normalized: cleaned };
}

export function getPaymentStatusMeta(status?: OrderPaymentStatus): {
  label: string;
  className: string;
} {
  switch (status) {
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
      return {
        label: 'Payment Flagged',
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

export function findShopPlan(
  shop: Shop,
  plans: SubscriptionPlanRecord[]
): SubscriptionPlanRecord | undefined {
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
