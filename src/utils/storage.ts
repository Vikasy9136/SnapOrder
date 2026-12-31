import { SEED_DATABASE } from '../data/seedData';
import type { LoyaltyAccount, SnapOrderDatabase } from '../types';
import { normalizePhone } from './commerce';

const STORAGE_KEY = 'duklo_db_v1';
const LEGACY_STORAGE_KEYS = ['snaporder_db_v1', 'dukaanqr_db_v1'];

export function loadDatabase(): SnapOrderDatabase {
  if (typeof window === 'undefined') return SEED_DATABASE;
  try {
    let raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        const legacy = window.localStorage.getItem(legacyKey);
        if (legacy) {
          raw = legacy;
          window.localStorage.setItem(STORAGE_KEY, legacy);
          break;
        }
      }
    }
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_DATABASE));
      return SEED_DATABASE;
    }
    const parsed = JSON.parse(raw) as Partial<SnapOrderDatabase>;
    if (!Array.isArray(parsed.shops)) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_DATABASE));
      return SEED_DATABASE;
    }
    return {
      shops: parsed.shops,
      products: Array.isArray(parsed.products) ? parsed.products : SEED_DATABASE.products,
      orders: Array.isArray(parsed.orders) ? parsed.orders : SEED_DATABASE.orders,
      offers: Array.isArray(parsed.offers) ? parsed.offers : SEED_DATABASE.offers,
      loyaltyAccounts: Array.isArray(parsed.loyaltyAccounts)
        ? parsed.loyaltyAccounts
        : SEED_DATABASE.loyaltyAccounts,
      campaigns: Array.isArray(parsed.campaigns)
        ? parsed.campaigns
        : SEED_DATABASE.campaigns,
      subscriptionPlans: Array.isArray(parsed.subscriptionPlans)
        ? parsed.subscriptionPlans
        : SEED_DATABASE.subscriptionPlans,
      subscriptionPayments: Array.isArray(parsed.subscriptionPayments)
        ? parsed.subscriptionPayments
        : SEED_DATABASE.subscriptionPayments,
      siteSettings: parsed.siteSettings,
    };
  } catch {
    return SEED_DATABASE;
  }
}

export function saveDatabase(db: SnapOrderDatabase): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetDatabase(): SnapOrderDatabase {
  saveDatabase(SEED_DATABASE);
  return SEED_DATABASE;
}

export function getLoyaltyAccount(
  accounts: LoyaltyAccount[],
  shopId: string,
  phone: string
): LoyaltyAccount | undefined {
  const norm = normalizePhone(phone);
  if (norm.length < 10) return undefined;
  return accounts.find((a) => a.shopId === shopId && normalizePhone(a.customerPhone) === norm);
}
