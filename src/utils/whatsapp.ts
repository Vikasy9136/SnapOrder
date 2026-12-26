import type { Order, Shop } from '../types';
import { isTableOrder, sanitizeTableNumber } from './tableOrdering';

export type OrderWhatsAppUpdateType =
  | 'preparing'
  | 'out_for_delivery'
  | 'delivered'
  | 'payment_verified';

export interface CustomerSummary {
  phoneKey: string; // normalized 10-digit Indian key
  displayPhone: string;
  name: string;
  totalOrders: number;
  totalSpent: number;
  lastOrderAt: string;
  daysSinceLastOrder: number;
  isRepeat: boolean;
  isInactive15Days: boolean;
}

export interface PromoTemplatePreset {
  id: 'festive_sale' | 'we_miss_you' | 'new_arrivals' | 'flash_offer';
  label: string;
  emoji: string;
  defaultDiscount: number;
  defaultCode: string;
  body: string;
}

export const WHATSAPP_PROMO_TEMPLATES: readonly PromoTemplatePreset[] = [
  {
    id: 'festive_sale',
    label: 'Festive / Weekend Sale',
    emoji: '🎉',
    defaultDiscount: 15,
    defaultCode: 'SAVE15',
    body: [
      '🎉 *Special {{discount}}% OFF at {{shopName}}!*',
      '',
      'Hi {{customerName}}, celebrate with us on your next order! Use code *{{promoCode}}* at checkout.',
      '',
      '🛒 Order directly in 30 seconds:',
      '{{storeUrl}}',
      '',
      '_Zero extra fees · Direct UPI & COD available_',
    ].join('\n'),
  },
  {
    id: 'we_miss_you',
    label: 'We Miss You!',
    emoji: '🛍️',
    defaultDiscount: 10,
    defaultCode: 'WELCOME10',
    body: [
      '🛍️ *We miss you, {{customerName}}!*',
      '',
      'Order again from *{{shopName}}* today and enjoy *FREE delivery* + {{discount}}% OFF with code *{{promoCode}}*!',
      '',
      '👉 Tap to browse & order now:',
      '{{storeUrl}}',
    ].join('\n'),
  },
  {
    id: 'new_arrivals',
    label: 'New Arrivals / New Menu',
    emoji: '🆕',
    defaultDiscount: 0,
    defaultCode: 'FRESH',
    body: [
      '🆕 *Fresh items just added at {{shopName}}!*',
      '',
      'Hi {{customerName}}, check out our latest arrivals and daily specials before they sell out.',
      '',
      '✨ View the full live catalog:',
      '{{storeUrl}}',
    ].join('\n'),
  },
  {
    id: 'flash_offer',
    label: 'Flash Offer',
    emoji: '⚡',
    defaultDiscount: 20,
    defaultCode: 'FLASH20',
    body: [
      '⚡ *FLASH OFFER — Today Only at {{shopName}}!*',
      '',
      'Hi {{customerName}}, grab *{{discount}}% OFF* on your favorites right now! Code: *{{promoCode}}*',
      '',
      '⏱️ Hurry, tap to order before midnight:',
      '{{storeUrl}}',
    ].join('\n'),
  },
];

function formatInrPlain(amount: number): string {
  return `₹${Math.round(Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN')}`;
}

/**
 * Normalizes Indian mobile numbers for wa.me links.
 * - Auto-prefixes `91` when given a 10-digit Indian mobile number
 * - Strips leading `0` on 11-digit `0XXXXXXXXXX` numbers
 */
export function normalizeIndianWhatsAppPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('0')) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

/**
 * Builds a properly encoded free `wa.me` WhatsApp deep link.
 */
export function buildWaMeUrl(phone: string, message: string): string {
  const normalized = normalizeIndianWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message || '');
  return normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function isSafePromoImageUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 1. Customer -> Shop Owner: Rich New Order Alert
 */
export function buildNewOrderAlertMessage(
  order: Order,
  shop: Shop,
  manageUrl?: string
): string {
  const itemLines = order.items.map((item) => {
    const label =
      item.variantLabel && !item.name.toLowerCase().includes(item.variantLabel.toLowerCase())
        ? `${item.name} (${item.variantLabel})`
        : item.name;
    return `• ${item.quantity}x ${label} — ${formatInrPlain(item.price * item.quantity)}`;
  });

  const tableClean = isTableOrder(order) ? sanitizeTableNumber(order.tableNumber) : '';
  const fulfillmentLine = tableClean
    ? `🍽️ *Table #${tableClean}* (Dine-In)`
    : order.fulfillmentType === 'dine_in'
      ? `🍽️ *Mode:* Dine-In`
      : order.fulfillmentType === 'self_pickup'
        ? `🏪 *Mode:* Self-Pickup`
        : `🛵 *Delivery Address:* ${order.customerAddress}`;

  const paymentLine =
    order.paymentMethod === 'upi'
      ? order.paymentStatus === 'verified' || order.paymentStatus === 'paid'
        ? `✅ *Payment:* Dynamic UPI — Verified${order.utrNumber ? ` (UTR: ${order.utrNumber})` : ''}`
        : `✅ *Payment:* Dynamic UPI${order.utrNumber ? ` (UTR: ${order.utrNumber})` : ' (Pending Verification)'}`
      : `💵 *Payment:* Cash on Delivery`;

  const lines: string[] = [
    `🛍️ *NEW ORDER RECEIVED!* — ${shop.name}`,
    '',
    `🧾 *Order ID:* #${order.orderCode}`,
    `👤 *Customer:* ${order.customerName}`,
    `📞 *Phone:* ${order.customerPhone}`,
    fulfillmentLine,
    '',
    `*Items:*`,
    ...itemLines,
    '',
    `Subtotal: ${formatInrPlain(order.subtotal)}`,
  ];

  if (order.deliveryFee > 0) {
    lines.push(`Delivery Fee: ${formatInrPlain(order.deliveryFee)}`);
  }
  if (order.loyaltyDiscount > 0) {
    lines.push(
      `Discount (${order.loyaltyPointsRedeemed} pts): -${formatInrPlain(order.loyaltyDiscount)}`
    );
  }

  lines.push(`*Grand Total: ${formatInrPlain(order.totalAmount)}*`);
  lines.push(paymentLine);

  if (order.notes && order.notes.trim()) {
    lines.push(`📝 *Note:* ${order.notes.trim()}`);
  }
  if (manageUrl) {
    lines.push('', `🔗 *Manage Order:* ${manageUrl}`);
  }

  return lines.join('\n');
}

/**
 * 2. Shop Owner -> Customer: 1-Tap Order Status & Payment Updates
 */
export function buildOrderStatusWhatsAppMessage(
  order: Order,
  shop: Shop,
  updateType: OrderWhatsAppUpdateType,
  storeUrl: string
): string {
  const codHint =
    order.paymentMethod === 'cod'
      ? ` Please keep *${formatInrPlain(order.totalAmount)}* ready.`
      : '';

  switch (updateType) {
    case 'preparing':
      return [
        `👨‍🍳 *Order Confirmed & Preparing!*`,
        '',
        `Hi ${order.customerName}, your order *#${order.orderCode}* at *${shop.name}* is being prepared fresh right now!`,
        `Total: *${formatInrPlain(order.totalAmount)}*`,
        '',
        `_We'll message you again as soon as it's ready._`,
      ].join('\n');

    case 'out_for_delivery':
      if (isTableOrder(order)) {
        const tableClean = sanitizeTableNumber(order.tableNumber);
        return [
          `🍽️ *Ready to Serve!*`,
          '',
          `Hi ${order.customerName}, your order *#${order.orderCode}* at *${shop.name}* (Table #${tableClean}) is ready and coming to your table!`,
        ].join('\n');
      }
      if (order.fulfillmentType === 'self_pickup') {
        return [
          `🛍️ *Ready for Pickup!*`,
          '',
          `Hi ${order.customerName}, your order *#${order.orderCode}* at *${shop.name}* is packed and ready for pickup!${codHint}`,
        ].join('\n');
      }
      return [
        `🛵 *Out for Delivery!*`,
        '',
        `Hi ${order.customerName}, your order *#${order.orderCode}* from *${shop.name}* is on the way!${codHint}`,
        '',
        `_Thank you for ordering with ${shop.name}._`,
      ].join('\n');

    case 'delivered':
      return [
        `🎉 *Order Delivered!*`,
        '',
        `Thank you for ordering from *${shop.name}*, ${order.customerName}!`,
        `Order *#${order.orderCode}* (${formatInrPlain(order.totalAmount)}) is complete.`,
        order.loyaltyPointsEarned > 0
          ? `🎁 You earned *+${order.loyaltyPointsEarned} loyalty points*!`
          : '',
        '',
        `Order again anytime: ${storeUrl}`,
      ]
        .filter((line, idx, arr) => line !== '' || arr[idx - 1] !== '')
        .join('\n');

    case 'payment_verified':
      return [
        `✅ *Payment Verified!*`,
        '',
        `We received *${formatInrPlain(order.totalAmount)}* for Order *#${order.orderCode}* at *${shop.name}*.`,
        order.utrNumber ? `UPI Reference (UTR): \`${order.utrNumber}\`` : '',
        '',
        `Thank you for your payment, ${order.customerName}!`,
      ]
        .filter((line, idx, arr) => line !== '' || arr[idx - 1] !== '')
        .join('\n');
  }
}

export function mapOrderStatusToWhatsAppUpdate(order: Order): OrderWhatsAppUpdateType {
  if (order.status === 'delivered') return 'delivered';
  if (order.status === 'out_for_delivery') return 'out_for_delivery';
  return 'preparing';
}

/**
 * Extracts unique customers from a shop's order history, with repeat and 15+ day inactive flags.
 */
export function extractUniqueCustomers(orders: Order[], now: Date = new Date()): CustomerSummary[] {
  const byPhone = new Map<
    string,
    {
      displayPhone: string;
      name: string;
      totalOrders: number;
      totalSpent: number;
      lastOrderMs: number;
      lastOrderAt: string;
    }
  >();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const digits = (order.customerPhone || '').replace(/\D/g, '');
    const phoneKey = digits.length >= 10 ? digits.slice(-10) : digits;
    if (!phoneKey) continue;

    const orderMs = new Date(order.createdAt).getTime();
    const validMs = Number.isFinite(orderMs) ? orderMs : 0;

    const existing = byPhone.get(phoneKey);
    if (!existing) {
      byPhone.set(phoneKey, {
        displayPhone: order.customerPhone || phoneKey,
        name: order.customerName?.trim() || 'Customer',
        totalOrders: 1,
        totalSpent: order.totalAmount || 0,
        lastOrderMs: validMs,
        lastOrderAt: order.createdAt,
      });
    } else {
      existing.totalOrders += 1;
      existing.totalSpent += order.totalAmount || 0;
      if (validMs >= existing.lastOrderMs) {
        existing.lastOrderMs = validMs;
        existing.lastOrderAt = order.createdAt;
        if (order.customerName?.trim()) existing.name = order.customerName.trim();
      }
    }
  }

  const nowMs = now.getTime();
  const DAY_MS = 24 * 60 * 60 * 1000;

  return Array.from(byPhone.entries())
    .map(([phoneKey, c]) => {
      const daysSinceLastOrder =
        c.lastOrderMs > 0 ? Math.max(0, Math.floor((nowMs - c.lastOrderMs) / DAY_MS)) : 0;
      return {
        phoneKey,
        displayPhone: c.displayPhone,
        name: c.name,
        totalOrders: c.totalOrders,
        totalSpent: Math.round(c.totalSpent),
        lastOrderAt: c.lastOrderAt,
        daysSinceLastOrder,
        isRepeat: c.totalOrders >= 2,
        isInactive15Days: daysSinceLastOrder >= 15,
      };
    })
    .sort((a, b) => new Date(b.lastOrderAt).getTime() - new Date(a.lastOrderAt).getTime());
}

/**
 * Replaces both `{{camelCase}}` and `{UPPER_CASE}` placeholders safely.
 */
export function renderPromoMessage(
  template: string,
  vars: {
    customerName?: string;
    shopName: string;
    discount?: number;
    promoCode?: string;
    storeUrl: string;
  }
): string {
  const safeName = vars.customerName?.trim() || 'Valued Customer';
  const safeDiscount = String(Math.max(0, Math.round(vars.discount ?? 0)));
  const safeCode = (vars.promoCode || 'OFFER').trim().toUpperCase();

  return template
    .replaceAll('{{customerName}}', safeName)
    .replaceAll('{{shopName}}', vars.shopName)
    .replaceAll('{{discount}}', safeDiscount)
    .replaceAll('{{promoCode}}', safeCode)
    .replaceAll('{{storeUrl}}', vars.storeUrl)
    .replaceAll('{CUSTOMER_NAME}', safeName)
    .replaceAll('{SHOP_NAME}', vars.shopName)
    .replaceAll('{DISCOUNT}', `${safeDiscount}%`)
    .replaceAll('{CODE}', safeCode)
    .replaceAll('{LINK}', vars.storeUrl);
}
