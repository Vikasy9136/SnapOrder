import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { OfferTemplate, Order, Shop, StoreBanner } from '../types';
import { normalizeEdgeFunctionSlug } from '../utils/edgeFunction';
import { mapOfferRow, mapOrderRow, updateShopProfileInSupabase } from './api';

type Row = Record<string, unknown>;

const LOCAL_BANNERS_KEY = 'snaporder_store_banners_v1';

function isUuid(value?: string): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function isMissingSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function readLocalBanners(storeId: string): StoreBanner[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(LOCAL_BANNERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoreBanner[];
    return Array.isArray(parsed) ? parsed.filter((b) => b.storeId === storeId) : [];
  } catch {
    return [];
  }
}

function writeAllLocalBannersForStore(storeId: string, banners: StoreBanner[]): void {
  try {
    if (typeof window === 'undefined') return;
    const raw = window.localStorage.getItem(LOCAL_BANNERS_KEY);
    const existing = raw ? (JSON.parse(raw) as StoreBanner[]) : [];
    const others = Array.isArray(existing) ? existing.filter((b) => b.storeId !== storeId) : [];
    window.localStorage.setItem(LOCAL_BANNERS_KEY, JSON.stringify([...others, ...banners]));
  } catch {
    // ignore quota errors
  }
}

function mapBannerRow(row: Row): StoreBanner {
  return {
    id: String(row.id || ''),
    storeId: String(row.store_id || ''),
    headline: String(row.headline || ''),
    subtext: String(row.subtext || ''),
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    ctaText: row.cta_text ? String(row.cta_text) : undefined,
    ctaLink: row.cta_link ? String(row.cta_link) : undefined,
    placement: row.placement === 'middle' ? 'middle' : 'top',
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    sortOrder: Number(row.sort_order || 0),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

/**
 * Read-only orders loader strictly for Super Admin sales analytics.
 * Does NOT expose any order fulfillment or KDS mutation controls.
 */
export async function fetchStoreOrdersReadOnly(
  shopId: string,
  fallbackOrders: Order[] = []
): Promise<Order[]> {
  if (!isSupabaseConfigured || !supabase || !isUuid(shopId)) {
    return fallbackOrders.filter((o) => o.shopId === shopId);
  }
  try {
    const { data, error } = await supabase
      .from('orders')
      .select(
        'id, order_code, shop_id, status, items, subtotal, delivery_fee, total_amount, payment_method, payment_status, created_at'
      )
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) {
      return fallbackOrders.filter((o) => o.shopId === shopId);
    }
    return (data || []).map((r) => mapOrderRow(r as Row));
  } catch {
    return fallbackOrders.filter((o) => o.shopId === shopId);
  }
}

/* ---------------- Admin Store Offers CRUD ---------------- */

export async function fetchStoreOffersAdmin(
  shopId: string,
  fallback: OfferTemplate[] = []
): Promise<OfferTemplate[]> {
  if (!isSupabaseConfigured || !supabase || !isUuid(shopId)) {
    return fallback.filter((o) => o.shopId === shopId);
  }
  try {
    const { data, error } = await supabase
      .from('offers')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return fallback.filter((o) => o.shopId === shopId);
    return (data || []).map((r) => mapOfferRow(r as Row));
  } catch {
    return fallback.filter((o) => o.shopId === shopId);
  }
}

export async function upsertStoreOfferAdmin(offer: OfferTemplate): Promise<{
  offer: OfferTemplate;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase || !isUuid(offer.shopId)) {
    return { offer };
  }
  const baseRow: Record<string, unknown> = {
    shop_id: offer.shopId,
    template_type: offer.templateType,
    title: offer.title.trim(),
    discount_percent:
      offer.discountType === 'flat'
        ? Math.max(0, Math.round(Number(offer.discountValue ?? offer.discountPercent) || 0))
        : Math.max(0, Math.round(Number(offer.discountValue ?? offer.discountPercent) || 0)),
    promo_code: offer.promoCode.trim().toUpperCase(),
    message_body: offer.messageBody.trim(),
    is_active: offer.isActive,
    updated_at: new Date().toISOString(),
  };
  if (isUuid(offer.id)) baseRow.id = offer.id;

  const extendedRow: Record<string, unknown> = {
    ...baseRow,
    discount_type: offer.discountType || 'percent',
    discount_value: Math.max(0, Number(offer.discountValue ?? offer.discountPercent) || 0),
    min_order_amount: Math.max(0, Number(offer.minOrderAmount) || 0),
    expires_at: offer.expiresAt || null,
  };

  let res = await supabase.from('offers').upsert(extendedRow).select('*').single();
  if (res.error && isMissingSchemaError(res.error)) {
    // Graceful fallback before 20261225_admin_manage_store_features.sql runs
    res = await supabase.from('offers').upsert(baseRow).select('*').single();
  }
  if (res.error || !res.data) {
    return { offer, error: res.error?.message || 'Could not save store offer.' };
  }
  return { offer: mapOfferRow(res.data as Row) };
}

export async function deleteStoreOfferAdmin(offerId: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !isUuid(offerId)) {
    return { ok: true };
  }
  const { error } = await supabase.from('offers').delete().eq('id', offerId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/* ---------------- Admin Store Banners CRUD ---------------- */

export async function fetchStoreBanners(shop: Shop): Promise<{
  banners: StoreBanner[];
  tableMissing: boolean;
}> {
  const embedded = Array.isArray(shop.themeConfig?.promoBanners)
    ? shop.themeConfig!.promoBanners!
    : [];
  const local = embedded.length > 0 ? embedded : readLocalBanners(shop.id);

  if (!isSupabaseConfigured || !supabase || !isUuid(shop.id)) {
    return { banners: local, tableMissing: false };
  }
  try {
    const { data, error } = await supabase
      .from('store_banners')
      .select('*')
      .eq('store_id', shop.id)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingSchemaError(error)) {
        return { banners: local, tableMissing: true };
      }
      return { banners: local, tableMissing: false };
    }
    const mapped = (data || []).map((r) => mapBannerRow(r as Row));
    writeAllLocalBannersForStore(shop.id, mapped);
    return { banners: mapped, tableMissing: false };
  } catch {
    return { banners: local, tableMissing: false };
  }
}

export async function saveStoreBanner(
  banner: StoreBanner,
  shop: Shop,
  currentList: StoreBanner[]
): Promise<{ banners: StoreBanner[]; updatedShop?: Shop; tableMissing?: boolean; error?: string }> {
  const cleanBanner: StoreBanner = {
    ...banner,
    storeId: shop.id,
    headline: banner.headline.trim(),
    subtext: banner.subtext.trim(),
    imageUrl: banner.imageUrl?.trim() || undefined,
    ctaText: banner.ctaText?.trim() || undefined,
    ctaLink: banner.ctaLink?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase && isUuid(shop.id)) {
    const payload: Record<string, unknown> = {
      store_id: shop.id,
      headline: cleanBanner.headline,
      subtext: cleanBanner.subtext,
      image_url: cleanBanner.imageUrl || null,
      cta_text: cleanBanner.ctaText || '',
      cta_link: cleanBanner.ctaLink || '',
      placement: cleanBanner.placement,
      is_active: cleanBanner.isActive,
      sort_order: cleanBanner.sortOrder,
      updated_at: cleanBanner.updatedAt,
    };
    if (isUuid(cleanBanner.id)) payload.id = cleanBanner.id;

    const { data, error } = await supabase
      .from('store_banners')
      .upsert(payload)
      .select('*')
      .single();

    if (!error && data) {
      const saved = mapBannerRow(data as Row);
      const nextList = currentList.some((b) => b.id === saved.id)
        ? currentList.map((b) => (b.id === saved.id ? saved : b))
        : [saved, ...currentList];
      writeAllLocalBannersForStore(shop.id, nextList);
      return { banners: nextList };
    }

    if (error && !isMissingSchemaError(error)) {
      return { banners: currentList, error: error.message };
    }
  }

  // Seamless fallback: persist inside shop.themeConfig.promoBanners so it reflects live immediately
  const nextList = currentList.some((b) => b.id === cleanBanner.id)
    ? currentList.map((b) => (b.id === cleanBanner.id ? cleanBanner : b))
    : [cleanBanner, ...currentList];
  writeAllLocalBannersForStore(shop.id, nextList);
  const nextShop: Shop = {
    ...shop,
    themeConfig: {
      ...(shop.themeConfig || {}),
      promoBanners: nextList,
    },
  };
  try {
    const persisted = await updateShopProfileInSupabase(nextShop);
    return { banners: nextList, updatedShop: persisted, tableMissing: Boolean(isSupabaseConfigured) };
  } catch {
    return { banners: nextList, updatedShop: nextShop, tableMissing: Boolean(isSupabaseConfigured) };
  }
}

export async function deleteStoreBanner(
  bannerId: string,
  shop: Shop,
  currentList: StoreBanner[]
): Promise<{ banners: StoreBanner[]; updatedShop?: Shop; error?: string }> {
  const nextList = currentList.filter((b) => b.id !== bannerId);

  if (isSupabaseConfigured && supabase && isUuid(bannerId)) {
    const { error } = await supabase.from('store_banners').delete().eq('id', bannerId);
    if (!error) {
      writeAllLocalBannersForStore(shop.id, nextList);
      return { banners: nextList };
    }
    if (!isMissingSchemaError(error)) {
      return { banners: currentList, error: error.message };
    }
  }

  writeAllLocalBannersForStore(shop.id, nextList);
  const nextShop: Shop = {
    ...shop,
    themeConfig: {
      ...(shop.themeConfig || {}),
      promoBanners: nextList,
    },
  };
  try {
    const persisted = await updateShopProfileInSupabase(nextShop);
    return { banners: nextList, updatedShop: persisted };
  } catch {
    return { banners: nextList, updatedShop: nextShop };
  }
}

/* ---------------- Reset & Resend Temp Password ---------------- */

export interface ResetTempPasswordResult {
  ok: boolean;
  tempPassword?: string;
  emailSent?: boolean;
  emailError?: string | null;
  error?: string;
}

const ADMIN_CREATE_STORE_FN = normalizeEdgeFunctionSlug(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ADMIN_CREATE_STORE_FN,
  'smooth-endpoint'
);

export async function invokeResetTempPassword(
  shop: Shop,
  customPassword?: string
): Promise<ResetTempPasswordResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      error: 'Connect Supabase and deploy smooth-endpoint (admin-create-store) to reset passwords.',
    };
  }
  try {
    const { data, error } = await supabase.functions.invoke(ADMIN_CREATE_STORE_FN, {
      body: {
        mode: 'reset_temp_password',
        existingStoreId: shop.id,
        ownerEmail: shop.ownerEmail || '',
        ownerName: shop.name,
        tempPassword: customPassword?.trim() || undefined,
        categoryLabel: shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop',
        registeredAddress: shop.address || '',
        mobileNumber: shop.phoneWhatsApp || shop.ownerPhone || '',
      },
    });
    if (error) {
      return { ok: false, error: error.message || 'Could not reset temporary password.' };
    }
    const payload = (data || {}) as Record<string, unknown>;
    if (!payload.success) {
      return { ok: false, error: String(payload.error || 'Password reset failed.') };
    }
    return {
      ok: true,
      tempPassword: payload.tempPassword ? String(payload.tempPassword) : undefined,
      emailSent: Boolean(payload.emailSent),
      emailError: payload.emailError ? String(payload.emailError) : null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error resetting password.',
    };
  }
}
