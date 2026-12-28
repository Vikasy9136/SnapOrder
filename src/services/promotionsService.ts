import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Promotion, PromotionDiscountType, PromotionScope, PromotionTargetType, PromotionType } from '../types';
import { resolveAutoCta } from '../utils/promotions';

type Row = Record<string, unknown>;

const LOCAL_PROMOTIONS_KEY = 'duklo_promotions_v1';

function isUuid(value?: string | null): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function isMissingPromotionsTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('promotions') && msg.includes('does not exist'))
  );
}

function readLocalPromotions(): Promotion[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(LOCAL_PROMOTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Promotion[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPromotions(items: Promotion[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LOCAL_PROMOTIONS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function mapPromotionRow(row: Row): Promotion {
  const rawScope = String(row.scope || 'store');
  const scope: PromotionScope = rawScope === 'platform' ? 'platform' : 'store';
  const rawType = String(row.type || 'banner');
  const type: PromotionType =
    rawType === 'offer' || rawType === 'ad' || rawType === 'promo_code' ? rawType : 'banner';
  const rawTarget = String(row.target_type || 'none');
  const targetType: PromotionTargetType =
    rawTarget === 'store' ||
    rawTarget === 'category' ||
    rawTarget === 'product' ||
    rawTarget === 'referral' ||
    rawTarget === 'custom_url'
      ? rawTarget
      : 'none';
  const rawDiscountType = row.discount_type ? String(row.discount_type) : undefined;
  const discountType: PromotionDiscountType | undefined =
    rawDiscountType === 'flat' || rawDiscountType === 'percent' ? rawDiscountType : undefined;
  const discountValue =
    row.discount_value !== null && row.discount_value !== undefined && Number.isFinite(Number(row.discount_value))
      ? Number(row.discount_value)
      : undefined;

  return {
    id: String(row.id || ''),
    scope,
    storeId: row.store_id ? String(row.store_id) : null,
    type,
    title: String(row.title || ''),
    subtitle: row.subtitle ? String(row.subtitle) : undefined,
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    badgeText: row.badge_text ? String(row.badge_text) : undefined,
    targetType,
    targetId: row.target_id ? String(row.target_id) : undefined,
    ctaText: String(row.cta_text || ''),
    ctaLink: String(row.cta_link || ''),
    promoCode: row.promo_code ? String(row.promo_code).toUpperCase() : undefined,
    discountType,
    discountValue,
    minOrderAmount: Math.max(0, Number(row.min_order_amount || 0)),
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    sortOrder: Math.floor(Number(row.sort_order || 0)),
    startsAt: row.starts_at ? String(row.starts_at) : null,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    source: 'promotions',
  };
}

export async function fetchPromotions(options?: {
  scope?: PromotionScope;
  storeId?: string;
  includePlatform?: boolean;
}): Promise<{ promotions: Promotion[]; usingFallback: boolean }> {
  const localFilter = (list: Promotion[]) =>
    list.filter((p) => {
      if (options?.scope && p.scope !== options.scope) return false;
      if (options?.storeId) {
        if (options.includePlatform) {
          return p.scope === 'platform' || p.storeId === options.storeId;
        }
        return p.storeId === options.storeId;
      }
      return true;
    });

  if (!isSupabaseConfigured || !supabase) {
    return { promotions: localFilter(readLocalPromotions()), usingFallback: true };
  }

  try {
    let query = supabase
      .from('promotions')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (options?.scope) {
      query = query.eq('scope', options.scope);
    }
    if (options?.storeId && isUuid(options.storeId)) {
      if (options.includePlatform) {
        query = query.or(`scope.eq.platform,store_id.eq.${options.storeId}`);
      } else {
        query = query.eq('store_id', options.storeId);
      }
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingPromotionsTableError(error)) {
        return { promotions: localFilter(readLocalPromotions()), usingFallback: true };
      }
      console.warn('[promotionsService] fetchPromotions error:', error.message);
      return { promotions: localFilter(readLocalPromotions()), usingFallback: true };
    }

    return {
      promotions: (data || []).map((row) => mapPromotionRow(row as Row)),
      usingFallback: false,
    };
  } catch (err) {
    console.warn('[promotionsService] unexpected fetch error:', err);
    return { promotions: localFilter(readLocalPromotions()), usingFallback: true };
  }
}

export interface SavePromotionInput {
  id?: string;
  scope: PromotionScope;
  storeId?: string | null;
  storeSlug?: string;
  type: PromotionType;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  badgeText?: string;
  targetType: PromotionTargetType;
  targetId?: string;
  ctaText?: string;
  ctaLink?: string;
  overrideCtaText?: boolean;
  promoCode?: string;
  discountType?: PromotionDiscountType;
  discountValue?: number;
  minOrderAmount?: number;
  isActive: boolean;
  sortOrder?: number;
  startsAt?: string | null;
  expiresAt?: string | null;
}

export async function upsertPromotion(input: SavePromotionInput): Promise<{
  promotion: Promotion;
  savedToDb: boolean;
  error?: string;
}> {
  const cleanPromoCode = (input.promoCode || '').trim().toUpperCase();
  const auto = resolveAutoCta({
    type: input.type,
    targetType: input.targetType,
    storeSlug: input.storeSlug,
    productId: input.targetType === 'product' ? input.targetId : undefined,
    categoryName: input.targetType === 'category' ? input.targetId : undefined,
    promoCode: cleanPromoCode || undefined,
    customUrl: input.targetType === 'custom_url' ? input.targetId || input.ctaLink : undefined,
    customCtaText: input.ctaText,
    overrideCtaText: input.overrideCtaText,
  });

  const finalCtaText = auto.ctaText;
  const finalCtaLink = auto.ctaLink;
  const finalTargetId = auto.targetId || input.targetId || '';

  const localRecord: Promotion = {
    id:
      input.id && input.id.trim()
        ? input.id
        : typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `promo-${Date.now()}`,
    scope: input.scope,
    storeId: input.scope === 'store' ? input.storeId || null : input.storeId || null,
    type: input.type,
    title: input.title.trim(),
    subtitle: input.subtitle?.trim() || undefined,
    imageUrl: input.imageUrl?.trim() || undefined,
    badgeText: input.badgeText?.trim() || undefined,
    targetType: input.targetType,
    targetId: finalTargetId || undefined,
    ctaText: finalCtaText,
    ctaLink: finalCtaLink,
    promoCode: cleanPromoCode || undefined,
    discountType: cleanPromoCode || input.type === 'offer' ? input.discountType || 'percent' : undefined,
    discountValue:
      (cleanPromoCode || input.type === 'offer') && Number(input.discountValue || 0) > 0
        ? Math.max(0, Number(input.discountValue))
        : undefined,
    minOrderAmount: Math.max(0, Number(input.minOrderAmount || 0)),
    isActive: Boolean(input.isActive),
    sortOrder: Math.floor(Number(input.sortOrder ?? 0)),
    startsAt: input.startsAt || null,
    expiresAt: input.expiresAt || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: 'promotions',
  };

  const saveLocal = () => {
    const existing = readLocalPromotions();
    const next = [localRecord, ...existing.filter((p) => p.id !== localRecord.id)];
    writeLocalPromotions(next);
  };

  if (!isSupabaseConfigured || !supabase) {
    saveLocal();
    return { promotion: localRecord, savedToDb: false };
  }

  const dbPayload: Record<string, unknown> = {
    scope: localRecord.scope,
    store_id: localRecord.storeId && isUuid(localRecord.storeId) ? localRecord.storeId : null,
    type: localRecord.type,
    title: localRecord.title,
    subtitle: localRecord.subtitle || null,
    image_url: localRecord.imageUrl || null,
    badge_text: localRecord.badgeText || null,
    target_type: localRecord.targetType,
    target_id: localRecord.targetId || null,
    cta_text: localRecord.ctaText,
    cta_link: localRecord.ctaLink,
    promo_code: localRecord.promoCode || null,
    discount_type: localRecord.discountType || null,
    discount_value: localRecord.discountValue ?? null,
    min_order_amount: localRecord.minOrderAmount,
    is_active: localRecord.isActive,
    sort_order: localRecord.sortOrder,
    starts_at: localRecord.startsAt || null,
    expires_at: localRecord.expiresAt || null,
  };

  try {
    const res =
      input.id && isUuid(input.id)
        ? await supabase
            .from('promotions')
            .update(dbPayload)
            .eq('id', input.id)
            .select('*')
            .single()
        : await supabase.from('promotions').insert(dbPayload).select('*').single();

    if (res.error) {
      if (isMissingPromotionsTableError(res.error)) {
        saveLocal();
        return {
          promotion: localRecord,
          savedToDb: false,
          error:
            'Saved locally for now. Run the SQL migration 20261228_promotions_and_order_promo.sql in Supabase to sync live across devices.',
        };
      }
      return { promotion: localRecord, savedToDb: false, error: res.error.message };
    }

    return { promotion: mapPromotionRow(res.data as Row), savedToDb: true };
  } catch (err) {
    saveLocal();
    return {
      promotion: localRecord,
      savedToDb: false,
      error: err instanceof Error ? err.message : 'Failed to save promotion.',
    };
  }
}

export async function togglePromotionActive(
  id: string,
  isActive: boolean
): Promise<{ savedToDb: boolean; error?: string }> {
  const local = readLocalPromotions();
  const idx = local.findIndex((p) => p.id === id);
  if (idx >= 0) {
    local[idx] = { ...local[idx], isActive, updatedAt: new Date().toISOString() };
    writeLocalPromotions(local);
  }

  if (!isSupabaseConfigured || !supabase || !isUuid(id)) {
    return { savedToDb: false };
  }

  const { error } = await supabase
    .from('promotions')
    .update({ is_active: isActive })
    .eq('id', id);

  if (error) {
    if (isMissingPromotionsTableError(error)) {
      return { savedToDb: false };
    }
    return { savedToDb: false, error: error.message };
  }
  return { savedToDb: true };
}

export async function deletePromotion(
  id: string
): Promise<{ savedToDb: boolean; error?: string }> {
  const local = readLocalPromotions();
  writeLocalPromotions(local.filter((p) => p.id !== id));

  if (!isSupabaseConfigured || !supabase || !isUuid(id)) {
    return { savedToDb: false };
  }

  const { error } = await supabase.from('promotions').delete().eq('id', id);
  if (error) {
    if (isMissingPromotionsTableError(error)) {
      return { savedToDb: false };
    }
    return { savedToDb: false, error: error.message };
  }
  return { savedToDb: true };
}
