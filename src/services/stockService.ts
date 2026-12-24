import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Product, StockLog, StockLogReason } from '../types';
import { invalidateCachePrefix } from '../utils/cache';
import { mapProductRow } from './api';

type Row = Record<string, unknown>;

const LOCAL_STOCK_LOGS_KEY = 'snaporder_stock_logs_v1';

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

function readLocalLogs(): StockLog[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(LOCAL_STOCK_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockLog[]) : [];
  } catch {
    return [];
  }
}

function appendLocalLog(log: StockLog): void {
  try {
    if (typeof window === 'undefined') return;
    const all = [log, ...readLocalLogs()].slice(0, 250);
    window.localStorage.setItem(LOCAL_STOCK_LOGS_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

function isMissingStockSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42883' || // function does not exist
    code === '42P01' || // relation does not exist
    code === '42703' || // column does not exist
    code === 'PGRST202' || // function not in schema cache
    code === 'PGRST204' || // column not in schema cache
    msg.includes('could not find the function') ||
    msg.includes('stock_logs') ||
    msg.includes('track_stock') ||
    msg.includes('stock_qty')
  );
}

export async function adjustProductStockInSupabase(params: {
  product: Product;
  changeQty: number;
  reason: StockLogReason;
  note?: string;
}): Promise<{ product: Product; log: StockLog; syncedToDb: boolean }> {
  const { product, changeQty, reason, note } = params;
  const currentQty = Math.max(0, Math.floor(Number(product.stockQty ?? 0)));
  const newQty = Math.max(0, currentQty + Math.floor(changeQty));
  const trackStock = product.trackStock !== false;
  const newAvailable = trackStock
    ? newQty === 0
      ? false
      : changeQty > 0 && newQty > 0
      ? true
      : typeof product.isAvailable === 'boolean'
      ? product.isAvailable
      : product.inStock
    : product.inStock;

  const optimisticProduct: Product = {
    ...product,
    trackStock,
    stockQty: newQty,
    isAvailable: newAvailable,
    inStock: newAvailable,
  };

  const localLog: StockLog = {
    id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    storeId: product.shopId,
    productId: product.id,
    productName: product.name,
    changeQty: Math.floor(changeQty),
    reason,
    note: note?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  if (!isSupabaseConfigured || !supabase || !isUuid(product.id)) {
    appendLocalLog(localLog);
    return { product: optimisticProduct, log: localLog, syncedToDb: false };
  }

  try {
    const { data, error } = await supabase.rpc('adjust_product_stock', {
      p_product_id: product.id,
      p_change_qty: Math.floor(changeQty),
      p_reason: reason,
      p_note: note?.trim() || null,
    });

    if (error) {
      if (isMissingStockSchemaError(error)) {
        // Fallback: keep basic in_stock toggle working before migration is run
        await supabase
          .from('products')
          .update({ in_stock: newAvailable, updated_at: new Date().toISOString() })
          .eq('id', product.id);
        appendLocalLog(localLog);
        invalidateCachePrefix('stores:');
        invalidateCachePrefix('menu:');
        return { product: optimisticProduct, log: localLog, syncedToDb: false };
      }
      throw new Error(error.message || 'Could not update stock quantity.');
    }

    invalidateCachePrefix('stores:');
    invalidateCachePrefix('menu:');
    const mapped = data ? mapProductRow(data as Row) : optimisticProduct;
    return { product: mapped, log: localLog, syncedToDb: true };
  } catch (err) {
    if (err instanceof Error) throw err;
    throw new Error('Could not update stock quantity.');
  }
}

/**
 * Triggers atomic server-side stock deduction ONLY when an order is marked `delivered` (`restore=false`)
 * or restoration when an already-delivered order is returned/restocked (`restore=true`).
 * Safe & non-blocking if the inventory SQL migration hasn't been executed yet.
 */
export async function deductOrRestoreOrderStock(
  orderId: string,
  restore: boolean = false
): Promise<{ ok: boolean; updatedProducts?: number; skipped?: boolean }> {
  if (!isSupabaseConfigured || !supabase || !isUuid(orderId)) {
    return { ok: false, skipped: true };
  }

  try {
    const { data, error } = await supabase.rpc('deduct_order_stock', {
      p_order_id: orderId,
      p_restore: restore,
    });
    if (error) {
      if (!isMissingStockSchemaError(error)) {
        console.warn('[STOCK_RPC_WARNING]', error.message);
      }
      return { ok: false };
    }
    invalidateCachePrefix('stores:');
    invalidateCachePrefix('menu:');
    const res = (data || {}) as { ok?: boolean; updatedProducts?: number; skipped?: boolean };
    return {
      ok: Boolean(res.ok),
      updatedProducts: typeof res.updatedProducts === 'number' ? res.updatedProducts : undefined,
      skipped: Boolean(res.skipped),
    };
  } catch {
    return { ok: false };
  }
}

export async function fetchStoreStockLogs(
  storeId: string,
  productsById?: Map<string, Product>
): Promise<{ logs: StockLog[]; fromDb: boolean }> {
  const localMatches = readLocalLogs()
    .filter((l) => l.storeId === storeId)
    .map((l) => ({
      ...l,
      productName: l.productName || productsById?.get(l.productId)?.name || 'Item',
    }));

  if (!isSupabaseConfigured || !supabase || !isUuid(storeId)) {
    return { logs: localMatches, fromDb: false };
  }

  try {
    const { data, error } = await supabase
      .from('stock_logs')
      .select('id, store_id, product_id, change_qty, reason, note, created_at')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      if (isMissingStockSchemaError(error)) {
        return { logs: localMatches, fromDb: false };
      }
      throw new Error(error.message);
    }

    const mapped: StockLog[] = (data || []).map((row) => {
      const r = row as Row;
      const pid = String(r.product_id || '');
      return {
        id: String(r.id || ''),
        storeId: String(r.store_id || ''),
        productId: pid,
        productName: productsById?.get(pid)?.name || 'Catalog Item',
        changeQty: Number(r.change_qty || 0),
        reason: (String(r.reason || 'manual_adjustment') as StockLogReason),
        note: r.note ? String(r.note) : undefined,
        createdAt: String(r.created_at || new Date().toISOString()),
      };
    });

    return { logs: mapped, fromDb: true };
  } catch {
    return { logs: localMatches, fromDb: false };
  }
}
