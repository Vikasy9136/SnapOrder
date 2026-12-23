// Supabase Edge Function: razorpay-verify
// Handles server-side Razorpay order creation & HMAC-SHA256 payment verification.
//
// Required Edge Function Secrets (NEVER expose in frontend VITE_* env vars):
//   supabase secrets set RAZORPAY_KEY_ID=rzp_live_...
//   supabase secrets set RAZORPAY_KEY_SECRET=...
//   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...
//   supabase secrets set SUPABASE_URL=https://<project-ref>.supabase.co
//
// Deploy with:
//   supabase functions deploy razorpay-verify

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function computeHmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
  const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';

  if (!supabaseUrl || !serviceRoleKey || !razorpayKeyId || !razorpayKeySecret) {
    return jsonResponse(
      { error: 'Razorpay or Supabase server secrets are not configured.' },
      500
    );
  }

  // Require authenticated caller (shop owner or super admin)
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return jsonResponse({ error: 'Missing Authorization bearer token.' }, 401);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !authData?.user) {
    return jsonResponse({ error: 'Invalid or expired session token.' }, 401);
  }

  const caller = authData.user;
  const isSuperAdmin = caller.app_metadata?.role === 'admin';

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const action = String(payload.action || '');
  const shopId = String(payload.shopId || '');
  const planId = String(payload.planId || '');

  if (!shopId || !planId) {
    return jsonResponse({ error: 'shopId and planId are required.' }, 400);
  }

  // Authorize caller owns the target shop (or is super admin)
  const { data: shop, error: shopErr } = await supabaseAdmin
    .from('shops')
    .select('id, name, owner_id, slug')
    .eq('id', shopId)
    .single();

  if (shopErr || !shop) {
    return jsonResponse({ error: 'Store not found.' }, 404);
  }
  if (!isSuperAdmin && shop.owner_id !== caller.id) {
    return jsonResponse({ error: 'You are not authorized to manage billing for this store.' }, 403);
  }

  // Fetch authoritative plan pricing from DB — never trust client-submitted amounts
  const { data: plan, error: planErr } = await supabaseAdmin
    .from('subscription_plans')
    .select('*')
    .eq('id', planId)
    .eq('is_active', true)
    .single();

  if (planErr || !plan) {
    return jsonResponse({ error: 'Selected subscription plan not found or inactive.' }, 404);
  }

  const amountInr = Number(plan.price_inr);
  if (!Number.isFinite(amountInr) || amountInr <= 0) {
    return jsonResponse({ error: 'Free/trial plans do not require Razorpay checkout.' }, 400);
  }

  // ACTION 1: Create Razorpay Order server-side
  if (action === 'create_order') {
    const amountPaise = Math.round(amountInr * 100);
    const receipt = `so_${String(shop.slug).slice(0, 14)}_${Date.now().toString(36)}`;
    const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          shop_id: shop.id,
          plan_id: plan.id,
          plan_name: plan.name,
        },
      }),
    });

    if (!rzpRes.ok) {
      const errText = await rzpRes.text();
      return jsonResponse({ error: 'Failed to create Razorpay order.', details: errText }, 502);
    }

    const rzpOrder = (await rzpRes.json()) as { id: string; amount: number; currency: string };

    // Record pending payment ledger row
    await supabaseAdmin.from('subscription_payments').insert({
      shop_id: shop.id,
      shop_name: shop.name,
      plan_id: plan.id,
      plan_name: plan.name,
      amount_inr: amountInr,
      razorpay_order_id: rzpOrder.id,
      status: 'pending',
    });

    return jsonResponse({
      orderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId: razorpayKeyId,
      planName: plan.name,
    });
  }

  // ACTION 2: Verify HMAC-SHA256 Razorpay Signature & Activate Plan
  if (action === 'verify_payment') {
    const razorpayOrderId = String(payload.razorpay_order_id || '');
    const razorpayPaymentId = String(payload.razorpay_payment_id || '');
    const razorpaySignature = String(payload.razorpay_signature || '');

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return jsonResponse(
        { error: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.' },
        400
      );
    }

    const expectedSignature = await computeHmacSha256Hex(
      razorpayKeySecret,
      `${razorpayOrderId}|${razorpayPaymentId}`
    );

    if (!timingSafeEqual(expectedSignature, razorpaySignature)) {
      return jsonResponse({ error: 'Payment signature verification failed.' }, 400);
    }

    const now = new Date();
    const expiresAt = new Date(now);
    expiresAt.setDate(expiresAt.getDate() + Number(plan.duration_days || 30));

    const billingCycle = plan.billing_cycle === 'yearly' ? 'yearly' : 'monthly';

    // Update shop plan & expiry
    await supabaseAdmin
      .from('shops')
      .update({
        plan: billingCycle,
        plan_id: plan.id,
        plan_expires_at: expiresAt.toISOString(),
        status: 'active',
        updated_at: now.toISOString(),
      })
      .eq('id', shop.id);

    // Update existing pending payment or insert verified record
    const { data: updatedPayment } = await supabaseAdmin
      .from('subscription_payments')
      .update({
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature,
        status: 'paid',
        period_start: now.toISOString(),
        period_end: expiresAt.toISOString(),
      })
      .eq('razorpay_order_id', razorpayOrderId)
      .eq('shop_id', shop.id)
      .select('*')
      .maybeSingle();

    if (!updatedPayment) {
      await supabaseAdmin.from('subscription_payments').insert({
        shop_id: shop.id,
        shop_name: shop.name,
        plan_id: plan.id,
        plan_name: plan.name,
        amount_inr: amountInr,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature,
        status: 'paid',
        period_start: now.toISOString(),
        period_end: expiresAt.toISOString(),
      });
    }

    return jsonResponse({
      verified: true,
      plan: billingCycle,
      planId: plan.id,
      planExpiresAt: expiresAt.toISOString(),
      razorpayPaymentId,
    });
  }

  return jsonResponse({ error: 'Unsupported action. Use "create_order" or "verify_payment".' }, 400);
});
