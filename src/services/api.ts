import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { RealtimeStatus } from '../utils/realtime';
import type {
  Campaign,
  DeliverySettings,
  FulfillmentType,
  LoyaltyAccount,
  LoyaltySettings,
  OfferTemplate,
  Order,
  OrderItemSnapshot,
  OrderPaymentStatus,
  OrderStatus,
  PaymentMethod,
  Product,
  QRDesignConfig,
  Shop,
  ShopThemeConfig,
  SiteSettings,
  SubscriptionPayment,
  SubscriptionPlanRecord,
} from '../types';
import {
  calculateDelivery,
  calculateLoyalty,
  generateOrderCode,
  normalizeDeliverySlabs,
  normalizePhone,
} from '../utils/commerce';
import {
  findProductVariant,
  isVariantAvailable,
  normalizeProductVariants,
} from '../utils/variants';
import { computeAdminOverview, type AdminOverviewMetrics } from '../utils/adminMetrics';
import {
  getOrFetchCached,
  invalidateCache,
  invalidateCachePrefix,
  MENU_CACHE_TTL_MS,
  STORES_LIST_TTL_MS,
} from '../utils/cache';
import { estimateWaitMinutes, getIstQueueDate } from '../utils/orderQueue';
import { isUuidString, normalizeOrderLookupQuery } from '../utils/orderLookup';
import { getStoreOpenStatus, normalizeOperatingHours } from '../utils/storeHours';
import { sanitizeTableNumber } from '../utils/tableOrdering';
import {
  foodTypeToDietary,
  formatStockWithUnit,
  getAvailableSellableUnits,
  inferUnitFromLabel,
  normalizeFoodType,
  normalizeUnitType,
  roundStockNumber,
} from '../utils/unitStock';

const PUBLIC_PRODUCT_SELECT = '*';
const PUBLIC_PRODUCT_SELECT_LEGACY =
  'id, shop_id, category, name, description, price, unit, image_url, dietary, in_stock, is_bestseller, sort_order, created_at';

function isMissingOptionalProductColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    (error.code === '42703' || error.code === 'PGRST204' || msg.includes('column')) &&
    (msg.includes('track_stock') ||
      msg.includes('stock_qty') ||
      msg.includes('stock_quantity') ||
      msg.includes('unit_type') ||
      msg.includes('unit_value') ||
      msg.includes('is_in_stock') ||
      msg.includes('food_type') ||
      msg.includes('low_stock_threshold') ||
      msg.includes('is_available') ||
      msg.includes('variants'))
  );
}
const PUBLIC_CAMPAIGN_SELECT =
  'id, shop_id, shop_slug, shop_name, title, subtitle, label, cta_text, accent_color, image_url, billing_type, amount_charged, payment_status, duration_days, start_date, end_date, is_active, sort_order, created_at';
const PUBLIC_OFFER_SELECT =
  'id, shop_id, template_type, title, discount_percent, promo_code, message_body, is_active';
const PUBLIC_SHOP_SELECT =
  'id, owner_id, slug, name, tagline, business_type, theme_color, theme_id, theme_config, hero_image_url, owner_email, owner_phone, phone_whatsapp, upi_id, address, area, city, pincode, latitude, longitude, delivery_radius_km, must_change_password, is_open, operating_hours, is_temporarily_closed, closure_start_date, closure_end_date, closure_reason, reopen_time_note, busy_mode_extra_mins, status, plan, plan_id, plan_expires_at, enable_table_ordering, table_count, table_labels, soundbox_enabled, soundbox_language, qr_design, approval_status, onboarded_by_agent_id, is_banned, ban_reason, rejection_reason, approved_at, avg_rating, review_count, created_at, delivery_settings(*), loyalty_settings(*)';

function isMissingOptionalShopColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    (error.code === '42703' || error.code === 'PGRST204' || msg.includes('column')) &&
    (msg.includes('enable_table_ordering') ||
      msg.includes('table_labels') ||
      msg.includes('soundbox_enabled') ||
      msg.includes('soundbox_language') ||
      msg.includes('latitude') ||
      msg.includes('longitude') ||
      msg.includes('area') ||
      msg.includes('city') ||
      msg.includes('pincode') ||
      msg.includes('delivery_radius_km') ||
      msg.includes('owner_email') ||
      msg.includes('owner_phone') ||
      msg.includes('must_change_password') ||
      msg.includes('operating_hours') ||
      msg.includes('is_temporarily_closed') ||
      msg.includes('closure_start_date') ||
      msg.includes('closure_end_date') ||
      msg.includes('closure_reason') ||
      msg.includes('reopen_time_note') ||
      msg.includes('busy_mode_extra_mins') ||
      msg.includes('approval_status') ||
      msg.includes('onboarded_by_agent_id') ||
      msg.includes('is_banned') ||
      msg.includes('ban_reason') ||
      msg.includes('rejection_reason') ||
      msg.includes('approved_at') ||
      msg.includes('avg_rating') ||
      msg.includes('review_count') ||
      msg.includes('pricing_mode') ||
      msg.includes('delivery_slabs') ||
      msg.includes('base_delivery_fee') ||
      msg.includes('per_km_charge') ||
      msg.includes('base_included_km') ||
      msg.includes('max_delivery_km') ||
      msg.includes('min_order_to_earn') ||
      msg.includes('min_order_to_redeem') ||
      msg.includes('max_redeem_inr_per_order') ||
      msg.includes('max_points_per_order'))
  );
}

function isMissingOptionalOrderColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    (error.code === '42703' || error.code === 'PGRST204' || msg.includes('column')) &&
    (msg.includes('group_order_id') ||
      msg.includes('idempotency_key') ||
      msg.includes('queue_position') ||
      msg.includes('estimated_wait_mins') ||
      msg.includes('queue_date') ||
      msg.includes('payment_rejection_note') ||
      msg.includes('delivery_lat') ||
      msg.includes('delivery_lng') ||
      msg.includes('promo_code') ||
      msg.includes('discount_amount'))
  );
}

function isMissingGroupOrderColumnError(error: { code?: string; message?: string } | null): boolean {
  return isMissingOptionalOrderColumnError(error);
}

const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  minOrderAmount: 0,
  freeDeliveryAbove: 500,
  deliveryFeeBelowThreshold: 30,
  homeDeliveryEnabled: true,
  selfPickupEnabled: true,
  dineInEnabled: false,
  estimatedTimeMinutes: 25,
};

const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  enabled: true,
  pointsPer100: 5,
  pointValueInr: 1,
  minPointsToRedeem: 20,
  maxRedeemPercent: 25,
  minOrderToEarn: 0,
  minOrderToRedeem: 0,
  maxRedeemInrPerOrder: 0,
  maxPointsPerOrder: 0,
};

/* ------------------ Safe Row Mappers (snake_case <-> camelCase) ------------------ */

type Row = Record<string, unknown>;

function toNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function mapDeliverySettingsRow(row?: Row | null): DeliverySettings {
  if (!row) return { ...DEFAULT_DELIVERY_SETTINGS };
  const rawMode = String(row.pricing_mode || 'flat');
  const pricingMode: DeliverySettings['pricingMode'] =
    rawMode === 'slabs' || rawMode === 'per_km' ? rawMode : 'flat';
  const slabs = normalizeDeliverySlabs(row.delivery_slabs);
  const maxKmRaw = row.max_delivery_km !== null && row.max_delivery_km !== undefined ? Number(row.max_delivery_km) : NaN;
  return {
    minOrderAmount: toNum(row.min_order_amount, DEFAULT_DELIVERY_SETTINGS.minOrderAmount),
    freeDeliveryAbove: toNum(row.free_delivery_above, DEFAULT_DELIVERY_SETTINGS.freeDeliveryAbove),
    deliveryFeeBelowThreshold: toNum(
      row.delivery_fee_below_threshold,
      DEFAULT_DELIVERY_SETTINGS.deliveryFeeBelowThreshold
    ),
    homeDeliveryEnabled:
      typeof row.home_delivery_enabled === 'boolean'
        ? row.home_delivery_enabled
        : DEFAULT_DELIVERY_SETTINGS.homeDeliveryEnabled,
    selfPickupEnabled:
      typeof row.self_pickup_enabled === 'boolean'
        ? row.self_pickup_enabled
        : DEFAULT_DELIVERY_SETTINGS.selfPickupEnabled,
    dineInEnabled:
      typeof row.dine_in_enabled === 'boolean'
        ? row.dine_in_enabled
        : DEFAULT_DELIVERY_SETTINGS.dineInEnabled,
    estimatedTimeMinutes: Math.max(
      1,
      toNum(row.estimated_time_minutes, DEFAULT_DELIVERY_SETTINGS.estimatedTimeMinutes)
    ),
    pricingMode,
    ...(slabs.length > 0 ? { deliverySlabs: slabs } : { deliverySlabs: [] }),
    baseDeliveryFee: Math.max(0, toNum(row.base_delivery_fee, 0)),
    perKmCharge: Math.max(0, toNum(row.per_km_charge, 0)),
    baseIncludedKm: Math.max(0, toNum(row.base_included_km, 0)),
    ...(Number.isFinite(maxKmRaw) && maxKmRaw > 0 ? { maxDeliveryKm: maxKmRaw } : {}),
  };
}

export function mapLoyaltySettingsRow(row?: Row | null): LoyaltySettings {
  if (!row) return { ...DEFAULT_LOYALTY_SETTINGS };
  return {
    enabled: typeof row.enabled === 'boolean' ? row.enabled : DEFAULT_LOYALTY_SETTINGS.enabled,
    pointsPer100: Math.max(0, toNum(row.points_per_100, DEFAULT_LOYALTY_SETTINGS.pointsPer100)),
    pointValueInr: Math.max(0.01, toNum(row.point_value_inr, DEFAULT_LOYALTY_SETTINGS.pointValueInr)),
    minPointsToRedeem: Math.max(
      0,
      Math.floor(toNum(row.min_points_to_redeem, DEFAULT_LOYALTY_SETTINGS.minPointsToRedeem))
    ),
    maxRedeemPercent: Math.min(
      100,
      Math.max(0, Math.floor(toNum(row.max_redeem_percent, DEFAULT_LOYALTY_SETTINGS.maxRedeemPercent)))
    ),
    minOrderToEarn: Math.max(0, toNum(row.min_order_to_earn, 0)),
    minOrderToRedeem: Math.max(0, toNum(row.min_order_to_redeem, 0)),
    maxRedeemInrPerOrder: Math.max(0, toNum(row.max_redeem_inr_per_order, 0)),
    maxPointsPerOrder: Math.max(0, Math.floor(toNum(row.max_points_per_order, 0))),
  };
}

export function mapShopRow(
  row: Row,
  deliveryRow?: Row | null,
  loyaltyRow?: Row | null
): Shop {
  const joinedDelivery = Array.isArray(row.delivery_settings)
    ? (row.delivery_settings[0] as Row | undefined)
    : (row.delivery_settings as Row | undefined);
  const joinedLoyalty = Array.isArray(row.loyalty_settings)
    ? (row.loyalty_settings[0] as Row | undefined)
    : (row.loyalty_settings as Row | undefined);
  const rawQr = row.qr_design as QRDesignConfig | undefined;
  const rawThemeCfg = row.theme_config as ShopThemeConfig | undefined;

  return {
    id: String(row.id || ''),
    ownerId: row.owner_id ? String(row.owner_id) : undefined,
    slug: String(row.slug || ''),
    name: String(row.name || ''),
    tagline: String(row.tagline || ''),
    businessType: row.business_type === 'restaurant' ? 'restaurant' : 'retail',
    themeColor: String(row.theme_color || '#0B6E4F'),
    themeId: row.theme_id ? String(row.theme_id) : undefined,
    themeConfig:
      rawThemeCfg && typeof rawThemeCfg === 'object' && Object.keys(rawThemeCfg).length > 0
        ? rawThemeCfg
        : undefined,
    logoUrl:
      typeof row.logo_url === 'string' && row.logo_url
        ? String(row.logo_url)
        : rawThemeCfg?.logoUrl || undefined,
    bannerUrl:
      typeof row.banner_url === 'string' && row.banner_url
        ? String(row.banner_url)
        : rawThemeCfg?.bannerUrl || (row.hero_image_url ? String(row.hero_image_url) : undefined),
    heroImageUrl: row.hero_image_url ? String(row.hero_image_url) : undefined,
    ownerEmail: row.owner_email ? String(row.owner_email) : undefined,
    ownerPhone: row.owner_phone ? String(row.owner_phone) : undefined,
    phoneWhatsApp: String(row.phone_whatsapp || ''),
    upiId: String(row.upi_id || ''),
    address: String(row.address || ''),
    area: row.area ? String(row.area) : undefined,
    city: row.city ? String(row.city) : undefined,
    pincode: row.pincode ? String(row.pincode) : undefined,
    latitude:
      row.latitude !== null && row.latitude !== undefined && Number.isFinite(Number(row.latitude))
        ? Number(row.latitude)
        : undefined,
    longitude:
      row.longitude !== null && row.longitude !== undefined && Number.isFinite(Number(row.longitude))
        ? Number(row.longitude)
        : undefined,
    deliveryRadiusKm:
      row.delivery_radius_km !== null &&
      row.delivery_radius_km !== undefined &&
      Number.isFinite(Number(row.delivery_radius_km)) &&
      Number(row.delivery_radius_km) > 0
        ? Number(row.delivery_radius_km)
        : 5,
    mustChangePassword:
      typeof row.must_change_password === 'boolean' ? row.must_change_password : false,
    isOpen: Boolean(row.is_open),
    operatingHours:
      row.operating_hours && typeof row.operating_hours === 'object'
        ? normalizeOperatingHours(row.operating_hours as Shop['operatingHours'])
        : undefined,
    isTemporarilyClosed:
      typeof row.is_temporarily_closed === 'boolean' ? row.is_temporarily_closed : false,
    closureStartDate: row.closure_start_date ? String(row.closure_start_date) : undefined,
    closureEndDate: row.closure_end_date ? String(row.closure_end_date) : undefined,
    closureReason: row.closure_reason ? String(row.closure_reason) : undefined,
    reopenTimeNote: row.reopen_time_note ? String(row.reopen_time_note) : undefined,
    busyModeExtraMins:
      row.busy_mode_extra_mins !== null && row.busy_mode_extra_mins !== undefined
        ? Math.max(0, Math.floor(toNum(row.busy_mode_extra_mins, 0)))
        : 0,
    status: row.status === 'paused' ? 'paused' : 'active',
    plan:
      row.plan === 'monthly' || row.plan === 'yearly' ? row.plan : 'trial',
    planId: row.plan_id ? String(row.plan_id) : undefined,
    planExpiresAt: row.plan_expires_at ? String(row.plan_expires_at) : undefined,
    enableTableOrdering:
      typeof row.enable_table_ordering === 'boolean'
        ? row.enable_table_ordering
        : row.business_type === 'restaurant',
    tableCount: Math.max(0, Math.floor(toNum(row.table_count, 0))),
    tableLabels: Array.isArray(row.table_labels)
      ? row.table_labels.map((label) => sanitizeTableNumber(String(label || ''))).filter(Boolean)
      : [],
    deliverySettings: mapDeliverySettingsRow(deliveryRow ?? joinedDelivery),
    loyaltySettings: mapLoyaltySettingsRow(loyaltyRow ?? joinedLoyalty),
    soundboxEnabled:
      typeof row.soundbox_enabled === 'boolean' ? row.soundbox_enabled : undefined,
    soundboxLanguage: row.soundbox_language ? String(row.soundbox_language) : undefined,
    qrDesign:
      rawQr && typeof rawQr === 'object' && Object.keys(rawQr).length > 0 ? rawQr : undefined,
    approvalStatus:
      row.approval_status === 'pending_approval' || row.approval_status === 'rejected'
        ? row.approval_status
        : 'approved',
    onboardedByAgentId: row.onboarded_by_agent_id ? String(row.onboarded_by_agent_id) : undefined,
    isBanned: typeof row.is_banned === 'boolean' ? row.is_banned : false,
    banReason: row.ban_reason ? String(row.ban_reason) : '',
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : '',
    approvedAt: row.approved_at ? String(row.approved_at) : undefined,
    avgRating:
      row.avg_rating !== null && row.avg_rating !== undefined ? toNum(row.avg_rating, 0) : 0,
    reviewCount:
      row.review_count !== null && row.review_count !== undefined
        ? Math.max(0, Math.floor(toNum(row.review_count, 0)))
        : 0,
    referralCode: row.referral_code ? String(row.referral_code).toUpperCase() : undefined,
    referredByStoreId: row.referred_by_store_id ? String(row.referred_by_store_id) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapProductRow(row: Row): Product {
  const hasStockCols =
    row.track_stock !== undefined ||
    row.stock_qty !== undefined ||
    row.stock_quantity !== undefined ||
    row.is_available !== undefined ||
    row.is_in_stock !== undefined;
  const unitLabel = String(row.unit || '1 pc');
  const inferred = inferUnitFromLabel(unitLabel);
  const unitType = normalizeUnitType(row.unit_type, unitLabel);
  const parsedUnitValue = toNum(row.unit_value, inferred.unitValue);
  const unitValue = parsedUnitValue > 0 ? roundStockNumber(parsedUnitValue) : inferred.unitValue;
  const trackStock = Boolean(row.track_stock);
  const rawStockQuantity =
    row.stock_quantity !== undefined && row.stock_quantity !== null
      ? toNum(row.stock_quantity, 0)
      : toNum(row.stock_qty, 0);
  const stockQuantity = Math.max(0, roundStockNumber(rawStockQuantity));
  const stockQty = Math.floor(stockQuantity);
  const lowStockThreshold = Math.max(0, roundStockNumber(toNum(row.low_stock_threshold, 5)));
  const baseInStock = Boolean(row.in_stock);
  const isAvailable =
    row.is_in_stock !== undefined && row.is_in_stock !== null
      ? Boolean(row.is_in_stock)
      : row.is_available !== undefined && row.is_available !== null
        ? Boolean(row.is_available)
        : baseInStock;
  const effectiveInStock =
    hasStockCols && trackStock
      ? isAvailable && stockQuantity > 0 && (row.unit_type ? stockQuantity + 1e-9 >= unitValue : true)
      : isAvailable && baseInStock;

  const foodType = normalizeFoodType(row.food_type, row.dietary);
  const dietary = foodTypeToDietary(foodType);

  return {
    id: String(row.id || ''),
    shopId: String(row.shop_id || ''),
    category: String(row.category || 'General'),
    name: String(row.name || ''),
    description: String(row.description || ''),
    price: toNum(row.price, 0),
    unit: unitLabel,
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    dietary,
    foodType,
    inStock: effectiveInStock,
    isInStock: effectiveInStock,
    isAvailable: effectiveInStock,
    trackStock: hasStockCols ? trackStock : false,
    unitType,
    unitValue,
    stockQty: hasStockCols ? stockQty : 0,
    stockQuantity: hasStockCols ? stockQuantity : 0,
    lowStockThreshold,
    isBestseller: Boolean(row.is_bestseller),
    searchTags: Array.isArray(row.search_tags)
      ? row.search_tags.map((t) => String(t).trim()).filter(Boolean)
      : typeof row.search_tags === 'string' && row.search_tags.trim()
        ? row.search_tags.split(',').map((t) => t.trim()).filter(Boolean)
        : undefined,
    localNames: Array.isArray(row.local_names)
      ? row.local_names.map((t) => String(t).trim()).filter(Boolean)
      : typeof row.local_names === 'string' && row.local_names.trim()
        ? row.local_names.split(',').map((t) => t.trim()).filter(Boolean)
        : undefined,
    variants: row.variants ? normalizeProductVariants(row.variants) : undefined,
  };
}

export function mapOfferRow(row: Row): OfferTemplate {
  const type = String(row.template_type || 'festival');
  const discountType: 'percent' | 'flat' = row.discount_type === 'flat' ? 'flat' : 'percent';
  const discountPercent = toNum(row.discount_percent, 0);
  const discountValue =
    row.discount_value !== null && row.discount_value !== undefined
      ? toNum(row.discount_value, discountPercent)
      : discountPercent;
  return {
    id: String(row.id || ''),
    shopId: String(row.shop_id || ''),
    templateType:
      type === 'weekend_combo' || type === 'free_delivery' || type === 'new_stock'
        ? type
        : 'festival',
    title: String(row.title || ''),
    discountPercent,
    discountType,
    discountValue,
    minOrderAmount: toNum(row.min_order_amount, 0),
    expiresAt: row.expires_at ? String(row.expires_at) : undefined,
    promoCode: String(row.promo_code || ''),
    messageBody: String(row.message_body || ''),
    isActive: Boolean(row.is_active),
  };
}

export function mapOrderRow(row: Row): Order {
  const rawItems = Array.isArray(row.items) ? (row.items as OrderItemSnapshot[]) : [];
  const rawStatus = String(row.status || 'new');
  const status: OrderStatus =
    rawStatus === 'preparing' ||
    rawStatus === 'out_for_delivery' ||
    rawStatus === 'delivered' ||
    rawStatus === 'cancelled'
      ? rawStatus
      : 'new';
  const rawFulfill = String(row.fulfillment_type || 'home_delivery');
  const fulfillmentType: FulfillmentType =
    rawFulfill === 'self_pickup' || rawFulfill === 'dine_in' ? rawFulfill : 'home_delivery';
  const paymentMethod: PaymentMethod = row.payment_method === 'upi' ? 'upi' : 'cod';
  const rawPayStatus = String(row.payment_status || '');
  const paymentStatus: OrderPaymentStatus =
    rawPayStatus === 'pending_verification' ||
    rawPayStatus === 'paid' ||
    rawPayStatus === 'verified' ||
    rawPayStatus === 'rejected' ||
    rawPayStatus === 'cod_pending'
      ? rawPayStatus
      : rawPayStatus === 'failed'
        ? 'rejected'
        : paymentMethod === 'upi'
          ? 'pending_verification'
          : 'cod_pending';

  return {
    id: String(row.id || ''),
    orderCode: String(row.order_code || ''),
    groupOrderId: row.group_order_id ? String(row.group_order_id) : undefined,
    shopId: String(row.shop_id || ''),
    customerName: String(row.customer_name || ''),
    customerPhone: String(row.customer_phone || ''),
    customerAddress: String(row.customer_address || ''),
    deliveryLat:
      row.delivery_lat !== null && row.delivery_lat !== undefined && Number.isFinite(Number(row.delivery_lat))
        ? Number(row.delivery_lat)
        : undefined,
    deliveryLng:
      row.delivery_lng !== null && row.delivery_lng !== undefined && Number.isFinite(Number(row.delivery_lng))
        ? Number(row.delivery_lng)
        : undefined,
    tableNumber: fulfillmentType === 'dine_in' && row.table_number ? String(row.table_number) : undefined,
    fulfillmentType,
    paymentMethod,
    paymentStatus,
    paymentRejectionNote: row.payment_rejection_note
      ? String(row.payment_rejection_note)
      : undefined,
    utrNumber: row.utr_number ? String(row.utr_number) : undefined,
    status,
    items: rawItems.map((item) => ({
      productId: String(item.productId || ''),
      name: String(item.name || ''),
      price: toNum(item.price, 0),
      quantity: Math.max(1, Math.floor(toNum(item.quantity, 1))),
      unit: String(item.unit || ''),
      dietary:
        item.dietary === 'veg' || item.dietary === 'non_veg' || item.dietary === 'egg'
          ? item.dietary
          : 'na',
    })),
    subtotal: toNum(row.subtotal, 0),
    deliveryFee: toNum(row.delivery_fee, 0),
    loyaltyPointsRedeemed: Math.max(0, Math.floor(toNum(row.loyalty_points_redeemed, 0))),
    loyaltyDiscount: toNum(row.loyalty_discount, 0),
    loyaltyPointsEarned: Math.max(0, Math.floor(toNum(row.loyalty_points_earned, 0))),
    promoCode: row.promo_code ? String(row.promo_code).toUpperCase() : undefined,
    discountAmount: toNum(row.discount_amount, 0),
    totalAmount: toNum(row.total_amount, 0),
    notes: row.notes ? String(row.notes) : undefined,
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : undefined,
    queuePosition:
      row.queue_position !== null && row.queue_position !== undefined
        ? Math.max(1, Math.floor(toNum(row.queue_position, 1)))
        : undefined,
    estimatedWaitMins:
      row.estimated_wait_mins !== null && row.estimated_wait_mins !== undefined
        ? Math.max(1, Math.floor(toNum(row.estimated_wait_mins, 15)))
        : undefined,
    queueDate: row.queue_date ? String(row.queue_date) : undefined,
    prepTimeMins:
      row.prep_time_mins !== null && row.prep_time_mins !== undefined
        ? Math.max(5, Math.floor(toNum(row.prep_time_mins, 15)))
        : undefined,
    kotPrinted: typeof row.kot_printed === 'boolean' ? row.kot_printed : false,
    stockDeducted: typeof row.stock_deducted === 'boolean' ? row.stock_deducted : false,
    stockRestored: typeof row.stock_restored === 'boolean' ? row.stock_restored : false,
    receiptUrl: row.receipt_url ? String(row.receipt_url) : null,
    receiptExpired: typeof row.receipt_expired === 'boolean' ? row.receipt_expired : false,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapCampaignRow(row: Row): Campaign {
  return {
    id: String(row.id || ''),
    shopId: String(row.shop_id || ''),
    shopSlug: String(row.shop_slug || ''),
    shopName: String(row.shop_name || ''),
    title: String(row.title || ''),
    subtitle: String(row.subtitle || ''),
    label: String(row.label || 'Featured'),
    ctaText: String(row.cta_text || 'Visit Store'),
    accentColor: String(row.accent_color || '#0B6E4F'),
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    billingType: row.billing_type === 'subscription' ? 'subscription' : 'paid',
    amountCharged: toNum(row.amount_charged, 0),
    paymentStatus:
      row.payment_status === 'paid' || row.payment_status === 'included'
        ? row.payment_status
        : 'pending',
    durationDays: Math.max(1, Math.floor(toNum(row.duration_days, 14))),
    startDate: String(row.start_date || new Date().toISOString().slice(0, 10)),
    endDate: String(row.end_date || new Date().toISOString().slice(0, 10)),
    isActive: Boolean(row.is_active),
    sortOrder: Math.floor(toNum(row.sort_order, 0)),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapLoyaltyAccountRow(row: Row): LoyaltyAccount {
  return {
    shopId: String(row.shop_id || ''),
    customerPhone: String(row.customer_phone || ''),
    customerName: String(row.customer_name || ''),
    pointsBalance: Math.max(0, Math.floor(toNum(row.points_balance, 0))),
    lifetimeEarned: Math.max(0, Math.floor(toNum(row.lifetime_earned, 0))),
    lifetimeRedeemed: Math.max(0, Math.floor(toNum(row.lifetime_redeemed, 0))),
    transactions: [],
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapSubscriptionPlanRow(row: Row): SubscriptionPlanRecord {
  const rawFeatures = Array.isArray(row.features) ? row.features : [];
  const rawCycle = String(row.billing_cycle || 'monthly');
  return {
    id: String(row.id || ''),
    name: String(row.name || ''),
    description: String(row.description || ''),
    priceInr: toNum(row.price_inr, 0),
    billingCycle: rawCycle === 'trial' || rawCycle === 'yearly' ? rawCycle : 'monthly',
    durationDays: Math.max(1, Math.floor(toNum(row.duration_days, 30))),
    maxProducts: Math.max(1, Math.floor(toNum(row.max_products, 100))),
    maxStaff:
      row.max_staff !== null && row.max_staff !== undefined
        ? Math.max(1, Math.floor(toNum(row.max_staff, 1)))
        : undefined,
    customThemesAllowed:
      typeof row.custom_themes_allowed === 'boolean' ? row.custom_themes_allowed : true,
    features: rawFeatures.map((f) => String(f)).filter(Boolean),
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    sortOrder: Math.floor(toNum(row.sort_order, 0)),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapSubscriptionPaymentRow(row: Row): SubscriptionPayment {
  const rawStatus = String(row.status || 'pending');
  const rawProvider = String(row.provider || 'razorpay');
  return {
    id: String(row.id || ''),
    shopId: String(row.shop_id || ''),
    shopName: String(row.shop_name || ''),
    planId: String(row.plan_id || ''),
    planName: String(row.plan_name || ''),
    amountInr: toNum(row.amount_inr, 0),
    status:
      rawStatus === 'paid' || rawStatus === 'failed' || rawStatus === 'simulated'
        ? rawStatus
        : 'pending',
    provider:
      rawProvider === 'razorpay_sandbox' || rawProvider === 'manual'
        ? rawProvider
        : 'razorpay',
    razorpayOrderId: row.razorpay_order_id ? String(row.razorpay_order_id) : undefined,
    razorpayPaymentId: row.razorpay_payment_id ? String(row.razorpay_payment_id) : undefined,
    periodStart: String(row.period_start || new Date().toISOString()),
    periodEnd: String(row.period_end || new Date().toISOString()),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

/* ------------------ Pure Server-Side Safety Recalculation ------------------ */

export interface SafeOrderInput {
  authoritativeProducts: Product[];
  requestedItems: Array<{ productId: string; quantity: number; variantId?: string }>;
  deliverySettings: DeliverySettings;
  loyaltySettings: LoyaltySettings;
  fulfillmentType: FulfillmentType;
  distanceKm?: number | null;
  availableLoyaltyPoints: number;
  requestedRedeemPoints: number;
}

export interface SafeOrderTotals {
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryFee: number;
  loyaltyPointsRedeemed: number;
  loyaltyDiscount: number;
  loyaltyPointsEarned: number;
  totalAmount: number;
}

/**
 * Recomputes order subtotal, delivery fee, loyalty discount, points earned,
 * and final total strictly from authoritative catalog prices and store rules.
 * Throws if any requested product does not exist or is out of stock.
 */
export function computeSafeOrderTotals(input: SafeOrderInput): SafeOrderTotals {
  const catalogById = new Map(input.authoritativeProducts.map((p) => [p.id, p]));
  const items: OrderItemSnapshot[] = [];
  let subtotal = 0;

  for (const req of input.requestedItems) {
    const qty = Math.floor(req.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const product = catalogById.get(req.productId);
    if (!product) {
      throw new Error('One or more items in your cart are no longer available.');
    }

    const selectedVariant = findProductVariant(product, req.variantId);
    if (selectedVariant) {
      if (!isVariantAvailable(product, selectedVariant)) {
        throw new Error(`"${product.name} (${selectedVariant.label})" is currently out of stock.`);
      }
      if (product.trackStock && typeof selectedVariant.stockQty === 'number' && qty > selectedVariant.stockQty) {
        throw new Error(
          `Only ${selectedVariant.stockQty} left in stock for "${product.name} (${selectedVariant.label})".`
        );
      }
      const unitPrice = Math.max(0, selectedVariant.price);
      subtotal += unitPrice * qty;
      items.push({
        productId: product.id,
        name: product.name,
        price: unitPrice,
        quantity: qty,
        unit: selectedVariant.label,
        dietary: product.dietary,
        variantId: selectedVariant.id,
        variantLabel: selectedVariant.label,
      });
      continue;
    }

    if (!product.inStock) {
      throw new Error(`"${product.name}" is currently out of stock.`);
    }
    if (product.trackStock) {
      const availUnits = getAvailableSellableUnits(product);
      if (availUnits <= 0) {
        throw new Error(`"${product.name}" is currently out of stock.`);
      }
      if (qty > availUnits) {
        const unitLabel = product.unitType
          ? formatStockWithUnit(product.stockQuantity ?? product.stockQty ?? 0, product.unitType)
          : `${availUnits}`;
        throw new Error(
          `Only ${availUnits} available (${unitLabel} in stock) for "${product.name}".`
        );
      }
    }
    const unitPrice = Math.max(0, product.price);
    subtotal += unitPrice * qty;
    items.push({
      productId: product.id,
      name: product.name,
      price: unitPrice,
      quantity: qty,
      unit: product.unit,
      dietary: product.dietary,
    });
  }

  if (items.length === 0) {
    throw new Error('Your cart is empty.');
  }

  const deliveryCalc = calculateDelivery(
    subtotal,
    input.deliverySettings,
    input.fulfillmentType,
    input.distanceKm
  );
  if (deliveryCalc.isOutsideDeliveryRange) {
    throw new Error(deliveryCalc.appliedRuleLabel || 'Your location is outside this store’s delivery range.');
  }
  if (!deliveryCalc.meetsMinOrder) {
    throw new Error(
      `Minimum order amount for delivery is ₹${Math.round(input.deliverySettings.minOrderAmount)}.`
    );
  }

  const loyaltyCalc = calculateLoyalty(
    subtotal,
    deliveryCalc.deliveryFee,
    input.availableLoyaltyPoints,
    input.requestedRedeemPoints,
    input.loyaltySettings
  );

  return {
    items,
    subtotal: Math.round(subtotal),
    deliveryFee: Math.round(deliveryCalc.deliveryFee),
    loyaltyPointsRedeemed: loyaltyCalc.redeemedPoints,
    loyaltyDiscount: Math.round(loyaltyCalc.discountInr),
    loyaltyPointsEarned: loyaltyCalc.pointsToEarn,
    totalAmount: Math.round(loyaltyCalc.finalPayable),
  };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/* ------------------ 1. Public Storefront & Hydration ------------------ */

export interface StorefrontPayload {
  shop: Shop;
  products: Product[];
  offers: OfferTemplate[];
}

export async function fetchStorefrontBySlug(
  slug: string,
  options?: { bypassCache?: boolean }
): Promise<StorefrontPayload | null> {
  const sb = supabase;
  if (!isSupabaseConfigured || !sb) return null;
  const cleanSlug = slug.toLowerCase();
  const cacheKey = `menu:${cleanSlug}`;
  if (options?.bypassCache) {
    invalidateCache(cacheKey);
  }

  return getOrFetchCached<StorefrontPayload | null>(cacheKey, MENU_CACHE_TTL_MS, async () => {
    let { data: shopRow, error: shopError } = await sb
      .from('shops')
      .select(PUBLIC_SHOP_SELECT)
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (shopError && isMissingOptionalShopColumnError(shopError)) {
      ({ data: shopRow, error: shopError } = await sb
        .from('shops')
        .select('*, delivery_settings(*), loyalty_settings(*)')
        .eq('slug', cleanSlug)
        .maybeSingle());
    }

    if (shopError) throw new Error(shopError.message);
    if (!shopRow) return null;

    const shop = mapShopRow(shopRow as Row);
    const [productsRes, offersRes] = await Promise.all([
      sb
        .from('products')
        .select(PUBLIC_PRODUCT_SELECT)
        .eq('shop_id', shop.id)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
      sb
        .from('offers')
        .select(PUBLIC_OFFER_SELECT)
        .eq('shop_id', shop.id)
        .eq('is_active', true),
    ]);

    let productsData: unknown[] | null = productsRes.data;
    let productsError = productsRes.error;
    if (productsError && isMissingOptionalProductColumnError(productsError)) {
      const legacyRes = await sb
        .from('products')
        .select(PUBLIC_PRODUCT_SELECT_LEGACY)
        .eq('shop_id', shop.id)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });
      productsData = legacyRes.data;
      productsError = legacyRes.error;
    }

    if (productsError) throw new Error(productsError.message);
    if (offersRes.error) throw new Error(offersRes.error.message);

    return {
      shop,
      products: (productsData || []).map((r) => mapProductRow(r as Row)),
      offers: (offersRes.data || []).map((r) => mapOfferRow(r as Row)),
    };
  });
}

export async function fetchPublicDirectory(options?: { bypassCache?: boolean }): Promise<{
  shops: Shop[];
  products: Product[];
  campaigns: Campaign[];
}> {
  const sb = supabase;
  if (!isSupabaseConfigured || !sb) {
    return { shops: [], products: [], campaigns: [] };
  }
  const cacheKey = 'stores:directory';
  if (options?.bypassCache) {
    invalidateCache(cacheKey);
  }

  return getOrFetchCached(cacheKey, STORES_LIST_TTL_MS, async () => {
    let shopsRes = await sb
      .from('shops')
      .select(PUBLIC_SHOP_SELECT)
      .order('created_at', { ascending: false });
    if (shopsRes.error && isMissingOptionalShopColumnError(shopsRes.error)) {
      shopsRes = await sb
        .from('shops')
        .select('*, delivery_settings(*), loyalty_settings(*)')
        .order('created_at', { ascending: false });
    }

    const [productsRes, campaignsRes] = await Promise.all([
      sb.from('products').select(PUBLIC_PRODUCT_SELECT).order('sort_order', { ascending: true }),
      sb.from('campaigns').select(PUBLIC_CAMPAIGN_SELECT).order('sort_order', { ascending: true }),
    ]);
    let productsData: unknown[] | null = productsRes.data;
    let productsError = productsRes.error;
    if (productsError && isMissingOptionalProductColumnError(productsError)) {
      const legacyRes = await sb
        .from('products')
        .select(PUBLIC_PRODUCT_SELECT_LEGACY)
        .order('sort_order', { ascending: true });
      productsData = legacyRes.data;
      productsError = legacyRes.error;
    }

    if (shopsRes.error) throw new Error(shopsRes.error.message);
    if (productsError) throw new Error(productsError.message);
    if (campaignsRes.error) throw new Error(campaignsRes.error.message);

    return {
      shops: (shopsRes.data || []).map((r) => mapShopRow(r as Row)),
      products: (productsData || []).map((r) => mapProductRow(r as Row)),
      campaigns: (campaignsRes.data || []).map((r) => mapCampaignRow(r as Row)),
    };
  });
}

/* ------------------ 2. Order Placement (with Safety Check) ------------------ */

export interface PlaceOrderApiInput {
  shopId: string;
  shopSlug: string;
  existingOrderCount: number;
  customOrderCode?: string;
  groupOrderId?: string;
  idempotencyKey?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  deliveryLat?: number;
  deliveryLng?: number;
  tableNumber?: string;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  utrNumber?: string;
  allowPendingUtr?: boolean;
  requestedItems: Array<{ productId: string; quantity: number; variantId?: string }>;
  distanceKm?: number | null;
  requestedRedeemPoints: number;
  promoCode?: string;
  discountAmount?: number;
  notes?: string;
}

export async function placeOrderInSupabase(input: PlaceOrderApiInput): Promise<Order> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const normPhone = normalizePhone(input.customerPhone);
  if (normPhone.length < 10) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }

  const queueDate = getIstQueueDate();

  // Re-fetch authoritative shop rules, active products, loyalty balance, and today's queue count
  let shopRes = await supabase
    .from('shops')
    .select(PUBLIC_SHOP_SELECT)
    .eq('id', input.shopId)
    .single();
  if (shopRes.error && isMissingOptionalShopColumnError(shopRes.error)) {
    shopRes = await supabase
      .from('shops')
      .select('*, delivery_settings(*), loyalty_settings(*)')
      .eq('id', input.shopId)
      .single();
  }

  const [productsRes, loyaltyRes, todayQueueRes] = await Promise.all([
    supabase
      .from('products')
      .select(PUBLIC_PRODUCT_SELECT)
      .eq('shop_id', input.shopId),
    supabase
      .from('loyalty_accounts')
      .select('points_balance')
      .eq('shop_id', input.shopId)
      .eq('customer_phone', normPhone)
      .maybeSingle(),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', input.shopId)
      .eq('queue_date', queueDate),
  ]);

  let productsData: unknown[] | null = productsRes.data;
  let productsError = productsRes.error;
  if (productsError && isMissingOptionalProductColumnError(productsError)) {
    const legacyRes = await supabase
      .from('products')
      .select(PUBLIC_PRODUCT_SELECT_LEGACY)
      .eq('shop_id', input.shopId);
    productsData = legacyRes.data;
    productsError = legacyRes.error;
  }

  if (shopRes.error || !shopRes.data) {
    throw new Error(shopRes.error?.message || 'Store not found.');
  }
  const shop = mapShopRow(shopRes.data as Row);
  const openStatus = getStoreOpenStatus(shop);
  if (!openStatus.isOpenNow) {
    throw new Error(openStatus.bannerText || 'This store is not accepting new orders right now.');
  }
  if (productsError) throw new Error(productsError.message);

  const authoritativeProducts = (productsData || []).map((r) => mapProductRow(r as Row));
  let availablePoints = loyaltyRes.data ? toNum((loyaltyRes.data as Row).points_balance, 0) : 0;
  // Anonymous shoppers cannot SELECT loyalty_accounts directly under RLS; use the narrow RPC.
  if (availablePoints <= 0 && input.requestedRedeemPoints > 0) {
    const rpcAccount = await fetchCustomerLoyaltyBalanceInSupabase(input.shopId, normPhone);
    if (rpcAccount) {
      availablePoints = Math.max(0, rpcAccount.pointsBalance);
    }
  }
  const activeTodayAhead =
    !todayQueueRes.error && typeof todayQueueRes.count === 'number'
      ? todayQueueRes.count
      : 0;
  const queuePosition = activeTodayAhead + 1;
  const estimatedWaitMins = estimateWaitMinutes(
    activeTodayAhead,
    shop.deliverySettings.estimatedTimeMinutes,
    shop.busyModeExtraMins || 0
  );

  const safeTotals = computeSafeOrderTotals({
    authoritativeProducts,
    requestedItems: input.requestedItems,
    deliverySettings: shop.deliverySettings,
    loyaltySettings: shop.loyaltySettings,
    fulfillmentType: input.fulfillmentType,
    distanceKm: input.distanceKm,
    availableLoyaltyPoints: availablePoints,
    requestedRedeemPoints: input.requestedRedeemPoints,
  });

  let orderCode =
    input.customOrderCode?.trim() || generateOrderCode(shop.slug, input.existingOrderCount);
  const paymentStatus: OrderPaymentStatus =
    input.paymentMethod === 'upi' ? 'pending_verification' : 'cod_pending';
  const cleanUtr =
    input.paymentMethod === 'upi'
      ? (input.utrNumber || '').trim().replace(/[\s-]+/g, '') || null
      : null;

  if (
    input.paymentMethod === 'upi' &&
    !input.allowPendingUtr &&
    (!cleanUtr || !/^\d{12}$/.test(cleanUtr))
  ) {
    throw new Error('Please enter the valid 12-digit UTR number from your UPI app');
  }

  const hasDeliveryCoords =
    input.fulfillmentType === 'home_delivery' &&
    typeof input.deliveryLat === 'number' &&
    typeof input.deliveryLng === 'number' &&
    Number.isFinite(input.deliveryLat) &&
    Number.isFinite(input.deliveryLng);

  const clientOrderId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `00000000-0000-4000-8000-${String(Date.now()).padStart(12, '0').slice(-12)}`;

  const cleanPromoCode = (input.promoCode || '').trim().toUpperCase() || null;
  const safePromoDiscount = cleanPromoCode
    ? Math.min(safeTotals.totalAmount, Math.max(0, Math.round(Number(input.discountAmount || 0))))
    : 0;
  const finalPayableAmount = Math.max(0, Math.round(safeTotals.totalAmount - safePromoDiscount));

  const baseOrderPayload: Record<string, unknown> = {
    order_code: orderCode,
    shop_id: shop.id,
    customer_name: input.customerName.trim(),
    customer_phone: normPhone,
    customer_address: input.customerAddress.trim(),
    table_number: input.fulfillmentType === 'dine_in' ? (input.tableNumber?.trim() || null) : null,
    fulfillment_type: input.fulfillmentType,
    payment_method: input.paymentMethod,
    payment_status: paymentStatus,
    utr_number: cleanUtr,
    status: 'new',
    items: safeTotals.items,
    subtotal: safeTotals.subtotal,
    delivery_fee: safeTotals.deliveryFee,
    loyalty_points_redeemed: safeTotals.loyaltyPointsRedeemed,
    loyalty_discount: safeTotals.loyaltyDiscount,
    loyalty_points_earned: safeTotals.loyaltyPointsEarned,
    total_amount: finalPayableAmount,
    notes: input.notes?.trim() || '',
  };
  const extendedOrderPayload: Record<string, unknown> = {
    ...baseOrderPayload,
    ...(cleanPromoCode ? { promo_code: cleanPromoCode, discount_amount: safePromoDiscount } : {}),
    ...(hasDeliveryCoords
      ? { delivery_lat: input.deliveryLat, delivery_lng: input.deliveryLng }
      : {}),
    ...(input.groupOrderId ? { group_order_id: input.groupOrderId } : {}),
    ...(input.idempotencyKey ? { idempotency_key: input.idempotencyKey } : {}),
    queue_position: queuePosition,
    estimated_wait_mins: estimatedWaitMins,
    queue_date: queueDate,
  };

  const isSelectRlsBlocked = (err: { code?: string; message?: string } | null) => {
    if (!err) return false;
    const msg = `${err.message || ''}`.toLowerCase();
    return (
      err.code === '42501' ||
      msg.includes('row-level security') ||
      msg.includes('permission denied')
    );
  };

  const isOrderCodeCollision = (err: { code?: string; message?: string; details?: string } | null) => {
    if (!err || err.code !== '23505') return false;
    return /order_code/i.test(`${err.message || ''} ${err.details || ''}`);
  };

  let activePayload = extendedOrderPayload;

  const applyOrderCode = (nextCode: string) => {
    orderCode = nextCode;
    baseOrderPayload.order_code = nextCode;
    extendedOrderPayload.order_code = nextCode;
    activePayload.order_code = nextCode;
  };

  const formatInsertError = (err: { code?: string; message?: string; details?: string; hint?: string } | null) => {
    if (!err) return 'Failed to place order. Please try again.';
    const parts = [err.message || 'Failed to place order.'];
    if (err.hint && !parts[0].includes(err.hint)) parts.push(`Hint: ${err.hint}`);
    if (err.code) parts.push(`(Code: ${err.code})`);
    return parts.join(' ');
  };

  const MAX_ORDER_CODE_RETRIES = 3;
  let inserted: unknown = null;
  let insertError: { code?: string; message?: string; details?: string; hint?: string } | null = null;

  for (let attempt = 0; attempt <= MAX_ORDER_CODE_RETRIES; attempt++) {
    if (attempt > 0) {
      const nextCode = generateOrderCode(shop.slug, input.existingOrderCount + attempt);
      console.warn('[placeOrderInSupabase] order_code collision, retrying with new code:', {
        previousOrderCode: orderCode,
        nextOrderCode: nextCode,
        attempt,
      });
      applyOrderCode(nextCode);
    }

    ({ data: inserted, error: insertError } = await supabase
      .from('orders')
      .insert(activePayload)
      .select('*')
      .single());

    if (insertError && isMissingOptionalOrderColumnError(insertError) && activePayload !== baseOrderPayload) {
      activePayload = baseOrderPayload;
      ({ data: inserted, error: insertError } = await supabase
        .from('orders')
        .insert(baseOrderPayload)
        .select('*')
        .single());
    }

    if (isOrderCodeCollision(insertError) && attempt < MAX_ORDER_CODE_RETRIES) {
      continue;
    }
    break;
  }

  if (insertError) {
    console.error('[placeOrderInSupabase] Initial order insert failed:', {
      code: insertError.code,
      message: insertError.message,
      details: insertError.details,
      hint: insertError.hint,
      shopId: shop.id,
      orderCode,
    });
  }

  // Duplicate UTR violation (unique partial index on orders(utr_number))
  if (
    insertError &&
    insertError.code === '23505' &&
    /utr/i.test(`${insertError.message || ''} ${insertError.details || ''}`)
  ) {
    throw new Error(
      'This 12-digit UTR number has already been used for another order. Please check and enter a unique transaction UTR.'
    );
  }

  // Duplicate idempotency key hit — fetch and return the already-created order instead of duplicating
  if (insertError && insertError.code === '23505' && input.idempotencyKey) {
    const existingRes = await supabase
      .from('orders')
      .select('*')
      .eq('idempotency_key', input.idempotencyKey)
      .maybeSingle();
    if (existingRes.data) {
      return mapOrderRow(existingRes.data as Row);
    }
  }

  // Fallback 2: when anon has INSERT permission but not SELECT (RETURNING * triggers 42501),
  // insert using a client-generated UUID without .select('*') so checkout succeeds immediately.
  if (insertError && isSelectRlsBlocked(insertError)) {
    let blindRes: { error: { code?: string; message?: string; details?: string; hint?: string } | null } = {
      error: null,
    };
    for (let attempt = 0; attempt <= MAX_ORDER_CODE_RETRIES; attempt++) {
      if (attempt > 0) {
        applyOrderCode(generateOrderCode(shop.slug, input.existingOrderCount + attempt));
      }
      blindRes = await supabase
        .from('orders')
        .insert({ id: clientOrderId, ...activePayload });
      if (
        blindRes.error &&
        isMissingOptionalOrderColumnError(blindRes.error) &&
        activePayload !== baseOrderPayload
      ) {
        activePayload = baseOrderPayload;
        blindRes = await supabase
          .from('orders')
          .insert({ id: clientOrderId, ...baseOrderPayload });
      }
      if (isOrderCodeCollision(blindRes.error) && attempt < MAX_ORDER_CODE_RETRIES) {
        continue;
      }
      break;
    }
    if (!blindRes.error) {
      invalidateCachePrefix('stores:');
      invalidateCachePrefix('menu:');
      return {
        id: clientOrderId,
        orderCode,
        groupOrderId: input.groupOrderId,
        shopId: shop.id,
        customerName: input.customerName.trim(),
        customerPhone: normPhone,
        customerAddress: input.customerAddress.trim(),
        deliveryLat: hasDeliveryCoords ? input.deliveryLat : undefined,
        deliveryLng: hasDeliveryCoords ? input.deliveryLng : undefined,
        tableNumber:
          input.fulfillmentType === 'dine_in' ? (input.tableNumber?.trim() || undefined) : undefined,
        fulfillmentType: input.fulfillmentType,
        paymentMethod: input.paymentMethod,
        paymentStatus,
        utrNumber: cleanUtr || undefined,
        status: 'new',
        items: safeTotals.items,
        subtotal: safeTotals.subtotal,
        deliveryFee: safeTotals.deliveryFee,
        loyaltyPointsRedeemed: safeTotals.loyaltyPointsRedeemed,
        loyaltyDiscount: safeTotals.loyaltyDiscount,
        loyaltyPointsEarned: safeTotals.loyaltyPointsEarned,
        promoCode: cleanPromoCode || undefined,
        discountAmount: safePromoDiscount,
        totalAmount: finalPayableAmount,
        notes: input.notes?.trim() || undefined,
        idempotencyKey: input.idempotencyKey,
        queuePosition,
        estimatedWaitMins,
        queueDate,
        createdAt: new Date().toISOString(),
      };
    }
    console.error('[placeOrderInSupabase] Fallback insert without RETURNING failed:', {
      code: blindRes.error.code,
      message: blindRes.error.message,
      details: blindRes.error.details,
      hint: blindRes.error.hint,
      orderCode,
    });
    insertError = blindRes.error;
  }

  if (insertError || !inserted) {
    if (
      insertError?.code === '23505' &&
      /utr/i.test(`${insertError.message || ''} ${insertError.details || ''}`)
    ) {
      throw new Error(
        'This 12-digit UTR number has already been used for another order. Please check and enter a unique transaction UTR.'
      );
    }
    throw new Error(formatInsertError(insertError));
  }

  const mapped = mapOrderRow(inserted as Row);
  // Stock is NOT deducted on order placement — only when the order is marked 'delivered'
  invalidateCachePrefix('stores:');
  invalidateCachePrefix('menu:');
  return {
    ...mapped,
    promoCode: mapped.promoCode || cleanPromoCode || undefined,
    discountAmount: mapped.discountAmount || safePromoDiscount,
    deliveryLat: mapped.deliveryLat ?? (hasDeliveryCoords ? input.deliveryLat : undefined),
    deliveryLng: mapped.deliveryLng ?? (hasDeliveryCoords ? input.deliveryLng : undefined),
    groupOrderId: mapped.groupOrderId || input.groupOrderId,
    idempotencyKey: mapped.idempotencyKey || input.idempotencyKey,
    queuePosition: mapped.queuePosition || queuePosition,
    estimatedWaitMins: mapped.estimatedWaitMins || estimatedWaitMins,
    queueDate: mapped.queueDate || queueDate,
  };
}

/* ------------------ 3. Shop Owner Dashboard API ------------------ */

export async function fetchOwnerShopData(shopId: string): Promise<{
  products: Product[];
  orders: Order[];
  offers: OfferTemplate[];
  loyaltyAccounts: LoyaltyAccount[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { products: [], orders: [], offers: [], loyaltyAccounts: [] };
  }

  const [productsRes, ordersRes, offersRes, loyaltyRes] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('shop_id', shopId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false }),
    supabase
      .from('orders')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false }),
    supabase
      .from('offers')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false }),
    supabase
      .from('loyalty_accounts')
      .select('*')
      .eq('shop_id', shopId)
      .order('updated_at', { ascending: false }),
  ]);

  if (productsRes.error) throw new Error(productsRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);
  if (offersRes.error) throw new Error(offersRes.error.message);
  if (loyaltyRes.error) throw new Error(loyaltyRes.error.message);

  return {
    products: (productsRes.data || []).map((r) => mapProductRow(r as Row)),
    orders: (ordersRes.data || []).map((r) => mapOrderRow(r as Row)),
    offers: (offersRes.data || []).map((r) => mapOfferRow(r as Row)),
    loyaltyAccounts: (loyaltyRes.data || []).map((r) => mapLoyaltyAccountRow(r as Row)),
  };
}

export async function createProductInSupabase(product: Product): Promise<Product> {
  if (!isSupabaseConfigured || !supabase) return product;
  const trackStock = Boolean(product.trackStock);
  const inferred = inferUnitFromLabel(product.unit);
  const unitType = normalizeUnitType(product.unitType, product.unit);
  const unitValue =
    typeof product.unitValue === 'number' && Number.isFinite(product.unitValue) && product.unitValue > 0
      ? roundStockNumber(product.unitValue)
      : inferred.unitValue;
  const stockQuantity = Math.max(
    0,
    roundStockNumber(
      typeof product.stockQuantity === 'number'
        ? product.stockQuantity
        : Number(product.stockQty ?? 0)
    )
  );
  const stockQty = Math.floor(stockQuantity);
  const lowStockThreshold = Math.max(0, roundStockNumber(Number(product.lowStockThreshold ?? 5)));
  const effectiveAvailable = trackStock ? stockQuantity > 0 && product.inStock : product.inStock;
  const foodType = normalizeFoodType(product.foodType, product.dietary);
  const dietary = foodTypeToDietary(foodType);

  const basePayload: Record<string, unknown> = {
    shop_id: product.shopId,
    category: product.category,
    name: product.name,
    description: product.description,
    price: product.price,
    unit: product.unit,
    image_url: product.imageUrl || null,
    dietary: dietary === 'egg' ? 'non_veg' : dietary,
    in_stock: effectiveAvailable,
    is_bestseller: Boolean(product.isBestseller),
  };
  if (isUuid(product.id)) basePayload.id = product.id;

  const normalizedVariants = product.variants ? normalizeProductVariants(product.variants) : [];
  const legacyExtendedPayload: Record<string, unknown> = {
    ...basePayload,
    track_stock: trackStock,
    stock_qty: stockQty,
    low_stock_threshold: lowStockThreshold,
    is_available: effectiveAvailable,
    variants: normalizedVariants,
  };
  const fullPayload: Record<string, unknown> = {
    ...legacyExtendedPayload,
    dietary,
    unit_type: unitType,
    unit_value: unitValue,
    stock_quantity: stockQuantity,
    is_in_stock: effectiveAvailable,
    food_type: foodType,
  };

  let { data, error } = await supabase
    .from('products')
    .insert(fullPayload)
    .select('*')
    .single();
  if (error && (isMissingOptionalProductColumnError(error) || String(error.message || '').includes('products_dietary_check'))) {
    ({ data, error } = await supabase
      .from('products')
      .insert(legacyExtendedPayload)
      .select('*')
      .single());
  }
  if (error && isMissingOptionalProductColumnError(error)) {
    const noVariantsPayload = { ...legacyExtendedPayload };
    delete noVariantsPayload.variants;
    ({ data, error } = await supabase
      .from('products')
      .insert(noVariantsPayload)
      .select('*')
      .single());
  }
  if (error && isMissingOptionalProductColumnError(error)) {
    ({ data, error } = await supabase
      .from('products')
      .insert(basePayload)
      .select('*')
      .single());
  }
  if (error || !data) throw new Error(error?.message || 'Failed to add product.');
  invalidateCachePrefix('stores:');
  invalidateCachePrefix('menu:');
  return mapProductRow(data as Row);
}

export async function updateProductInSupabase(product: Product): Promise<Product> {
  if (!isSupabaseConfigured || !supabase) return product;
  const trackStock = Boolean(product.trackStock);
  const inferred = inferUnitFromLabel(product.unit);
  const unitType = normalizeUnitType(product.unitType, product.unit);
  const unitValue =
    typeof product.unitValue === 'number' && Number.isFinite(product.unitValue) && product.unitValue > 0
      ? roundStockNumber(product.unitValue)
      : inferred.unitValue;
  const stockQuantity = Math.max(
    0,
    roundStockNumber(
      typeof product.stockQuantity === 'number'
        ? product.stockQuantity
        : Number(product.stockQty ?? 0)
    )
  );
  const stockQty = Math.floor(stockQuantity);
  const lowStockThreshold = Math.max(0, roundStockNumber(Number(product.lowStockThreshold ?? 5)));
  const effectiveAvailable = trackStock ? stockQuantity > 0 && product.inStock : product.inStock;
  const foodType = normalizeFoodType(product.foodType, product.dietary);
  const dietary = foodTypeToDietary(foodType);

  const baseUpdate: Record<string, unknown> = {
    category: product.category,
    name: product.name,
    description: product.description,
    price: product.price,
    unit: product.unit,
    image_url: product.imageUrl || null,
    dietary: dietary === 'egg' ? 'non_veg' : dietary,
    in_stock: effectiveAvailable,
    is_bestseller: Boolean(product.isBestseller),
    updated_at: new Date().toISOString(),
  };

  const normalizedVariants = product.variants ? normalizeProductVariants(product.variants) : [];
  const legacyExtendedUpdate: Record<string, unknown> = {
    ...baseUpdate,
    track_stock: trackStock,
    stock_qty: stockQty,
    low_stock_threshold: lowStockThreshold,
    is_available: effectiveAvailable,
    variants: normalizedVariants,
  };
  const fullUpdate: Record<string, unknown> = {
    ...legacyExtendedUpdate,
    dietary,
    unit_type: unitType,
    unit_value: unitValue,
    stock_quantity: stockQuantity,
    is_in_stock: effectiveAvailable,
    food_type: foodType,
  };

  let { data, error } = await supabase
    .from('products')
    .update(fullUpdate)
    .eq('id', product.id)
    .select('*')
    .single();
  if (error && (isMissingOptionalProductColumnError(error) || String(error.message || '').includes('products_dietary_check'))) {
    ({ data, error } = await supabase
      .from('products')
      .update(legacyExtendedUpdate)
      .eq('id', product.id)
      .select('*')
      .single());
  }
  if (error && isMissingOptionalProductColumnError(error)) {
    const noVariantsUpdate = { ...legacyExtendedUpdate };
    delete noVariantsUpdate.variants;
    ({ data, error } = await supabase
      .from('products')
      .update(noVariantsUpdate)
      .eq('id', product.id)
      .select('*')
      .single());
  }
  if (error && isMissingOptionalProductColumnError(error)) {
    ({ data, error } = await supabase
      .from('products')
      .update(baseUpdate)
      .eq('id', product.id)
      .select('*')
      .single());
  }
  if (error || !data) throw new Error(error?.message || 'Failed to update product.');
  invalidateCachePrefix('stores:');
  invalidateCachePrefix('menu:');
  return mapProductRow(data as Row);
}

export async function toggleProductStockInSupabase(
  productId: string,
  inStock: boolean
): Promise<Product | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  let { data, error } = await supabase
    .from('products')
    .update({
      in_stock: inStock,
      is_available: inStock,
      is_in_stock: inStock,
      updated_at: new Date().toISOString(),
    })
    .eq('id', productId)
    .select('*')
    .single();
  if (error && isMissingOptionalProductColumnError(error)) {
    ({ data, error } = await supabase
      .from('products')
      .update({ in_stock: inStock, is_available: inStock, updated_at: new Date().toISOString() })
      .eq('id', productId)
      .select('*')
      .single());
  }
  if (error && isMissingOptionalProductColumnError(error)) {
    ({ data, error } = await supabase
      .from('products')
      .update({ in_stock: inStock, updated_at: new Date().toISOString() })
      .eq('id', productId)
      .select('*')
      .single());
  }
  if (error || !data) throw new Error(error?.message || 'Failed to update stock status.');
  invalidateCachePrefix('stores:');
  invalidateCachePrefix('menu:');
  return mapProductRow(data as Row);
}

export async function deleteProductInSupabase(productId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('products').delete().eq('id', productId);
  if (error) throw new Error(error.message);
  invalidateCachePrefix('stores:');
  invalidateCachePrefix('menu:');
}

export async function updateOrderStatusInSupabase(
  orderId: string,
  status: OrderStatus
): Promise<Order | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('orders')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Failed to update order status.');
  return mapOrderRow(data as Row);
}

export async function updateOrderPaymentStatusInSupabase(
  orderId: string,
  paymentStatus: OrderPaymentStatus,
  options?: { rejectionNote?: string; nextOrderStatus?: OrderStatus }
): Promise<Order | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    payment_status: paymentStatus,
    updated_at: nowIso,
  };
  if (options?.nextOrderStatus) {
    payload.status = options.nextOrderStatus;
  }
  if (options?.rejectionNote !== undefined) {
    payload.payment_rejection_note = options.rejectionNote.trim() || null;
  }

  let { data, error } = await supabase
    .from('orders')
    .update(payload)
    .eq('id', orderId)
    .select('*')
    .single();

  // Pre-migration fallback if optional payment_rejection_note column is absent
  if (error && isMissingOptionalOrderColumnError(error) && 'payment_rejection_note' in payload) {
    delete payload.payment_rejection_note;
    ({ data, error } = await supabase
      .from('orders')
      .update(payload)
      .eq('id', orderId)
      .select('*')
      .single());
  }

  // Pre-migration fallback if 'paid' is not yet added to order_payment_status enum
  if (
    error &&
    paymentStatus === 'paid' &&
    (error.code === '22P02' || /invalid input value for enum/i.test(error.message || ''))
  ) {
    payload.payment_status = 'verified';
    ({ data, error } = await supabase
      .from('orders')
      .update(payload)
      .eq('id', orderId)
      .select('*')
      .single());
  }

  if (error || !data) throw new Error(error?.message || 'Failed to update payment status.');
  return mapOrderRow(data as Row);
}

export async function submitOrderUtrInSupabase(
  orderId: string,
  utrNumber: string
): Promise<Order | null> {
  if (!isSupabaseConfigured || !supabase || !isUuid(orderId)) return null;
  const clean = utrNumber.trim().replace(/[\s-]+/g, '');
  if (!/^\d{12}$/.test(clean)) {
    throw new Error('Please enter the valid 12-digit UTR number from your UPI app');
  }
  const payload: Record<string, unknown> = {
    utr_number: clean,
    payment_status: 'pending_verification',
    payment_rejection_note: null,
    updated_at: new Date().toISOString(),
  };
  let { data, error } = await supabase
    .from('orders')
    .update(payload)
    .eq('id', orderId)
    .select('*')
    .single();
  if (error && isMissingOptionalOrderColumnError(error) && 'payment_rejection_note' in payload) {
    delete payload.payment_rejection_note;
    ({ data, error } = await supabase
      .from('orders')
      .update(payload)
      .eq('id', orderId)
      .select('*')
      .single());
  }
  if (error || !data) {
    if (error?.code === '23505' && /utr/i.test(`${error.message || ''} ${error.details || ''}`)) {
      throw new Error(
        'This 12-digit UTR number has already been used for another order. Please check and enter a unique transaction UTR.'
      );
    }
    throw new Error(error?.message || 'Could not update UTR proof in database.');
  }
  return mapOrderRow(data as Row);
}

function isMissingLookupRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const msg = (error.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    (msg.includes('lookup_order_by_code') &&
      (msg.includes('does not exist') || msg.includes('could not find')))
  );
}

function escapePostgrestLikeValue(value: string): string {
  return value.replace(/[%_\\,()*]/g, '').trim();
}

export async function fetchCustomerOrdersInSupabase(params: {
  phone?: string;
  groupOrderId?: string;
  query?: string;
}): Promise<Order[]> {
  if (!isSupabaseConfigured || !supabase) return [];

  const normPhone = params.phone ? normalizePhone(params.phone) : '';
  const hasPhone = normPhone.length >= 10;
  const rawQuery = normalizeOrderLookupQuery(params.query ?? params.groupOrderId ?? '');
  const isUuid = rawQuery ? isUuidString(rawQuery) : false;

  if (!hasPhone && !rawQuery) return [];
  if (!hasPhone && !isUuid && rawQuery.length < 3) return [];

  // Primary path: safe SECURITY DEFINER RPC (works for anonymous customers without opening orders table)
  const rpcRes = await supabase.rpc('lookup_order_by_code', {
    p_query: rawQuery || null,
    p_phone: hasPhone ? normPhone : null,
  });

  if (!rpcRes.error) {
    const rows = Array.isArray(rpcRes.data) ? rpcRes.data : [];
    return rows.map((r) => mapOrderRow(r as Row));
  }

  if (!isMissingLookupRpcError(rpcRes.error)) {
    console.error('[ORDER_LOOKUP_RPC_ERROR]', rpcRes.error);
    throw new Error(rpcRes.error.message || 'Unable to look up order right now.');
  }

  const client = supabase;
  // Fallback path (only if lookup_order_by_code RPC has not been applied in Supabase yet)
  const runFallbackQuery = async (includeGroupColumn: boolean) => {
    let q = client.from('orders').select('*');
    if (hasPhone) {
      q = q.eq('customer_phone', normPhone);
    }
    if (isUuid) {
      // Exact UUID match only — never run ILIKE on a UUID column
      q = q.eq('id', rawQuery);
    } else if (rawQuery) {
      const safe = escapePostgrestLikeValue(rawQuery);
      if (!safe) return { data: [], error: null };
      if (includeGroupColumn) {
        q = q.or(`order_code.ilike.%${safe}%,group_order_id.ilike.%${safe}%`);
      } else {
        q = q.ilike('order_code', `%${safe}%`);
      }
    }
    return q.order('created_at', { ascending: false }).limit(40);
  };

  let res = await runFallbackQuery(true);
  if (res.error && isMissingGroupOrderColumnError(res.error)) {
    res = await runFallbackQuery(false);
  }

  if (res.error) {
    console.error('[ORDER_LOOKUP_ERROR]', res.error);
    throw new Error(res.error.message || 'Unable to look up order right now.');
  }

  return (res.data || []).map((r) => mapOrderRow(r as Row));
}

export async function updateDeliverySettingsInSupabase(
  shopId: string,
  settings: DeliverySettings
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const baseRow = {
    shop_id: shopId,
    min_order_amount: settings.minOrderAmount,
    free_delivery_above: settings.freeDeliveryAbove,
    delivery_fee_below_threshold: settings.deliveryFeeBelowThreshold,
    home_delivery_enabled: settings.homeDeliveryEnabled,
    self_pickup_enabled: settings.selfPickupEnabled,
    dine_in_enabled: settings.dineInEnabled,
    estimated_time_minutes: settings.estimatedTimeMinutes,
    updated_at: new Date().toISOString(),
  };
  const extendedRow = {
    ...baseRow,
    pricing_mode: settings.pricingMode || 'flat',
    delivery_slabs: normalizeDeliverySlabs(settings.deliverySlabs),
    base_delivery_fee: Math.max(0, Number(settings.baseDeliveryFee) || 0),
    per_km_charge: Math.max(0, Number(settings.perKmCharge) || 0),
    base_included_km: Math.max(0, Number(settings.baseIncludedKm) || 0),
    max_delivery_km:
      typeof settings.maxDeliveryKm === 'number' && settings.maxDeliveryKm > 0
        ? settings.maxDeliveryKm
        : null,
  };
  let { error } = await supabase.from('delivery_settings').upsert(extendedRow);
  if (error && isMissingOptionalShopColumnError(error)) {
    ({ error } = await supabase.from('delivery_settings').upsert(baseRow));
  }
  if (error) throw new Error(error.message);
}

export async function fetchCustomerLoyaltyBalanceInSupabase(
  shopId: string,
  phone: string
): Promise<LoyaltyAccount | null> {
  if (!isSupabaseConfigured || !supabase || !isUuid(shopId)) return null;
  const normPhone = normalizePhone(phone);
  if (normPhone.length < 10) return null;
  try {
    const { data, error } = await supabase.rpc('get_customer_loyalty_balance', {
      p_shop_id: shopId,
      p_phone: normPhone,
    });
    if (!error && Array.isArray(data) && data.length > 0) {
      return mapLoyaltyAccountRow(data[0] as Row);
    }
    // Fallback direct lookup when running as authenticated owner/admin before migration runs
    const fallbackRes = await supabase
      .from('loyalty_accounts')
      .select('*')
      .eq('shop_id', shopId)
      .eq('customer_phone', normPhone)
      .maybeSingle();
    if (!fallbackRes.error && fallbackRes.data) {
      return mapLoyaltyAccountRow(fallbackRes.data as Row);
    }
    return null;
  } catch {
    return null;
  }
}

export async function updateLoyaltySettingsInSupabase(
  shopId: string,
  settings: LoyaltySettings
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const baseRow = {
    shop_id: shopId,
    enabled: Boolean(settings.enabled),
    points_per_100: Math.max(0, Number(settings.pointsPer100) || 0),
    point_value_inr: Math.max(0.01, Number(settings.pointValueInr) || 1),
    min_points_to_redeem: Math.max(0, Math.floor(Number(settings.minPointsToRedeem) || 0)),
    max_redeem_percent: Math.min(100, Math.max(0, Math.floor(Number(settings.maxRedeemPercent) || 0))),
    updated_at: new Date().toISOString(),
  };
  const extendedRow = {
    ...baseRow,
    min_order_to_earn: Math.max(0, Number(settings.minOrderToEarn) || 0),
    min_order_to_redeem: Math.max(0, Number(settings.minOrderToRedeem) || 0),
    max_redeem_inr_per_order: Math.max(0, Number(settings.maxRedeemInrPerOrder) || 0),
    max_points_per_order: Math.max(0, Math.floor(Number(settings.maxPointsPerOrder) || 0)),
  };
  let { error } = await supabase.from('loyalty_settings').upsert(extendedRow);
  if (error && isMissingOptionalShopColumnError(error)) {
    ({ error } = await supabase.from('loyalty_settings').upsert(baseRow));
  }
  if (error) throw new Error(error.message);
}

export async function saveOfferInSupabase(offer: OfferTemplate): Promise<OfferTemplate> {
  if (!isSupabaseConfigured || !supabase) return offer;
  const row: Record<string, unknown> = {
    shop_id: offer.shopId,
    template_type: offer.templateType,
    title: offer.title,
    discount_percent: offer.discountPercent,
    promo_code: offer.promoCode,
    message_body: offer.messageBody,
    is_active: offer.isActive,
    updated_at: new Date().toISOString(),
  };
  if (isUuid(offer.id)) row.id = offer.id;

  const { data, error } = await supabase
    .from('offers')
    .upsert(row)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Failed to save offer template.');
  return mapOfferRow(data as Row);
}

export async function updateShopProfileInSupabase(shop: Shop): Promise<Shop> {
  if (!isSupabaseConfigured || !supabase) return shop;
  const basePayload: Record<string, unknown> = {
    slug: shop.slug,
    name: shop.name,
    tagline: shop.tagline,
    business_type: shop.businessType,
    theme_color: shop.themeColor,
    theme_id: shop.themeId || null,
    theme_config: shop.themeConfig || {},
    hero_image_url: shop.heroImageUrl || null,
    phone_whatsapp: shop.phoneWhatsApp,
    upi_id: shop.upiId,
    address: shop.address,
    is_open: shop.isOpen,
    status: shop.status,
    plan: shop.plan,
    plan_id: shop.planId && isUuid(shop.planId) ? shop.planId : null,
    plan_expires_at: shop.planExpiresAt || null,
    table_count: shop.tableCount,
    qr_design: shop.qrDesign || {},
    updated_at: new Date().toISOString(),
  };
  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    owner_email: shop.ownerEmail?.trim().toLowerCase() || '',
    owner_phone: shop.ownerPhone?.trim() || shop.phoneWhatsApp.trim(),
    must_change_password:
      typeof shop.mustChangePassword === 'boolean' ? shop.mustChangePassword : false,
    area: shop.area?.trim() || '',
    city: shop.city?.trim() || '',
    pincode: shop.pincode?.trim() || '',
    latitude:
      typeof shop.latitude === 'number' && Number.isFinite(shop.latitude)
        ? shop.latitude
        : null,
    longitude:
      typeof shop.longitude === 'number' && Number.isFinite(shop.longitude)
        ? shop.longitude
        : null,
    delivery_radius_km:
      typeof shop.deliveryRadiusKm === 'number' &&
      Number.isFinite(shop.deliveryRadiusKm) &&
      shop.deliveryRadiusKm > 0
        ? shop.deliveryRadiusKm
        : 5,
    enable_table_ordering:
      typeof shop.enableTableOrdering === 'boolean'
        ? shop.enableTableOrdering
        : shop.businessType === 'restaurant',
    table_labels: (shop.tableLabels || []).map((l) => sanitizeTableNumber(l)).filter(Boolean),
    operating_hours: shop.operatingHours || null,
    is_temporarily_closed: Boolean(shop.isTemporarilyClosed),
    closure_start_date: shop.closureStartDate || null,
    closure_end_date: shop.closureEndDate || null,
    closure_reason: shop.closureReason?.trim() || '',
    reopen_time_note: shop.reopenTimeNote?.trim() || '',
    busy_mode_extra_mins: Math.max(0, Math.floor(shop.busyModeExtraMins || 0)),
    soundbox_enabled:
      typeof shop.soundboxEnabled === 'boolean' ? shop.soundboxEnabled : true,
    soundbox_language: shop.soundboxLanguage || 'hi-IN',
    approval_status: shop.approvalStatus || 'approved',
    onboarded_by_agent_id:
      shop.onboardedByAgentId && isUuid(shop.onboardedByAgentId)
        ? shop.onboardedByAgentId
        : null,
    is_banned: Boolean(shop.isBanned),
    ban_reason: shop.banReason?.trim() || '',
    rejection_reason: shop.rejectionReason?.trim() || '',
    approved_at: shop.approvedAt || null,
  };

  let { data, error } = await supabase
    .from('shops')
    .update(extendedPayload)
    .eq('id', shop.id)
    .select('*')
    .single();
  if (error && isMissingOptionalShopColumnError(error)) {
    ({ data, error } = await supabase
      .from('shops')
      .update(basePayload)
      .eq('id', shop.id)
      .select('*')
      .single());
  }
  if (error || !data) throw new Error(error?.message || 'Failed to save store profile.');

  await Promise.all([
    updateDeliverySettingsInSupabase(shop.id, shop.deliverySettings),
    updateLoyaltySettingsInSupabase(shop.id, shop.loyaltySettings),
  ]);
  invalidateCachePrefix('stores:');
  invalidateCache(`menu:${shop.slug.toLowerCase()}`);

  const mapped = mapShopRow(data as Row);
  return {
    ...mapped,
    operatingHours: mapped.operatingHours || shop.operatingHours,
    isTemporarilyClosed:
      typeof mapped.isTemporarilyClosed === 'boolean'
        ? mapped.isTemporarilyClosed
        : shop.isTemporarilyClosed,
    closureStartDate: mapped.closureStartDate || shop.closureStartDate,
    closureEndDate: mapped.closureEndDate || shop.closureEndDate,
    closureReason: mapped.closureReason ?? shop.closureReason,
    reopenTimeNote: mapped.reopenTimeNote ?? shop.reopenTimeNote,
    busyModeExtraMins:
      typeof mapped.busyModeExtraMins === 'number'
        ? mapped.busyModeExtraMins
        : shop.busyModeExtraMins,
    deliverySettings: shop.deliverySettings,
    loyaltySettings: shop.loyaltySettings,
  };
}

/* ------------------ 4. Super Admin API ------------------ */

export interface AdminSnapshot {
  shops: Shop[];
  orders: Order[];
  campaigns: Campaign[];
  metrics: AdminOverviewMetrics;
}

export async function fetchAdminSnapshot(): Promise<AdminSnapshot> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      shops: [],
      orders: [],
      campaigns: [],
      metrics: computeAdminOverview([], [], []),
    };
  }

  const [shopsRes, ordersRes, campaignsRes] = await Promise.all([
    supabase
      .from('shops')
      .select('*, delivery_settings(*), loyalty_settings(*)')
      .order('created_at', { ascending: false }),
    supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('campaigns')
      .select('*')
      .order('sort_order', { ascending: true }),
  ]);

  if (shopsRes.error) throw new Error(shopsRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);
  if (campaignsRes.error) throw new Error(campaignsRes.error.message);

  const shops = (shopsRes.data || []).map((r) => mapShopRow(r as Row));
  const orders = (ordersRes.data || []).map((r) => mapOrderRow(r as Row));
  const campaigns = (campaignsRes.data || []).map((r) => mapCampaignRow(r as Row));

  return {
    shops,
    orders,
    campaigns,
    metrics: computeAdminOverview(shops, orders, campaigns),
  };
}

export async function createShopInSupabase(shop: Shop): Promise<Shop> {
  if (!isSupabaseConfigured || !supabase) return shop;
  const basePayload: Record<string, unknown> = {
    slug: shop.slug,
    name: shop.name,
    tagline: shop.tagline,
    business_type: shop.businessType,
    theme_color: shop.themeColor,
    theme_id: shop.themeId || null,
    theme_config: shop.themeConfig || {},
    hero_image_url: shop.heroImageUrl || null,
    phone_whatsapp: shop.phoneWhatsApp,
    upi_id: shop.upiId,
    address: shop.address,
    is_open: shop.isOpen,
    status: shop.status,
    plan: shop.plan,
    plan_id: shop.planId && isUuid(shop.planId) ? shop.planId : null,
    plan_expires_at: shop.planExpiresAt || null,
    table_count: shop.tableCount,
    qr_design: shop.qrDesign || {},
  };
  if (isUuid(shop.id)) basePayload.id = shop.id;
  if (shop.ownerId && isUuid(shop.ownerId)) basePayload.owner_id = shop.ownerId;

  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    owner_email: shop.ownerEmail?.trim().toLowerCase() || '',
    owner_phone: shop.ownerPhone?.trim() || shop.phoneWhatsApp.trim(),
    must_change_password: Boolean(shop.mustChangePassword),
    area: shop.area?.trim() || '',
    city: shop.city?.trim() || '',
    pincode: shop.pincode?.trim() || '',
    latitude:
      typeof shop.latitude === 'number' && Number.isFinite(shop.latitude)
        ? shop.latitude
        : null,
    longitude:
      typeof shop.longitude === 'number' && Number.isFinite(shop.longitude)
        ? shop.longitude
        : null,
    delivery_radius_km:
      typeof shop.deliveryRadiusKm === 'number' &&
      Number.isFinite(shop.deliveryRadiusKm) &&
      shop.deliveryRadiusKm > 0
        ? shop.deliveryRadiusKm
        : 5,
    enable_table_ordering:
      typeof shop.enableTableOrdering === 'boolean'
        ? shop.enableTableOrdering
        : shop.businessType === 'restaurant',
    table_labels: (shop.tableLabels || []).map((l) => sanitizeTableNumber(l)).filter(Boolean),
    approval_status: shop.approvalStatus || 'approved',
    onboarded_by_agent_id:
      shop.onboardedByAgentId && isUuid(shop.onboardedByAgentId)
        ? shop.onboardedByAgentId
        : null,
    is_banned: Boolean(shop.isBanned),
    ban_reason: shop.banReason?.trim() || '',
    rejection_reason: shop.rejectionReason?.trim() || '',
    approved_at: shop.approvedAt || null,
  };

  let { data, error } = await supabase
    .from('shops')
    .insert(extendedPayload)
    .select('*')
    .single();
  if (error && isMissingOptionalShopColumnError(error)) {
    ({ data, error } = await supabase
      .from('shops')
      .insert(basePayload)
      .select('*')
      .single());
  }
  if (error || !data) throw new Error(error?.message || 'Failed to create store.');

  const created = mapShopRow(data as Row);
  await Promise.all([
    updateDeliverySettingsInSupabase(created.id, shop.deliverySettings),
    updateLoyaltySettingsInSupabase(created.id, shop.loyaltySettings),
  ]);

  invalidateCachePrefix('stores:');
  invalidateCachePrefix('menu:');
  return {
    ...created,
    deliverySettings: shop.deliverySettings,
    loyaltySettings: shop.loyaltySettings,
  };
}

export async function clearShopMustChangePasswordInSupabase(shopId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('shops')
    .update({ must_change_password: false, updated_at: new Date().toISOString() })
    .eq('id', shopId);
  if (error && !isMissingOptionalShopColumnError(error)) {
    throw new Error(error.message);
  }
}

export async function deleteShopInSupabase(shopId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('shops').delete().eq('id', shopId);
  if (error) throw new Error(error.message);
  invalidateCachePrefix('stores:');
  invalidateCachePrefix('menu:');
}

export async function createCampaignInSupabase(campaign: Campaign): Promise<Campaign> {
  if (!isSupabaseConfigured || !supabase) return campaign;
  const payload: Record<string, unknown> = {
    shop_id: campaign.shopId,
    shop_slug: campaign.shopSlug,
    shop_name: campaign.shopName,
    title: campaign.title,
    subtitle: campaign.subtitle,
    label: campaign.label,
    cta_text: campaign.ctaText,
    accent_color: campaign.accentColor,
    image_url: campaign.imageUrl || null,
    billing_type: campaign.billingType,
    amount_charged: campaign.amountCharged,
    payment_status: campaign.paymentStatus,
    duration_days: campaign.durationDays,
    start_date: campaign.startDate,
    end_date: campaign.endDate,
    is_active: campaign.isActive,
    sort_order: campaign.sortOrder,
  };
  if (isUuid(campaign.id)) payload.id = campaign.id;

  const { data, error } = await supabase
    .from('campaigns')
    .insert(payload)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Failed to publish campaign.');
  return mapCampaignRow(data as Row);
}

export async function updateCampaignInSupabase(campaign: Campaign): Promise<Campaign> {
  if (!isSupabaseConfigured || !supabase) return campaign;
  const { data, error } = await supabase
    .from('campaigns')
    .update({
      shop_id: campaign.shopId,
      shop_slug: campaign.shopSlug,
      shop_name: campaign.shopName,
      title: campaign.title,
      subtitle: campaign.subtitle,
      label: campaign.label,
      cta_text: campaign.ctaText,
      accent_color: campaign.accentColor,
      image_url: campaign.imageUrl || null,
      billing_type: campaign.billingType,
      amount_charged: campaign.amountCharged,
      payment_status: campaign.paymentStatus,
      duration_days: campaign.durationDays,
      start_date: campaign.startDate,
      end_date: campaign.endDate,
      is_active: campaign.isActive,
      sort_order: campaign.sortOrder,
      updated_at: new Date().toISOString(),
    })
    .eq('id', campaign.id)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Failed to update campaign.');
  return mapCampaignRow(data as Row);
}

export async function deleteCampaignInSupabase(campaignId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('campaigns').delete().eq('id', campaignId);
  if (error) throw new Error(error.message);
}

/* ------------------ 4B. Dynamic Subscription Plans & Payments ------------------ */

export async function fetchSubscriptionPlansFromSupabase(): Promise<SubscriptionPlanRecord[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('subscription_plans')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) {
    // Gracefully fall back if table migration has not been executed yet
    return [];
  }
  return (data || []).map((r) => mapSubscriptionPlanRow(r as Row));
}

export async function upsertSubscriptionPlanInSupabase(
  plan: SubscriptionPlanRecord
): Promise<SubscriptionPlanRecord> {
  if (!isSupabaseConfigured || !supabase) return plan;
  const payload: Record<string, unknown> = {
    name: plan.name,
    description: plan.description,
    price_inr: plan.priceInr,
    billing_cycle: plan.billingCycle,
    duration_days: plan.durationDays,
    max_products: plan.maxProducts,
    ...(plan.maxStaff !== undefined ? { max_staff: Math.max(1, Math.floor(plan.maxStaff)) } : {}),
    custom_themes_allowed: plan.customThemesAllowed,
    features: plan.features,
    is_active: plan.isActive,
    sort_order: plan.sortOrder,
    updated_at: new Date().toISOString(),
  };
  if (isUuid(plan.id)) payload.id = plan.id;

  let { data, error } = await supabase
    .from('subscription_plans')
    .upsert(payload)
    .select('*')
    .single();
  if (error && /max_staff|schema cache|column/i.test(error.message)) {
    const fallbackPayload = { ...payload };
    delete fallbackPayload.max_staff;
    const retry = await supabase
      .from('subscription_plans')
      .upsert(fallbackPayload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }
  if (error || !data) throw new Error(error?.message || 'Failed to save subscription plan.');
  const mapped = mapSubscriptionPlanRow(data as Row);
  return mapped.maxStaff !== undefined ? mapped : { ...mapped, maxStaff: plan.maxStaff };
}

export async function fetchSubscriptionPaymentsFromSupabase(
  shopId?: string
): Promise<SubscriptionPayment[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  let query = supabase
    .from('subscription_payments')
    .select('*')
    .order('created_at', { ascending: false });
  if (shopId) {
    query = query.eq('shop_id', shopId);
  }
  const { data, error } = await query;
  if (error) return [];
  return (data || []).map((r) => mapSubscriptionPaymentRow(r as Row));
}

export async function recordSubscriptionPaymentInSupabase(
  payment: SubscriptionPayment
): Promise<SubscriptionPayment> {
  if (!isSupabaseConfigured || !supabase) return payment;
  const payload: Record<string, unknown> = {
    shop_id: payment.shopId,
    shop_name: payment.shopName,
    plan_id: isUuid(payment.planId) ? payment.planId : null,
    plan_name: payment.planName,
    amount_inr: payment.amountInr,
    status: payment.status,
    provider: payment.provider,
    razorpay_order_id: payment.razorpayOrderId || null,
    razorpay_payment_id: payment.razorpayPaymentId || null,
    period_start: payment.periodStart,
    period_end: payment.periodEnd,
  };
  if (isUuid(payment.id)) payload.id = payment.id;

  const { data, error } = await supabase
    .from('subscription_payments')
    .insert(payload)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Failed to record payment invoice.');
  return mapSubscriptionPaymentRow(data as Row);
}

/* ------------------ 4b. Platform Site Settings (Contact & Demo Video) ------------------ */

export function mapSiteSettingsRow(row?: Row | null): SiteSettings | null {
  if (!row) return null;
  const c = (row.contact_info && typeof row.contact_info === 'object'
    ? (row.contact_info as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const d = (row.demo_video && typeof row.demo_video === 'object'
    ? (row.demo_video as Record<string, unknown>)
    : {}) as Record<string, unknown>;

  return {
    contact: {
      supportEmail: typeof c.supportEmail === 'string' ? c.supportEmail : '',
      billingEmail: typeof c.billingEmail === 'string' ? c.billingEmail : '',
      privacyEmail: typeof c.privacyEmail === 'string' ? c.privacyEmail : '',
      legalEmail: typeof c.legalEmail === 'string' ? c.legalEmail : '',
      whatsappNumber: typeof c.whatsappNumber === 'string' ? c.whatsappNumber : '',
      businessHours: typeof c.businessHours === 'string' ? c.businessHours : '',
      businessHoursNote: typeof c.businessHoursNote === 'string' ? c.businessHoursNote : '',
      officeAddress: typeof c.officeAddress === 'string' ? c.officeAddress : '',
      officeRegionNote: typeof c.officeRegionNote === 'string' ? c.officeRegionNote : '',
      grievanceOfficerName: typeof c.grievanceOfficerName === 'string' ? c.grievanceOfficerName : '',
      grievanceSla: typeof c.grievanceSla === 'string' ? c.grievanceSla : '',
      supportHeadline: typeof c.supportHeadline === 'string' ? c.supportHeadline : '',
      supportDescription: typeof c.supportDescription === 'string' ? c.supportDescription : '',
    },
    demoVideo: {
      url: typeof d.url === 'string' ? d.url : '',
      title: typeof d.title === 'string' ? d.title : '',
      description: typeof d.description === 'string' ? d.description : '',
      sourceType:
        d.sourceType === 'upload' || d.sourceType === 'url' ? d.sourceType : '',
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
    },
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export async function fetchSiteSettingsFromSupabase(): Promise<SiteSettings | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('site_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle();
  if (error) {
    // Gracefully fall back if migration hasn't been executed yet
    return null;
  }
  return mapSiteSettingsRow(data as Row | null);
}

export async function saveSiteSettingsInSupabase(
  settings: SiteSettings
): Promise<SiteSettings> {
  if (!isSupabaseConfigured || !supabase) return settings;
  const nowIso = new Date().toISOString();
  const payload = {
    id: 'default',
    contact_info: settings.contact,
    demo_video: {
      ...settings.demoVideo,
      updatedAt: settings.demoVideo.updatedAt || nowIso,
    },
    updated_at: nowIso,
  };
  const { data, error } = await supabase
    .from('site_settings')
    .upsert(payload, { onConflict: 'id' })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(
      error?.message ||
        'Failed to save site settings. Make sure the site_settings SQL migration has been run.'
    );
  }
  return mapSiteSettingsRow(data as Row) || { ...settings, updatedAt: nowIso };
}

/* ------------------ 5. Realtime Order Subscription ------------------ */

export function subscribeToShopOrders(
  shopId: string,
  onNewOrder: (order: Order) => void,
  onOrderUpdated?: (order: Order) => void,
  onOrderDeleted?: (orderId: string) => void,
  onStatusChange?: (status: RealtimeStatus) => void,
  onReconnect?: () => void
): () => void {
  if (!isSupabaseConfigured || !supabase || !shopId) {
    onStatusChange?.('offline');
    return () => {};
  }

  const client = supabase;
  let active = true;
  let hadConnected = false;
  const suffix = Math.random().toString(36).slice(2, 8);
  onStatusChange?.(
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'connecting'
  );

  const channel = client
    .channel(`duklo-orders-${shopId}-${suffix}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'orders',
        filter: `shop_id=eq.${shopId}`,
      },
      (payload) => {
        if (active && payload.new && typeof payload.new === 'object') {
          onNewOrder(mapOrderRow(payload.new as Row));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'orders',
        filter: `shop_id=eq.${shopId}`,
      },
      (payload) => {
        if (active && onOrderUpdated && payload.new && typeof payload.new === 'object') {
          onOrderUpdated(mapOrderRow(payload.new as Row));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'orders',
        filter: `shop_id=eq.${shopId}`,
      },
      (payload) => {
        if (!active || !onOrderDeleted) return;
        const oldRow = payload.old as Record<string, unknown> | undefined;
        const deletedId = typeof oldRow?.id === 'string' ? oldRow.id : '';
        if (deletedId) onOrderDeleted(deletedId);
      }
    )
    .subscribe((subStatus) => {
      if (!active) return;
      if (subStatus === 'SUBSCRIBED') {
        onStatusChange?.('live');
        if (hadConnected) {
          onReconnect?.();
        }
        hadConnected = true;
      } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT' || subStatus === 'CLOSED') {
        onStatusChange?.(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'offline'
            : 'reconnecting'
        );
      }
    });

  const handleOffline = () => {
    if (active) onStatusChange?.('offline');
  };
  const handleOnline = () => {
    if (!active) return;
    onStatusChange?.('reconnecting');
    onReconnect?.();
  };
  const handleVisibility = () => {
    if (!active) return;
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      onReconnect?.();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
  }

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    void client.removeChannel(channel);
  };
}
