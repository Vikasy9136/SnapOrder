// Supabase Edge Function: send-order-push (deployed as `hyper-responder`)
// Sends Web Push notifications to all subscribed devices for a store when a new order is placed.
//
// Required Supabase Edge Function Secrets:
//   VAPID_PUBLIC_KEY   — Base64url VAPID public key (matches VITE_VAPID_PUBLIC_KEY in client)
//   VAPID_PRIVATE_KEY  — Base64url VAPID private key (SERVER-SIDE ONLY)
//   VAPID_SUBJECT      — Optional contact mailto: or https:// URL (defaults to platform support email)
//
// Security:
//   - Validates order exists in public.orders and belongs to the requested store_id.
//   - Fetches platform_settings (brand_name/app_name, logo_url) dynamically from DB.
//   - Automatically prunes stale 404/410 push endpoints.
//   - Never logs private keys or subscription auth secrets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isOriginAllowed(origin: string): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin.trim());
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    if (parsed.protocol === 'https:') {
      return (
        parsed.hostname.endsWith('.run.app') ||
        parsed.hostname.endsWith('.ai.studio') ||
        parsed.hostname.endsWith('.vercel.app') ||
        parsed.hostname.endsWith('.netlify.app')
      );
    }
  } catch {
    return false;
  }
  return false;
}

function safeCorsHeaders(req: Request): Record<string, string> {
  const origin = (req.headers.get('Origin') || '').trim();
  const siteUrl = (Deno.env.get('SITE_URL') || '').trim().replace(/\/+$/, '');
  const allowOrigin = origin && (isOriginAllowed(origin) || origin === siteUrl)
    ? origin
    : siteUrl || 'https://snaporder.ai.studio';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  const cors = safeCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: cors });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405, cors);
  }

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
    const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
    const vapidPublicKey = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim();
    const vapidPrivateKey = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ ok: false, error: 'Supabase server secrets missing.' }, 500, cors);
    }
    if (!vapidPublicKey || !vapidPrivateKey) {
      return jsonResponse(
        {
          ok: true,
          sent: 0,
          skipped: true,
          reason: 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY secrets not configured yet.',
        },
        200,
        cors
      );
    }

    const body = (await req.json()) as {
      storeId?: string;
      store_id?: string;
      orderId?: string;
      order_id?: string;
      orderCode?: string;
    };

    const storeId = String(body.storeId || body.store_id || '').trim();
    const orderId = String(body.orderId || body.order_id || '').trim();

    if (!isUuid(storeId) || !isUuid(orderId)) {
      return jsonResponse({ ok: false, error: 'Valid storeId and orderId UUIDs required.' }, 400, cors);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Verify order exists and belongs to the target store
    const { data: orderRow, error: orderErr } = await admin
      .from('orders')
      .select('id, order_code, shop_id, customer_name, total_amount, payment_method')
      .eq('id', orderId)
      .eq('shop_id', storeId)
      .maybeSingle();

    if (orderErr || !orderRow) {
      return jsonResponse({ ok: false, error: 'Order not found for this store.' }, 404, cors);
    }

    const [{ data: shopRow }, { data: platformRow }, { data: subs, error: subErr }] = await Promise.all([
      admin.from('shops').select('slug, name').eq('id', storeId).maybeSingle(),
      admin.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
      admin
        .from('store_push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('store_id', storeId),
    ]);

    if (subErr) {
      console.error('[PUSH_SUBS_FETCH_ERROR]', subErr.message);
      return jsonResponse({ ok: false, error: subErr.message }, 500, cors);
    }
    if (!subs || subs.length === 0) {
      return jsonResponse({ ok: true, sent: 0, message: 'No subscribed devices for this store.' }, 200, cors);
    }

    const appName = String(
      (platformRow as Record<string, unknown> | null)?.brand_name ||
      (platformRow as Record<string, unknown> | null)?.app_name ||
      'Duklo'
    ).trim();
    const logoUrl = String(
      (platformRow as Record<string, unknown> | null)?.logo_url || '/brand/app-icon-512.png'
    ).trim();
    const supportEmail = String(
      (platformRow as Record<string, unknown> | null)?.support_email || 'vikashometv91@gmail.com'
    ).trim();
    const vapidSubject = (Deno.env.get('VAPID_SUBJECT') || `mailto:${supportEmail}`).trim();

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const amount = Math.round(Number(orderRow.total_amount) || 0);
    const orderCode = String(orderRow.order_code || body.orderCode || '').trim();
    const shopSlug = String(shopRow?.slug || '').trim();
    const targetUrl = shopSlug ? `/${shopSlug}/dashboard?tab=orders` : '/dashboard';
    const paymentTag = String(orderRow.payment_method || '').toLowerCase() === 'upi' ? 'UPI' : 'COD';

    const notificationPayload = JSON.stringify({
      title: `${appName}: New Order #${orderCode}`,
      body: `${String(orderRow.customer_name || 'Customer')} · ₹${amount.toLocaleString('en-IN')} (${paymentTag})`,
      icon: logoUrl || '/brand/app-icon-512.png',
      data: {
        url: targetUrl,
        orderId: String(orderRow.id),
        orderCode,
      },
    });

    let sent = 0;
    let failed = 0;
    const staleIds: string[] = [];

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: String(sub.endpoint),
              keys: {
                p256dh: String(sub.p256dh),
                auth: String(sub.auth),
              },
            },
            notificationPayload,
            { TTL: 120, urgency: 'high' }
          );
          sent += 1;
        } catch (err) {
          failed += 1;
          const statusCode = (err as { statusCode?: number } | null)?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(String(sub.id));
          } else {
            console.error('[PUSH_SEND_ERROR]', statusCode || 'unknown');
          }
        }
      })
    );

    if (staleIds.length > 0) {
      await admin.from('store_push_subscriptions').delete().in('id', staleIds);
    }

    return jsonResponse({ ok: true, sent, failed, pruned: staleIds.length }, 200, cors);
  } catch (err) {
    console.error('[SEND_ORDER_PUSH_ERROR]', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Unexpected push error' },
      500,
      cors
    );
  }
});
