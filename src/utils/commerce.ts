import type {
  DeliverySettings,
  FulfillmentType,
  LoyaltySettings,
  Order,
  OrderStatus,
  Shop,
} from '../types';
import { normalizeIndianWhatsAppPhone } from './whatsapp';

export interface DeliveryCalculation {
  subtotal: number;
  deliveryFee: number;
  isFreeDelivery: boolean;
  amountNeededForFreeDelivery: number;
  freeDeliveryProgress: number; // 0..100
  meetsMinOrder: boolean;
  amountNeededForMinOrder: number;
  distanceKm?: number | null;
  pricingMode?: 'flat' | 'slabs' | 'per_km';
  effectiveFreeDeliveryAbove?: number;
  appliedRuleLabel?: string;
  isOutsideDeliveryRange?: boolean;
  requiresLocationForExactFee?: boolean;
}

export interface LoyaltyCalculation {
  maxRedeemablePoints: number;
  redeemedPoints: number;
  discountInr: number;
  pointsToEarn: number;
  finalPayable: number;
  /** Effective max ₹ discount cap on this order after combining % and flat ₹ limits */
  maxDiscountCapInr?: number;
  /** Human-readable reason if customer cannot redeem on this order */
  redeemBlockedReason?: string;
  /** Human-readable reason if customer cannot earn points on this order */
  earnBlockedReason?: string;
}

export interface DailySalesPoint {
  dateKey: string;
  label: string;
  revenue: number;
  orders: number;
  avgOrderValue: number;
}

export interface PopularProductPoint {
  productId: string;
  name: string;
  quantity: number;
  revenue: number;
}

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function sanitizeAdminPath(raw?: string | null): string {
  const cleaned = (raw || '').trim().replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!cleaned || !/^[a-z0-9-]+$/.test(cleaned)) {
    return 'mai-hi-hun';
  }
  return cleaned;
}

export function getAdminPath(): string {
  const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
  const nodeEnv =
    typeof globalThis !== 'undefined'
      ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
      : undefined;
  return sanitizeAdminPath(viteEnv?.VITE_ADMIN_PATH ?? nodeEnv?.VITE_ADMIN_PATH);
}

export const ADMIN_PATH = getAdminPath();

const BASE_RESERVED_SLUGS = [
  'admin',
  'mai-hi-hun',
  'dashboard',
  'auth',
  'login',
  'api',
  'developer',
  'privacy',
  'terms',
  'refund-policy',
  'contact',
  'unsubscribe',
  'delete-data',
  'orders',
  'get-started',
  'pricing',
  'about',
  's',
  'q',
  'app',
  'sales',
  'sales-portal',
  'signup',
  'sales-partner',
  'reseller',
  'referrals',
  'stores',
  'settings',
] as const;

export const RESERVED_SLUGS: readonly string[] = Array.from(
  new Set<string>([...BASE_RESERVED_SLUGS, ADMIN_PATH])
);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.includes(slug.trim().toLowerCase());
}

export function isValidSlug(slug: string): boolean {
  return (
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    slug.length >= 2 &&
    slug.length <= 50 &&
    !isReservedSlug(slug)
  );
}

export function getSlugValidationError(slug: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 50) {
    return 'Slug must be 2–50 lowercase letters, numbers, or hyphens.';
  }
  if (isReservedSlug(slug)) {
    return `"${slug}" is a reserved system route. Please choose a different store slug.`;
  }
  return null;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits) || /^\d{10}$/.test(digits);
  if (digits.length === 12 && digits.startsWith('91')) return /^\d{12}$/.test(digits);
  return false;
}

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidUpiId(upiId: string): boolean {
  const cleaned = upiId.trim();
  return UPI_VPA_REGEX.test(cleaned);
}

export function getUpiValidationError(upiId: string, required = false): string | null {
  const cleaned = upiId.trim();
  if (!cleaned) {
    return required ? 'Enter a valid UPI ID (e.g. storename@okaxis).' : null;
  }
  if (!UPI_VPA_REGEX.test(cleaned)) {
    return 'Enter a valid UPI ID format like storename@okaxis or 9876543210@ybl.';
  }
  return null;
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function normalizeDeliverySlabs(raw: unknown): NonNullable<DeliverySettings['deliverySlabs']> {
  if (!Array.isArray(raw)) return [];
  const cleaned: NonNullable<DeliverySettings['deliverySlabs']> = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const minKm = Math.max(0, Number(obj.minKm) || 0);
    const maxKm = Math.max(minKm, Number(obj.maxKm) || 0);
    const fee = Math.max(0, Number(obj.fee) || 0);
    const freeRaw = obj.freeAboveOrder;
    const freeAboveNum = freeRaw !== undefined && freeRaw !== null && freeRaw !== '' ? Number(freeRaw) : 0;
    if (maxKm <= minKm && maxKm === 0) continue;
    cleaned.push({
      id: String(obj.id || `slab-${i}-${minKm}-${maxKm}`),
      minKm: Math.round(minKm * 10) / 10,
      maxKm: Math.round(maxKm * 10) / 10,
      fee: Math.round(fee),
      ...(Number.isFinite(freeAboveNum) && freeAboveNum > 0
        ? { freeAboveOrder: Math.round(freeAboveNum) }
        : {}),
    });
  }
  return cleaned.sort((a, b) => a.minKm - b.minKm || a.maxKm - b.maxKm);
}

export function describeDeliveryPricingSummary(settings: DeliverySettings): string {
  const mode = settings.pricingMode || 'flat';
  if (mode === 'slabs') {
    const slabs = normalizeDeliverySlabs(settings.deliverySlabs);
    if (slabs.length > 0) {
      const minFee = Math.min(...slabs.map((s) => s.fee));
      const maxFee = Math.max(...slabs.map((s) => s.fee));
      const range = minFee === maxFee ? formatINR(minFee) : `${formatINR(minFee)}–${formatINR(maxFee)}`;
      return settings.freeDeliveryAbove > 0
        ? `KM-wise ${range} · Free above ${formatINR(settings.freeDeliveryAbove)}`
        : `KM-wise delivery ${range}`;
    }
  }
  if (mode === 'per_km') {
    const base = Math.max(0, Number(settings.baseDeliveryFee) || 0);
    const perKm = Math.max(0, Number(settings.perKmCharge) || 0);
    const included = Math.max(0, Number(settings.baseIncludedKm) || 0);
    const baseLabel = included > 0 ? `${formatINR(base)} (${included} km) + ${formatINR(perKm)}/km` : `${formatINR(base)} + ${formatINR(perKm)}/km`;
    return settings.freeDeliveryAbove > 0
      ? `${baseLabel} · Free above ${formatINR(settings.freeDeliveryAbove)}`
      : baseLabel;
  }
  if (settings.freeDeliveryAbove > 0) {
    return `Free delivery above ${formatINR(settings.freeDeliveryAbove)}`;
  }
  return 'Free Delivery';
}

export function calculateDelivery(
  subtotal: number,
  settings: DeliverySettings,
  fulfillmentType: FulfillmentType,
  distanceKm?: number | null
): DeliveryCalculation {
  const safeSubtotal = Math.max(0, Number.isFinite(subtotal) ? subtotal : 0);
  const pricingMode = settings.pricingMode || 'flat';
  const validDistance =
    typeof distanceKm === 'number' && Number.isFinite(distanceKm) && distanceKm >= 0
      ? Math.round(distanceKm * 10) / 10
      : null;

  if (fulfillmentType !== 'home_delivery') {
    return {
      subtotal: safeSubtotal,
      deliveryFee: 0,
      isFreeDelivery: true,
      amountNeededForFreeDelivery: 0,
      freeDeliveryProgress: 100,
      meetsMinOrder: true,
      amountNeededForMinOrder: 0,
      distanceKm: validDistance,
      pricingMode,
      effectiveFreeDeliveryAbove: 0,
      appliedRuleLabel: fulfillmentType === 'dine_in' ? 'Dine-in (Free)' : 'Self-Pickup (Free)',
      isOutsideDeliveryRange: false,
      requiresLocationForExactFee: false,
    };
  }

  const meetsMinOrder = safeSubtotal >= settings.minOrderAmount;
  const amountNeededForMinOrder = Math.max(0, settings.minOrderAmount - safeSubtotal);

  const maxKm =
    typeof settings.maxDeliveryKm === 'number' && settings.maxDeliveryKm > 0
      ? settings.maxDeliveryKm
      : null;

  // Dynamic KM-wise Slabs mode
  if (pricingMode === 'slabs') {
    const slabs = normalizeDeliverySlabs(settings.deliverySlabs);
    if (slabs.length > 0) {
      const effectiveMaxKm = maxKm ?? Math.max(...slabs.map((s) => s.maxKm));
      if (validDistance !== null && validDistance > effectiveMaxKm) {
        return {
          subtotal: safeSubtotal,
          deliveryFee: 0,
          isFreeDelivery: false,
          amountNeededForFreeDelivery: 0,
          freeDeliveryProgress: 0,
          meetsMinOrder,
          amountNeededForMinOrder,
          distanceKm: validDistance,
          pricingMode,
          effectiveFreeDeliveryAbove: Math.max(0, settings.freeDeliveryAbove || 0),
          appliedRuleLabel: `Outside delivery range (max ${effectiveMaxKm} km)`,
          isOutsideDeliveryRange: true,
          requiresLocationForExactFee: false,
        };
      }

      const matchedSlab =
        validDistance !== null
          ? slabs.find((s) => validDistance >= s.minKm && validDistance <= s.maxKm) ||
            slabs.find((s) => validDistance <= s.maxKm) ||
            slabs[slabs.length - 1]
          : slabs[0];

      const effectiveFreeAbove =
        matchedSlab.freeAboveOrder && matchedSlab.freeAboveOrder > 0
          ? matchedSlab.freeAboveOrder
          : Math.max(0, Number(settings.freeDeliveryAbove) || 0);

      const hasFreeThreshold = effectiveFreeAbove > 0;
      const isFreeByOrder = hasFreeThreshold && safeSubtotal >= effectiveFreeAbove;
      const deliveryFee = isFreeByOrder || safeSubtotal === 0 || matchedSlab.fee === 0 ? 0 : Math.round(matchedSlab.fee);
      const amountNeededForFreeDelivery = hasFreeThreshold
        ? Math.max(0, effectiveFreeAbove - safeSubtotal)
        : 0;
      const freeDeliveryProgress = hasFreeThreshold
        ? Math.min(100, Math.round((safeSubtotal / effectiveFreeAbove) * 100))
        : matchedSlab.fee === 0
          ? 100
          : 0;

      const slabLabel = `${matchedSlab.minKm}–${matchedSlab.maxKm} km`;
      const appliedRuleLabel = isFreeByOrder
        ? `Free above ${formatINR(effectiveFreeAbove)} (${slabLabel})`
        : validDistance !== null
          ? `${validDistance.toFixed(1)} km · ${slabLabel} slab`
          : `Est. (${slabLabel} slab — share location for exact km fee)`;

      return {
        subtotal: safeSubtotal,
        deliveryFee,
        isFreeDelivery: isFreeByOrder || matchedSlab.fee === 0,
        amountNeededForFreeDelivery,
        freeDeliveryProgress,
        meetsMinOrder,
        amountNeededForMinOrder,
        distanceKm: validDistance,
        pricingMode,
        effectiveFreeDeliveryAbove: effectiveFreeAbove,
        appliedRuleLabel,
        isOutsideDeliveryRange: false,
        requiresLocationForExactFee: validDistance === null,
      };
    }
  }

  // Dynamic Per-KM mode (Base fee covering first N km + ₹/km after)
  if (pricingMode === 'per_km') {
    if (validDistance !== null && maxKm !== null && validDistance > maxKm) {
      return {
        subtotal: safeSubtotal,
        deliveryFee: 0,
        isFreeDelivery: false,
        amountNeededForFreeDelivery: 0,
        freeDeliveryProgress: 0,
        meetsMinOrder,
        amountNeededForMinOrder,
        distanceKm: validDistance,
        pricingMode,
        effectiveFreeDeliveryAbove: Math.max(0, settings.freeDeliveryAbove || 0),
        appliedRuleLabel: `Outside delivery range (max ${maxKm} km)`,
        isOutsideDeliveryRange: true,
        requiresLocationForExactFee: false,
      };
    }

    const baseFee = Math.max(0, Number(settings.baseDeliveryFee) || 0);
    const perKm = Math.max(0, Number(settings.perKmCharge) || 0);
    const includedKm = Math.max(0, Number(settings.baseIncludedKm) || 0);
    const effectiveFreeAbove = Math.max(0, Number(settings.freeDeliveryAbove) || 0);

    const extraKm = validDistance !== null ? Math.max(0, validDistance - includedKm) : 0;
    const rawDistanceFee =
      validDistance !== null
        ? Math.round(baseFee + extraKm * perKm)
        : Math.round(baseFee > 0 ? baseFee : settings.deliveryFeeBelowThreshold || 0);

    const hasFreeThreshold = effectiveFreeAbove > 0;
    const isFreeByOrder = hasFreeThreshold && safeSubtotal >= effectiveFreeAbove;
    const deliveryFee = isFreeByOrder || safeSubtotal === 0 || rawDistanceFee === 0 ? 0 : rawDistanceFee;
    const amountNeededForFreeDelivery = hasFreeThreshold
      ? Math.max(0, effectiveFreeAbove - safeSubtotal)
      : 0;
    const freeDeliveryProgress = hasFreeThreshold
      ? Math.min(100, Math.round((safeSubtotal / effectiveFreeAbove) * 100))
      : rawDistanceFee === 0
        ? 100
        : 0;

    const appliedRuleLabel = isFreeByOrder
      ? `Free above ${formatINR(effectiveFreeAbove)}`
      : validDistance !== null
        ? extraKm > 0
          ? `${formatINR(baseFee)} base + ${extraKm.toFixed(1)} km × ${formatINR(perKm)}`
          : `${validDistance.toFixed(1)} km (base rate)`
        : `Base rate (share location for exact km fee)`;

    return {
      subtotal: safeSubtotal,
      deliveryFee,
      isFreeDelivery: isFreeByOrder || rawDistanceFee === 0,
      amountNeededForFreeDelivery,
      freeDeliveryProgress,
      meetsMinOrder,
      amountNeededForMinOrder,
      distanceKm: validDistance,
      pricingMode,
      effectiveFreeDeliveryAbove: effectiveFreeAbove,
      appliedRuleLabel,
      isOutsideDeliveryRange: false,
      requiresLocationForExactFee: validDistance === null,
    };
  }

  // Legacy Flat Fee mode (unchanged behavior for existing stores & tests)
  if (settings.freeDeliveryAbove <= 0) {
    return {
      subtotal: safeSubtotal,
      deliveryFee: 0,
      isFreeDelivery: true,
      amountNeededForFreeDelivery: 0,
      freeDeliveryProgress: 100,
      meetsMinOrder,
      amountNeededForMinOrder,
      distanceKm: validDistance,
      pricingMode: 'flat',
      effectiveFreeDeliveryAbove: 0,
      appliedRuleLabel: 'Free Delivery',
      isOutsideDeliveryRange: false,
      requiresLocationForExactFee: false,
    };
  }

  const isFreeDelivery = safeSubtotal >= settings.freeDeliveryAbove;
  const deliveryFee = isFreeDelivery || safeSubtotal === 0 ? 0 : settings.deliveryFeeBelowThreshold;
  const amountNeededForFreeDelivery = Math.max(0, settings.freeDeliveryAbove - safeSubtotal);
  const freeDeliveryProgress = Math.min(
    100,
    Math.round((safeSubtotal / settings.freeDeliveryAbove) * 100)
  );

  return {
    subtotal: safeSubtotal,
    deliveryFee,
    isFreeDelivery,
    amountNeededForFreeDelivery,
    freeDeliveryProgress,
    meetsMinOrder,
    amountNeededForMinOrder,
    distanceKm: validDistance,
    pricingMode: 'flat',
    effectiveFreeDeliveryAbove: settings.freeDeliveryAbove,
    appliedRuleLabel: isFreeDelivery
      ? `Free above ${formatINR(settings.freeDeliveryAbove)}`
      : `Flat fee below ${formatINR(settings.freeDeliveryAbove)}`,
    isOutsideDeliveryRange: false,
    requiresLocationForExactFee: false,
  };
}

export function formatLoyaltyRuleSummary(settings: LoyaltySettings): string {
  if (!settings.enabled) return 'Loyalty paused';
  const parts: string[] = [];
  const capPct = Math.min(100, Math.max(0, Number(settings.maxRedeemPercent || 0)));
  const flatCap = Math.max(0, Number(settings.maxRedeemInrPerOrder || 0));
  if (capPct > 0 && flatCap > 0) {
    parts.push(`Up to ${capPct}% (max ${formatINR(flatCap)}) off per order`);
  } else if (flatCap > 0) {
    parts.push(`Up to ${formatINR(flatCap)} off per order`);
  } else if (capPct > 0) {
    parts.push(`Up to ${capPct}% off per order`);
  }
  const minRedeem = Math.max(0, Number(settings.minOrderToRedeem || 0));
  if (minRedeem > 0) {
    parts.push(`on orders ${formatINR(minRedeem)}+`);
  }
  return parts.join(' ');
}

export function calculateLoyalty(
  subtotal: number,
  deliveryFee: number,
  availablePoints: number,
  requestedRedeemPoints: number,
  settings: LoyaltySettings
): LoyaltyCalculation {
  const safeSubtotal = Math.max(0, Number.isFinite(subtotal) ? subtotal : 0);
  const safeDelivery = Math.max(0, Number.isFinite(deliveryFee) ? deliveryFee : 0);
  const safeBalance = Math.max(0, Math.floor(Number.isFinite(availablePoints) ? availablePoints : 0));
  const safePointValue = Math.max(0.01, Number(settings.pointValueInr) || 1);
  const safePointsPer100 = Math.max(0, Number(settings.pointsPer100) || 0);
  const safeMinPts = Math.max(0, Math.floor(Number(settings.minPointsToRedeem) || 0));
  const safeMaxPct = Math.min(100, Math.max(0, Number(settings.maxRedeemPercent) || 0));
  const minOrderToEarn = Math.max(0, Number(settings.minOrderToEarn) || 0);
  const minOrderToRedeem = Math.max(0, Number(settings.minOrderToRedeem) || 0);
  const maxRedeemInrPerOrder = Math.max(0, Number(settings.maxRedeemInrPerOrder) || 0);
  const maxPointsPerOrder = Math.max(0, Math.floor(Number(settings.maxPointsPerOrder) || 0));

  if (!settings.enabled || safeSubtotal <= 0) {
    return {
      maxRedeemablePoints: 0,
      redeemedPoints: 0,
      discountInr: 0,
      pointsToEarn: 0,
      finalPayable: safeSubtotal + safeDelivery,
      maxDiscountCapInr: 0,
    };
  }

  // Combine percentage cap and optional flat ₹ cap — stricter limit wins
  const pctCapInr = (safeSubtotal * safeMaxPct) / 100;
  const maxDiscountCapInr =
    maxRedeemInrPerOrder > 0 ? Math.min(pctCapInr, maxRedeemInrPerOrder) : pctCapInr;
  const maxByOrderCap = Math.floor(maxDiscountCapInr / safePointValue);
  const meetsMinOrderToRedeem = minOrderToRedeem <= 0 || safeSubtotal >= minOrderToRedeem;

  let maxRedeemablePoints = 0;
  let redeemBlockedReason: string | undefined;

  if (!meetsMinOrderToRedeem) {
    maxRedeemablePoints = 0;
    const more = Math.ceil(minOrderToRedeem - safeSubtotal);
    redeemBlockedReason = `Add ${formatINR(more)} more to redeem points (min. order ${formatINR(minOrderToRedeem)}).`;
  } else {
    const rawMaxRedeemable = Math.min(safeBalance, maxByOrderCap);
    if (rawMaxRedeemable >= safeMinPts && rawMaxRedeemable > 0) {
      maxRedeemablePoints = rawMaxRedeemable;
    } else if (safeBalance < safeMinPts) {
      redeemBlockedReason = `Minimum ${safeMinPts} pts required to redeem (you have ${safeBalance} pts).`;
    } else if (maxByOrderCap < safeMinPts) {
      const requiredSubtotalForMinPts =
        safeMaxPct > 0
          ? Math.ceil(((safeMinPts * safePointValue) / safeMaxPct) * 100)
          : 0;
      redeemBlockedReason =
        requiredSubtotalForMinPts > safeSubtotal
          ? `Order at least ${formatINR(requiredSubtotalForMinPts)} to redeem ${safeMinPts}+ pts under this store's ${safeMaxPct}% cap.`
          : `Store cap allows up to ${formatINR(Math.floor(maxDiscountCapInr))} off on this order.`;
    }
  }

  let redeemedPoints = 0;
  if (requestedRedeemPoints > 0 && maxRedeemablePoints > 0) {
    const clamped = Math.min(Math.floor(requestedRedeemPoints), maxRedeemablePoints);
    redeemedPoints = clamped >= safeMinPts ? clamped : 0;
  }

  const discountInr = Math.min(safeSubtotal, Math.round(redeemedPoints * safePointValue));
  const discountedSubtotal = Math.max(0, safeSubtotal - discountInr);

  let pointsToEarn = 0;
  let earnBlockedReason: string | undefined;
  if (safePointsPer100 > 0) {
    if (minOrderToEarn > 0 && discountedSubtotal < minOrderToEarn) {
      const more = Math.ceil(minOrderToEarn - discountedSubtotal);
      earnBlockedReason = `Add ${formatINR(more)} more to earn points (min. order ${formatINR(minOrderToEarn)}).`;
    } else {
      const rawEarned = Math.floor((discountedSubtotal / 100) * safePointsPer100);
      pointsToEarn = maxPointsPerOrder > 0 ? Math.min(rawEarned, maxPointsPerOrder) : rawEarned;
    }
  }

  const finalPayable = discountedSubtotal + safeDelivery;

  return {
    maxRedeemablePoints,
    redeemedPoints,
    discountInr,
    pointsToEarn,
    finalPayable,
    maxDiscountCapInr: Math.round(maxDiscountCapInr),
    ...(redeemBlockedReason ? { redeemBlockedReason } : {}),
    ...(earnBlockedReason ? { earnBlockedReason } : {}),
  };
}

const STATUS_SEQUENCE: OrderStatus[] = ['new', 'preparing', 'out_for_delivery', 'delivered'];

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  const idx = STATUS_SEQUENCE.indexOf(current);
  if (idx === -1 || idx >= STATUS_SEQUENCE.length - 1) return null;
  return STATUS_SEQUENCE[idx + 1];
}

export function getOrderStatusLabel(status: OrderStatus, isDineIn = false): string {
  switch (status) {
    case 'new':
      return 'New';
    case 'preparing':
      return 'Preparing';
    case 'out_for_delivery':
      return isDineIn ? 'Ready to Serve' : 'Out for Delivery';
    case 'delivered':
      return isDineIn ? 'Served' : 'Delivered';
    case 'cancelled':
      return 'Cancelled';
  }
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const normalized = normalizeIndianWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message || '');
  return normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildOrderCustomerWhatsAppMessage(order: Order, shop: Shop): string {
  const statusLabel = getOrderStatusLabel(order.status, order.fulfillmentType === 'dine_in');
  const lines = [
    `Hello ${order.customerName}, update from ${shop.name}!`,
    `Order ID: ${order.orderCode}`,
    `Status: ${statusLabel}`,
    `Total: ${formatINR(order.totalAmount)} (${order.paymentMethod === 'upi' ? 'UPI' : 'Cash on Delivery'})`,
  ];
  if (order.loyaltyPointsEarned > 0) {
    lines.push(`Rewards earned: +${order.loyaltyPointsEarned} pts`);
  }
  lines.push(`Thank you for ordering with ${shop.name}.`);
  return lines.join('\n');
}

export function buildOrderMerchantWhatsAppMessage(order: Order, shop: Shop): string {
  const itemLines = order.items
    .map((item) => `- ${item.name} x${item.quantity} (${formatINR(item.price * item.quantity)})`)
    .join('\n');

  const fulfillmentLabel =
    order.fulfillmentType === 'dine_in'
      ? `Dine-In (Table ${order.tableNumber || 'N/A'})`
      : order.fulfillmentType === 'self_pickup'
        ? 'Self-Pickup'
        : `Home Delivery (${order.customerAddress})`;

  const parts = [
    `New Order at ${shop.name}`,
    `Order ID: ${order.orderCode}`,
    `Customer: ${order.customerName} (${order.customerPhone})`,
    `Mode: ${fulfillmentLabel}`,
    '',
    'Items:',
    itemLines,
    '',
    `Subtotal: ${formatINR(order.subtotal)}`,
  ];
  if (order.deliveryFee > 0) parts.push(`Delivery Fee: ${formatINR(order.deliveryFee)}`);
  if (order.loyaltyDiscount > 0) {
    parts.push(`Loyalty Discount (${order.loyaltyPointsRedeemed} pts): -${formatINR(order.loyaltyDiscount)}`);
  }
  parts.push(`Total: ${formatINR(order.totalAmount)}`);
  parts.push(`Payment: ${order.paymentMethod === 'upi' ? `Shop UPI (${shop.upiId})` : 'Cash on Delivery'}`);
  return parts.join('\n');
}

export function buildOfferWhatsAppMessage(
  shopName: string,
  storeUrl: string,
  templateBody: string,
  discountPercent: number,
  promoCode: string
): string {
  return templateBody
    .replaceAll('{SHOP_NAME}', shopName)
    .replaceAll('{DISCOUNT}', `${discountPercent}%`)
    .replaceAll('{CODE}', promoCode.trim() || 'SAVE10')
    .replaceAll('{LINK}', storeUrl);
}

const ORDER_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomOrderCodeSuffix(length = 4): string {
  const chars: string[] = [];
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      chars.push(ORDER_CODE_ALPHABET[bytes[i] % ORDER_CODE_ALPHABET.length]);
    }
    return chars.join('');
  }
  for (let i = 0; i < length; i++) {
    chars.push(ORDER_CODE_ALPHABET[Math.floor(Math.random() * ORDER_CODE_ALPHABET.length)]);
  }
  return chars.join('');
}

export function generateOrderCode(shopSlug: string, existingCount: number): string {
  const prefix = shopSlug
    .split('-')
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 3) || 'SO';
  const safeCount = Number.isFinite(existingCount) ? Math.max(0, Math.floor(existingCount)) : 0;
  return `${prefix}-${1001 + safeCount}-${randomOrderCodeSuffix(4)}`;
}

export function computeDailySalesSeries(
  orders: Order[],
  days: number,
  now: Date = new Date()
): DailySalesPoint[] {
  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const buckets = new Map<string, { revenue: number; orders: number; date: Date }>();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, { revenue: 0, orders: 0, date: d });
  }

  for (const order of validOrders) {
    const d = new Date(order.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.revenue += order.totalAmount;
      bucket.orders += 1;
    }
  }

  return Array.from(buckets.entries()).map(([dateKey, b]) => ({
    dateKey,
    label: b.date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
    revenue: Math.round(b.revenue),
    orders: b.orders,
    avgOrderValue: b.orders > 0 ? Math.round(b.revenue / b.orders) : 0,
  }));
}

export function computePopularProducts(orders: Order[], limit = 6): PopularProductPoint[] {
  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const map = new Map<string, PopularProductPoint>();

  for (const order of validOrders) {
    for (const item of order.items) {
      const existing = map.get(item.productId);
      if (existing) {
        existing.quantity += item.quantity;
        existing.revenue += item.price * item.quantity;
      } else {
        map.set(item.productId, {
          productId: item.productId,
          name: item.name,
          quantity: item.quantity,
          revenue: item.price * item.quantity,
        });
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, limit);
}

export function computeAnalyticsSummary(orders: Order[], days: number, now: Date = new Date()) {
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (days - 1));

  const windowOrders = orders.filter((o) => {
    if (o.status === 'cancelled') return false;
    const t = new Date(o.createdAt).getTime();
    return Number.isFinite(t) && t >= cutoff.getTime();
  });

  const totalRevenue = windowOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalOrders = windowOrders.length;
  const avgOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
  const upiCount = windowOrders.filter((o) => o.paymentMethod === 'upi').length;
  const upiSharePercent = totalOrders > 0 ? Math.round((upiCount / totalOrders) * 100) : 0;
  const loyaltyPointsIssued = windowOrders.reduce((sum, o) => sum + (o.loyaltyPointsEarned || 0), 0);
  const loyaltyPointsRedeemed = windowOrders.reduce((sum, o) => sum + (o.loyaltyPointsRedeemed || 0), 0);

  return {
    totalRevenue: Math.round(totalRevenue),
    totalOrders,
    avgOrderValue,
    upiSharePercent,
    loyaltyPointsIssued,
    loyaltyPointsRedeemed,
  };
}

export function getStorefrontUrl(shopSlug: string, tableNumber?: string): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app';
  const base = `${origin}/${shopSlug}`;
  return tableNumber ? `${base}?table=${encodeURIComponent(tableNumber)}` : base;
}
