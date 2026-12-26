import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  ReferralMode,
  ReferralRecord,
  ReferralRewardType,
  ReferralRewardUnit,
  ReferralSettings,
  ReferralStatus,
  ReferralTrigger,
  Shop,
} from '../types';
import {
  DEFAULT_REFERRAL_SETTINGS,
  normalizeReferralCode,
  validateLocalReferralCode,
} from '../utils/referrals';

const SETTINGS_KEY = 'duklo_referral_settings_v1';
const REFERRALS_KEY = 'duklo_referrals_v1';

type Row = Record<string, unknown>;

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function mapSettingsRow(row: Row): ReferralSettings {
  const modeRaw = String(row.reward_type || 'both');
  const rewardType: ReferralMode =
    modeRaw === 'discount' || modeRaw === 'cashback' ? modeRaw : 'both';
  const rewardUnit: ReferralRewardUnit = row.reward_unit === 'percent' ? 'percent' : 'flat';
  const minTrigger: ReferralTrigger =
    row.min_trigger === 'signup' ? 'signup' : 'first_paid_subscription';
  return {
    id: 1,
    isEnabled: typeof row.is_enabled === 'boolean' ? row.is_enabled : true,
    rewardType,
    referrerRewardAmount: Math.max(0, Number(row.referrer_reward_amount ?? 100)),
    refereeRewardAmount: Math.max(0, Number(row.referee_reward_amount ?? 50)),
    rewardUnit,
    minTrigger,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapReferralRow(row: Row): ReferralRecord {
  const rtRaw = String(row.reward_type || 'discount');
  const rewardType: ReferralRewardType = rtRaw === 'cashback' ? 'cashback' : 'discount';
  const statusRaw = String(row.status || 'pending');
  const validStatuses: ReferralStatus[] = [
    'pending',
    'eligible',
    'paid',
    'applied_discount',
    'rejected',
  ];
  const status: ReferralStatus = validStatuses.includes(statusRaw as ReferralStatus)
    ? (statusRaw as ReferralStatus)
    : 'pending';
  return {
    id: String(row.id || ''),
    referrerStoreId: String(row.referrer_store_id || ''),
    refereeStoreId: String(row.referee_store_id || ''),
    referralCodeUsed: String(row.referral_code_used || ''),
    rewardType,
    referrerRewardAmount: Math.max(0, Number(row.referrer_reward_amount ?? 0)),
    refereeRewardAmount: Math.max(0, Number(row.referee_reward_amount ?? 0)),
    status,
    adminNote: row.admin_note ? String(row.admin_note) : undefined,
    paidAt: row.paid_at ? String(row.paid_at) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function fetchReferralSettings(): Promise<ReferralSettings> {
  const local = readJson<ReferralSettings>(SETTINGS_KEY, DEFAULT_REFERRAL_SETTINGS);
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const { data, error } = await supabase
      .from('referral_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    if (error || !data) return local;
    const mapped = mapSettingsRow(data as Row);
    writeJson(SETTINGS_KEY, mapped);
    return mapped;
  } catch {
    return local;
  }
}

export async function saveReferralSettings(
  next: ReferralSettings
): Promise<{ ok: boolean; settings: ReferralSettings; error?: string }> {
  const clean: ReferralSettings = {
    id: 1,
    isEnabled: Boolean(next.isEnabled),
    rewardType: next.rewardType,
    referrerRewardAmount: Math.max(0, Number(next.referrerRewardAmount) || 0),
    refereeRewardAmount: Math.max(0, Number(next.refereeRewardAmount) || 0),
    rewardUnit: next.rewardUnit,
    minTrigger: next.minTrigger,
    updatedAt: new Date().toISOString(),
  };
  writeJson(SETTINGS_KEY, clean);

  if (!isSupabaseConfigured || !supabase) {
    return { ok: true, settings: clean };
  }
  try {
    const { data, error } = await supabase
      .from('referral_settings')
      .upsert({
        id: 1,
        is_enabled: clean.isEnabled,
        reward_type: clean.rewardType,
        referrer_reward_amount: clean.referrerRewardAmount,
        referee_reward_amount: clean.refereeRewardAmount,
        reward_unit: clean.rewardUnit,
        min_trigger: clean.minTrigger,
        updated_at: clean.updatedAt,
      })
      .select('*')
      .single();
    if (error) {
      return { ok: false, settings: clean, error: error.message };
    }
    const saved = mapSettingsRow(data as Row);
    writeJson(SETTINGS_KEY, saved);
    return { ok: true, settings: saved };
  } catch (err) {
    return {
      ok: false,
      settings: clean,
      error: err instanceof Error ? err.message : 'Could not save referral settings.',
    };
  }
}

export async function fetchReferrals(storeId?: string): Promise<ReferralRecord[]> {
  const local = readJson<ReferralRecord[]>(REFERRALS_KEY, []);
  const filterLocal = (rows: ReferralRecord[]) =>
    storeId
      ? rows.filter((r) => r.referrerStoreId === storeId || r.refereeStoreId === storeId)
      : rows;

  if (!isSupabaseConfigured || !supabase) return filterLocal(local);
  const isUuid = (val: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
  try {
    let query = supabase
      .from('referrals')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);
    if (storeId) {
      if (!isUuid(storeId)) return filterLocal(local);
      query = query.or(`referrer_store_id.eq.${storeId},referee_store_id.eq.${storeId}`);
    }
    const { data, error } = await query;
    if (error) return filterLocal(local);
    const mapped = (data || []).map((r) => mapReferralRow(r as Row));
    if (!storeId) writeJson(REFERRALS_KEY, mapped);
    return mapped;
  } catch {
    return filterLocal(local);
  }
}

export interface ReferralLookupResult {
  valid: boolean;
  storeId?: string;
  storeName?: string;
  slug?: string;
  referralCode?: string;
  rewardType?: ReferralMode;
  referrerRewardAmount?: number;
  refereeRewardAmount?: number;
  rewardUnit?: ReferralRewardUnit;
  reason?: string;
}

export async function lookupReferralCode(params: {
  code: string;
  shops: Shop[];
  settings: ReferralSettings;
  currentShopSlug?: string;
  currentShopName?: string;
}): Promise<ReferralLookupResult> {
  const clean = normalizeReferralCode(params.code);
  if (!clean) return { valid: false };

  const localCheck = validateLocalReferralCode({
    code: clean,
    shops: params.shops,
    settings: params.settings,
    currentShopSlug: params.currentShopSlug,
    currentShopName: params.currentShopName,
  });

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('lookup_referral_code', {
        p_code: clean,
      });
      if (!error && data && typeof data === 'object') {
        const res = data as Row;
        if (!res.valid) {
          return {
            valid: false,
            reason: res.reason ? String(res.reason) : 'Referral code not found.',
          };
        }
        const slugLower = String(params.currentShopSlug || '').trim().toLowerCase();
        if (slugLower && String(res.slug || '').toLowerCase() === slugLower) {
          return { valid: false, reason: 'Self-referral is not allowed.' };
        }
        return {
          valid: true,
          storeId: res.store_id ? String(res.store_id) : undefined,
          storeName: res.store_name ? String(res.store_name) : undefined,
          slug: res.slug ? String(res.slug) : undefined,
          referralCode: res.referral_code ? String(res.referral_code) : clean,
          rewardType:
            res.reward_type === 'discount' || res.reward_type === 'cashback'
              ? res.reward_type
              : 'both',
          referrerRewardAmount: Number(res.referrer_reward_amount ?? params.settings.referrerRewardAmount),
          refereeRewardAmount: Number(res.referee_reward_amount ?? params.settings.refereeRewardAmount),
          rewardUnit: res.reward_unit === 'percent' ? 'percent' : 'flat',
        };
      }
    } catch {
      // fall through to local validation
    }
  }

  if (!localCheck.valid || !localCheck.referrer) {
    return { valid: false, reason: localCheck.reason || 'Referral code not found.' };
  }
  return {
    valid: true,
    storeId: localCheck.referrer.id,
    storeName: localCheck.referrer.name,
    slug: localCheck.referrer.slug,
    referralCode: localCheck.referrer.referralCode || clean,
    rewardType: params.settings.rewardType,
    referrerRewardAmount: params.settings.referrerRewardAmount,
    refereeRewardAmount: params.settings.refereeRewardAmount,
    rewardUnit: params.settings.rewardUnit,
  };
}

export async function recordReferralSignup(params: {
  refereeStoreId: string;
  referralCode: string;
  referrerStoreId?: string;
  settings: ReferralSettings;
}): Promise<{ ok: boolean; referral?: ReferralRecord; error?: string }> {
  const clean = normalizeReferralCode(params.referralCode);
  if (!clean) return { ok: false, error: 'Empty referral code.' };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('apply_referral_on_signup', {
        p_referee_store_id: params.refereeStoreId,
        p_referral_code: clean,
      });
      if (!error && data && typeof data === 'object') {
        const res = data as Row;
        if (!res.ok) {
          return { ok: false, error: res.error ? String(res.error) : 'Could not apply referral.' };
        }
        if (res.referral) {
          const mapped = mapReferralRow(res.referral as Row);
          const local = readJson<ReferralRecord[]>(REFERRALS_KEY, []).filter(
            (r) => r.id !== mapped.id
          );
          writeJson(REFERRALS_KEY, [mapped, ...local]);
          return { ok: true, referral: mapped };
        }
      }
    } catch {
      // fallback to local record
    }
  }

  if (!params.referrerStoreId || params.referrerStoreId === params.refereeStoreId) {
    return { ok: false, error: 'Could not verify referring store.' };
  }

  const draft: ReferralRecord = {
    id: `ref-${Date.now()}`,
    referrerStoreId: params.referrerStoreId,
    refereeStoreId: params.refereeStoreId,
    referralCodeUsed: clean,
    rewardType: params.settings.rewardType === 'cashback' ? 'cashback' : 'discount',
    referrerRewardAmount: params.settings.referrerRewardAmount,
    refereeRewardAmount: params.settings.refereeRewardAmount,
    status: params.settings.minTrigger === 'signup' ? 'eligible' : 'pending',
    paidAt: null,
    createdAt: new Date().toISOString(),
  };
  const local = readJson<ReferralRecord[]>(REFERRALS_KEY, []);
  writeJson(REFERRALS_KEY, [draft, ...local]);
  return { ok: true, referral: draft };
}

export async function markReferralEligibleOnPaid(refereeStoreId: string): Promise<void> {
  const local = readJson<ReferralRecord[]>(REFERRALS_KEY, []);
  const nextLocal = local.map((r) =>
    r.refereeStoreId === refereeStoreId && r.status === 'pending'
      ? { ...r, status: 'eligible' as ReferralStatus, updatedAt: new Date().toISOString() }
      : r
  );
  writeJson(REFERRALS_KEY, nextLocal);

  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.rpc('mark_referral_eligible_on_paid', {
      p_referee_store_id: refereeStoreId,
    });
  } catch {
    // ignore if migration not yet applied
  }
}

export async function adminUpdateReferralStatus(params: {
  referralId: string;
  status: ReferralStatus;
  rewardType?: ReferralRewardType;
  adminNote?: string;
}): Promise<{ ok: boolean; referral?: ReferralRecord; error?: string }> {
  const nowIso = new Date().toISOString();
  const isPaidLike = params.status === 'paid' || params.status === 'applied_discount';

  const local = readJson<ReferralRecord[]>(REFERRALS_KEY, []);
  let updatedLocal: ReferralRecord | undefined;
  const nextLocal = local.map((r) => {
    if (r.id !== params.referralId) return r;
    updatedLocal = {
      ...r,
      status: params.status,
      rewardType: params.rewardType || r.rewardType,
      adminNote: params.adminNote !== undefined ? params.adminNote.trim() : r.adminNote,
      paidAt: isPaidLike ? nowIso : r.paidAt,
      updatedAt: nowIso,
    };
    return updatedLocal;
  });
  writeJson(REFERRALS_KEY, nextLocal);

  if (!isSupabaseConfigured || !supabase) {
    return { ok: true, referral: updatedLocal };
  }
  try {
    const patch: Row = {
      status: params.status,
      updated_at: nowIso,
    };
    if (params.rewardType) patch.reward_type = params.rewardType;
    if (params.adminNote !== undefined) patch.admin_note = params.adminNote.trim() || null;
    if (isPaidLike) patch.paid_at = nowIso;

    const { data, error } = await supabase
      .from('referrals')
      .update(patch)
      .eq('id', params.referralId)
      .select('*')
      .single();
    if (error) {
      return { ok: false, error: error.message };
    }
    const mapped = mapReferralRow(data as Row);
    writeJson(
      REFERRALS_KEY,
      nextLocal.map((r) => (r.id === mapped.id ? mapped : r))
    );
    return { ok: true, referral: mapped };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not update referral status.',
    };
  }
}
