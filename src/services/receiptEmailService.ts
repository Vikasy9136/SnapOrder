import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Order, Shop } from '../types';
import { generateOrderReceiptPdfBase64 } from '../utils/receiptPdf';
import { normalizeEdgeFunctionSlug } from '../utils/edgeFunction';

export interface SendReceiptEmailResult {
  sent: boolean;
  customerEmailSent?: boolean;
  ownerEmailSent?: boolean;
  filename: string;
  error: string | null;
}

const RECEIPT_EMAIL_FN = normalizeEdgeFunctionSlug(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SEND_RECEIPT_EMAIL_FN,
  'bright-action'
);

async function extractEdgeError(error: unknown): Promise<string | undefined> {
  const errObj = error as {
    context?: Response | { json?: () => Promise<unknown> };
  };
  const ctx = errObj?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const cloned =
        typeof (ctx as Response).clone === 'function' ? (ctx as Response).clone() : ctx;
      const jsonFn = (cloned as { json?: () => Promise<unknown> }).json;
      if (typeof jsonFn === 'function') {
        const body = (await jsonFn.call(cloned)) as { emailError?: string; error?: string; message?: string };
        if (body?.emailError || body?.error || body?.message) {
          return String(body.emailError || body.error || body.message);
        }
      }
    } catch {
      // ignore non-JSON body
    }
  }
  return undefined;
}

/**
 * Generates the order's Receipt PDF as Base64 and invokes `send-order-receipt-email`
 * asynchronously so checkout never blocks or fails if SMTP is slow/unavailable.
 */
export async function sendOrderReceiptPdfEmail(params: {
  order: Order;
  shop: Shop;
  customerEmail?: string;
  sendToOwner?: boolean;
}): Promise<SendReceiptEmailResult> {
  const { base64, filename } = generateOrderReceiptPdfBase64(params.order, params.shop);

  if (!isSupabaseConfigured || !supabase) {
    return {
      sent: false,
      filename,
      error: 'Connect Supabase & deploy send-order-receipt-email to send live PDF receipts.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke(RECEIPT_EMAIL_FN, {
      body: {
        orderId: params.order.id,
        storeId: params.order.shopId || params.shop.id,
        customerEmail: params.customerEmail?.trim().toLowerCase() || undefined,
        customerPhone: params.order.customerPhone,
        pdfBase64: base64,
        filename,
        sendToOwner: Boolean(params.sendToOwner),
      },
    });

    if (error) {
      const serverMsg = await extractEdgeError(error);
      return {
        sent: false,
        filename,
        error:
          serverMsg ||
          error.message ||
          `Could not reach ${RECEIPT_EMAIL_FN}. Deploy it in Supabase Edge Functions.`,
      };
    }

    const payload = (data || {}) as {
      emailSent?: boolean;
      customerEmailSent?: boolean;
      ownerEmailSent?: boolean;
      emailError?: string | null;
      error?: string;
    };

    return {
      sent: Boolean(payload.emailSent),
      customerEmailSent: Boolean(payload.customerEmailSent),
      ownerEmailSent: Boolean(payload.ownerEmailSent),
      filename,
      error: payload.emailError || payload.error || null,
    };
  } catch (err) {
    return {
      sent: false,
      filename,
      error: err instanceof Error ? err.message : 'Receipt email delivery failed.',
    };
  }
}
