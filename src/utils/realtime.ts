import type { Order, OrderPaymentStatus, OrderStatus } from '../types';

export type RealtimeStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface RealtimeBadgeMeta {
  label: string;
  dotClass: string;
  pillLightClass: string;
  pillDarkClass: string;
  pulse: boolean;
}

export function getRealtimeBadgeMeta(status: RealtimeStatus): RealtimeBadgeMeta {
  switch (status) {
    case 'live':
      return {
        label: 'Live',
        dotClass: 'bg-[#0C831F]',
        pillLightClass: 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]',
        pillDarkClass: 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200',
        pulse: true,
      };
    case 'reconnecting':
      return {
        label: 'Reconnecting',
        dotClass: 'bg-amber-500',
        pillLightClass: 'bg-amber-50 border-amber-200 text-amber-800',
        pillDarkClass: 'bg-amber-500/15 border-amber-400/30 text-amber-200',
        pulse: true,
      };
    case 'offline':
      return {
        label: 'Offline',
        dotClass: 'bg-slate-400',
        pillLightClass: 'bg-slate-100 border-slate-200 text-slate-600',
        pillDarkClass: 'bg-white/10 border-white/15 text-slate-300',
        pulse: false,
      };
    case 'connecting':
    default:
      return {
        label: 'Connecting',
        dotClass: 'bg-slate-400',
        pillLightClass: 'bg-slate-50 border-slate-200 text-slate-600',
        pillDarkClass: 'bg-white/10 border-white/15 text-slate-300',
        pulse: true,
      };
  }
}

export function aggregateRealtimeStatus(statuses: RealtimeStatus[]): RealtimeStatus {
  if (statuses.length === 0) return 'live';
  if (statuses.includes('offline')) return 'offline';
  if (statuses.includes('reconnecting')) return 'reconnecting';
  if (statuses.includes('connecting')) return 'connecting';
  return 'live';
}

export function isOrderPaymentRejected(status?: OrderPaymentStatus | string): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'rejected' || s === 'failed';
}

export function isOrderPaymentVerified(status?: OrderPaymentStatus | string): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'paid' || s === 'verified';
}

export function mergeRealtimeRecord<T extends { id: string }>(
  items: T[],
  eventType: 'INSERT' | 'UPDATE' | 'DELETE',
  record: T | null,
  oldId?: string,
  prepend = true
): T[] {
  if (eventType === 'DELETE') {
    const targetId = oldId || record?.id;
    if (!targetId) return items;
    return items.filter((item) => item.id !== targetId);
  }
  if (!record || !record.id) return items;
  const idx = items.findIndex((item) => item.id === record.id);
  if (idx >= 0) {
    const next = items.slice();
    next[idx] = record;
    return next;
  }
  return prepend ? [record, ...items] : [...items, record];
}

export interface OrderLiveBannerMeta {
  tone: 'red' | 'emerald' | 'amber' | 'orange' | 'slate';
  title: string;
  description: string;
  showRetryUtr: boolean;
}

export function getOrderLiveBannerMeta(order: {
  status: OrderStatus;
  paymentMethod?: string;
  paymentStatus?: OrderPaymentStatus | string;
  paymentRejectionNote?: string;
}): OrderLiveBannerMeta {
  if (order.status === 'cancelled') {
    return {
      tone: 'red',
      title: 'Order Cancelled',
      description: order.paymentRejectionNote || 'This order has been cancelled by the store.',
      showRetryUtr: false,
    };
  }

  if (isOrderPaymentRejected(order.paymentStatus)) {
    return {
      tone: 'red',
      title: 'Payment Verification Failed',
      description:
        order.paymentRejectionNote?.trim() ||
        'The store could not verify your UPI payment. Please re-check your UTR number and submit again.',
      showRetryUtr: order.paymentMethod === 'upi',
    };
  }

  if (order.status === 'delivered') {
    return {
      tone: 'emerald',
      title: 'Order Completed',
      description: isOrderPaymentVerified(order.paymentStatus)
        ? 'Delivered and payment verified. Thank you for ordering!'
        : 'Your order has been completed. Thank you for ordering!',
      showRetryUtr: false,
    };
  }

  if (order.status === 'out_for_delivery') {
    return {
      tone: 'emerald',
      title: 'Ready / Out for Delivery',
      description: 'Your order is ready and on its way to you.',
      showRetryUtr: false,
    };
  }

  if (order.status === 'preparing') {
    return {
      tone: 'orange',
      title: 'Order is Being Prepared',
      description: isOrderPaymentVerified(order.paymentStatus)
        ? 'Payment verified — the store is actively preparing your order.'
        : 'The store has accepted your order and started preparing it.',
      showRetryUtr: false,
    };
  }

  if (isOrderPaymentVerified(order.paymentStatus)) {
    return {
      tone: 'emerald',
      title: 'Payment Verified',
      description: 'Your payment is confirmed. Waiting for the store to start preparing.',
      showRetryUtr: false,
    };
  }

  if (order.paymentMethod === 'upi' && order.paymentStatus === 'pending_verification') {
    return {
      tone: 'amber',
      title: 'Awaiting Payment Verification',
      description: 'The store is checking your UPI UTR proof. This screen updates automatically.',
      showRetryUtr: false,
    };
  }

  return {
    tone: 'slate',
    title: 'Order Placed',
    description: 'Live tracking is active. Any store update appears here automatically.',
    showRetryUtr: false,
  };
}
