import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { normalizeEdgeFunctionSlug } from '../utils/edgeFunction';

const ORDER_PUSH_FN = normalizeEdgeFunctionSlug(
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SEND_ORDER_PUSH_FN,
  'hyper-responder'
);

/**
 * Fires a best-effort background Web Push notification via Supabase Edge Function
 * (`hyper-responder` / `send-order-push`) whenever a new order is placed. Never blocks checkout.
 */
export function triggerNewOrderPushAlert(params: {
  storeId: string;
  orderId: string;
  orderCode?: string;
}): void {
  if (!isSupabaseConfigured || !supabase || !params.storeId || !params.orderId) return;
  void supabase.functions
    .invoke(ORDER_PUSH_FN, {
      body: {
        storeId: params.storeId,
        orderId: params.orderId,
        orderCode: params.orderCode,
      },
    })
    .catch(() => {
      // Push notifications are best-effort; never disrupt customer order placement.
    });
}
