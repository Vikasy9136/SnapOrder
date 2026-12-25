// Supabase Edge Function: send-order-receipt-email
// Sends a branded SnapOrder HTML email with the generated Receipt PDF attached
// via Gmail SMTP secrets (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SITE_URL`).
//
// SECURITY:
//   - All secrets are read strictly from Deno.env.get(...).
//   - Strips spaces from SMTP_PASS; never logs or returns SMTP_PASS.
//   - Strict tenant-scoped lookup on public.orders (WHERE id = orderId AND shop_id = storeId).
//   - Sanitizes PDF filename, validates Base64 content & caps attachment size at 2 MB.
//   - If called anonymously (checkout flow) with a customerPhone, confirms it matches the order's phone
//     unless the caller holds an authenticated admin or matching store owner JWT.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MAX_PDF_BASE64_LENGTH = 2_800_000; // ~2.1 MB decoded

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // ignore malformed URL
  }
  return fallback;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function sanitizePdfFilename(raw: unknown, fallbackOrderCode: string): string {
  const base = String(raw || `SnapOrder-Receipt-${fallbackOrderCode || 'ORDER'}.pdf`)
    .trim()
    .replace(/[\r\n"\\/:*?<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const withExt = base.toLowerCase().endsWith('.pdf') ? base : `${base || 'SnapOrder-Receipt'}.pdf`;
  return withExt;
}

function normalizePhoneTail(phone: string): string {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

function base64EncodeUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function wrapBase64(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  return clean.match(/.{1,76}/g)?.join('\r\n') || clean;
}

function formatInrPlain(amount: unknown): string {
  const num = Math.round(Number(amount) || 0);
  return `₹${num.toLocaleString('en-IN')}`;
}

function isOriginAllowed(origin: string, allowedList: string[]): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedList.includes(normalized)) return true;

  for (const pattern of allowedList) {
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
      if (new RegExp(`^${escaped}$`, 'i').test(normalized)) {
        return true;
      }
    }
  }

  try {
    const parsed = new URL(normalized);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.run.app') &&
      (parsed.hostname.startsWith('ais-dev-') || parsed.hostname.startsWith('ais-pre-'))
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Zero-dependency Gmail SMTP sender with `multipart/mixed` PDF attachment support
 * over SSL/TLS (port 465) or STARTTLS (port 587). Never logs or exposes `params.pass`.
 */
async function sendMailWithPdfViaSmtp(params: {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  pdfBase64: string;
  pdfFilename: string;
}): Promise<{ sent: boolean; error: string | null }> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  let conn: Deno.Conn | null = null;
  let buffer = '';
  let step = 'connect';

  const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`SMTP ${label} timed out after ${ms / 1000}s`));
      }, ms);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        }
      );
    });

  const readResponse = async (): Promise<string> => {
    while (true) {
      const lines = buffer.split(/\r?\n/);
      for (let i = 0; i < lines.length - 1; i += 1) {
        const line = lines[i];
        if (/^\d{3} /.test(line)) {
          const full = lines.slice(0, i + 1).join('\r\n');
          buffer = lines.slice(i + 1).join('\r\n');
          return full;
        }
      }
      const chunk = new Uint8Array(4096);
      const n = await withTimeout(conn!.read(chunk), 15000, `${step} read`);
      if (n === null) {
        const remaining = buffer;
        buffer = '';
        return remaining;
      }
      buffer += decoder.decode(chunk.subarray(0, n));
    }
  };

  const sendLine = async (line: string): Promise<void> => {
    await withTimeout(conn!.write(encoder.encode(`${line}\r\n`)), 15000, `${step} write`);
  };

  const expectCode = async (prefixes: string[], currentStep: string): Promise<void> => {
    step = currentStep;
    const resp = await readResponse();
    if (!prefixes.some((p) => resp.startsWith(p))) {
      throw new Error(`SMTP ${currentStep} failed: ${resp.trim().slice(0, 220) || 'empty reply'}`);
    }
  };

  try {
    step = `connect (${params.host}:${params.port})`;
    if (params.port === 465) {
      conn = await withTimeout(
        Deno.connectTls({ hostname: params.host, port: params.port }),
        15000,
        'TLS connect'
      );
    } else {
      conn = await withTimeout(
        Deno.connect({ hostname: params.host, port: params.port }),
        15000,
        'TCP connect'
      );
    }

    await expectCode(['220'], 'greeting');
    await sendLine('EHLO snaporder.local');
    await expectCode(['250'], 'EHLO');

    if (params.port !== 465) {
      await sendLine('STARTTLS');
      await expectCode(['220'], 'STARTTLS');
      conn = await withTimeout(
        Deno.startTls(conn as Deno.TcpConn, { hostname: params.host }),
        15000,
        'STARTTLS upgrade'
      );
      buffer = '';
      await sendLine('EHLO snaporder.local');
      await expectCode(['250'], 'EHLO after TLS');
    }

    await sendLine('AUTH LOGIN');
    await expectCode(['334'], 'AUTH LOGIN');
    await sendLine(btoa(params.user));
    await expectCode(['334'], 'AUTH USER');
    await sendLine(btoa(params.pass));
    await expectCode(['235'], 'AUTH PASS (check 16-char Gmail App Password)');

    const safeFrom = sanitizeHeaderValue(params.user);
    const safeTo = sanitizeHeaderValue(params.to);
    const safeSubject = sanitizeHeaderValue(params.subject);
    const safeFilename = sanitizePdfFilename(params.pdfFilename, 'ORDER');
    const mixedBoundary = `so_mix_${crypto.randomUUID().replace(/-/g, '')}`;
    const altBoundary = `so_alt_${crypto.randomUUID().replace(/-/g, '')}`;

    await sendLine(`MAIL FROM:<${safeFrom}>`);
    await expectCode(['250'], 'MAIL FROM');
    await sendLine(`RCPT TO:<${safeTo}>`);
    await expectCode(['250', '251'], 'RCPT TO');
    await sendLine('DATA');
    await expectCode(['354'], 'DATA');

    const encodedSubject = `=?UTF-8?B?${base64EncodeUtf8(safeSubject)}?=`;
    const messageBody = [
      `From: ${sanitizeHeaderValue(params.fromName)} <${safeFrom}>`,
      `To: <${safeTo}>`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
      ``,
      `--${mixedBoundary}`,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      ``,
      `--${altBoundary}`,
      `Content-Type: text/plain; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64(base64EncodeUtf8(params.text)),
      ``,
      `--${altBoundary}`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64(base64EncodeUtf8(params.html)),
      ``,
      `--${altBoundary}--`,
      ``,
      `--${mixedBoundary}`,
      `Content-Type: application/pdf; name="${safeFilename}"`,
      `Content-Transfer-Encoding: base64`,
      `Content-Disposition: attachment; filename="${safeFilename}"`,
      ``,
      wrapBase64(params.pdfBase64),
      ``,
      `--${mixedBoundary}--`,
      `.`,
    ].join('\r\n');

    step = 'DATA write';
    await withTimeout(conn.write(encoder.encode(`${messageBody}\r\n`)), 25000, 'DATA write');
    await expectCode(['250'], 'message delivery');
    try {
      await sendLine('QUIT');
    } catch {
      // ignore QUIT errors after 250 OK
    }
    return { sent: true, error: null };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err || 'SMTP delivery failed.');
    const safeMsg = params.pass ? rawMsg.split(params.pass).join('[REDACTED]') : rawMsg;
    console.error('[RECEIPT_EMAIL_ERROR]', {
      host: params.host,
      port: params.port,
      user: params.user,
      to: params.to,
      step,
      error: safeMsg,
    });
    return { sent: false, error: safeMsg };
  } finally {
    try {
      conn?.close();
    } catch {
      // ignore close errors
    }
  }
}

function buildReceiptEmailTemplate(params: {
  audience: 'customer' | 'owner';
  siteUrl: string;
  brandName: string;
  primaryColor: string;
  secondaryColor: string;
  developerCredit: string;
  shopName: string;
  shopSlug: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  fulfillmentLabel: string;
  paymentLabel: string;
  totalAmount: number;
  itemsSummary: Array<{ name: string; quantity: number; lineTotal: number }>;
  pdfFilename: string;
  supportEmail: string;
}): { subject: string; html: string; text: string } {
  const storeUrl = `${params.siteUrl}/${params.shopSlug}`;
  const ctaUrl =
    params.audience === 'owner'
      ? `${params.siteUrl}/${params.shopSlug}/dashboard?tab=orders`
      : storeUrl;
  const ctaLabel = params.audience === 'owner' ? 'Manage Order in Dashboard' : 'Track & View Store';
  const subject =
    params.audience === 'owner'
      ? `New Order #${params.orderCode} (${formatInrPlain(params.totalAmount)}) — ${params.shopName}`
      : `Your ${params.brandName} Receipt #${params.orderCode} — ${params.shopName}`;
  const headline =
    params.audience === 'owner'
      ? `New order received at ${params.shopName}`
      : `Thank you for your order, ${params.customerName}!`;
  const intro =
    params.audience === 'owner'
      ? `A new order has been placed and its PDF receipt (${params.pdfFilename}) is attached below for your records.`
      : `Your order receipt PDF (${params.pdfFilename}) is attached to this email. Below is a quick summary of your order.`;

  const itemRows = params.itemsSummary
    .slice(0, 20)
    .map(
      (it) => `<tr>
        <td style="padding:7px 0;font-size:13px;color:#111827;border-top:1px solid #F3F4F6;">${esc(it.quantity)}× ${esc(it.name)}</td>
        <td style="padding:7px 0;font-size:13px;font-family:'Courier New',monospace;color:#111827;text-align:right;border-top:1px solid #F3F4F6;">${esc(formatInrPlain(it.lineTotal))}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(subject)}</title>
    <style>
      @media only screen and (max-width: 520px) {
        .so-card-pad { padding: 20px 18px !important; }
        .so-btn { display: block !important; width: 100% !important; text-align: center !important; box-sizing: border-box !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#FFF5EB;font-family:Arial,Helvetica,sans-serif;color:#111827;-webkit-text-size-adjust:100%;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF5EB;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #FED7AA;box-shadow:0 4px 18px rgba(17,24,39,0.06);">
            <tr>
              <td style="background:${esc(params.primaryColor)};padding:24px 28px;color:#FFFFFF;" class="so-card-pad">
                <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;line-height:1.1;">${esc(params.brandName)}</div>
                <div style="font-size:13px;opacity:0.95;margin-top:6px;">
                  ${params.audience === 'owner' ? 'New Order Alert · PDF Receipt Attached' : 'Order Confirmation · PDF Receipt Attached'}
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px;" class="so-card-pad">
                <h1 style="margin:0 0 8px;font-size:20px;line-height:1.3;color:#111827;">${esc(headline)}</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4B5563;">${esc(intro)}</p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFBF7;border:1px solid #FED7AA;border-radius:12px;padding:6px 16px;margin-bottom:16px;">
                  <tr>
                    <td style="padding:8px 0;color:#6B7280;font-size:13px;width:40%;">Order ID</td>
                    <td style="padding:8px 0;font-family:'Courier New',monospace;font-weight:700;font-size:13px;color:#111827;">#${esc(params.orderCode)}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0;color:#6B7280;font-size:13px;border-top:1px solid #FDE7D2;">Store</td>
                    <td style="padding:8px 0;font-size:13px;font-weight:700;color:#111827;border-top:1px solid #FDE7D2;">${esc(params.shopName)}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0;color:#6B7280;font-size:13px;border-top:1px solid #FDE7D2;">Customer</td>
                    <td style="padding:8px 0;font-size:13px;color:#111827;border-top:1px solid #FDE7D2;">${esc(params.customerName)} (${esc(params.customerPhone)})</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0;color:#6B7280;font-size:13px;border-top:1px solid #FDE7D2;">Order Mode</td>
                    <td style="padding:8px 0;font-size:13px;color:#111827;border-top:1px solid #FDE7D2;">${esc(params.fulfillmentLabel)}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0;color:#6B7280;font-size:13px;border-top:1px solid #FDE7D2;">Payment</td>
                    <td style="padding:8px 0;font-size:13px;font-weight:700;color:#0C831F;border-top:1px solid #FDE7D2;">${esc(params.paymentLabel)}</td>
                  </tr>
                </table>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:6px 16px;margin-bottom:18px;">
                  ${itemRows}
                  <tr>
                    <td style="padding:10px 0 6px;font-size:14px;font-weight:800;color:#111827;border-top:2px solid #E5E7EB;">Grand Total</td>
                    <td style="padding:10px 0 6px;font-size:15px;font-family:'Courier New',monospace;font-weight:800;color:#111827;text-align:right;border-top:2px solid #E5E7EB;">${esc(formatInrPlain(params.totalAmount))}</td>
                  </tr>
                </table>

                <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:11px 14px;margin-bottom:20px;font-size:12px;color:#065F46;">
                  📎 <strong>Attached Invoice:</strong> ${esc(params.pdfFilename)}
                </div>

                <a href="${esc(ctaUrl)}" class="so-btn" style="display:inline-block;background:${esc(params.secondaryColor)};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:13px 24px;border-radius:10px;">${esc(ctaLabel)}</a>
              </td>
            </tr>
            <tr>
              <td style="background:#F9FAFB;padding:16px 28px;border-top:1px solid #E5E7EB;font-size:12px;line-height:1.5;color:#6B7280;" class="so-card-pad">
                Need help? Contact ${esc(params.brandName)} Support at
                <a href="mailto:${esc(params.supportEmail)}" style="color:${esc(params.primaryColor)};font-weight:600;text-decoration:none;">${esc(params.supportEmail)}</a>.
                <div style="margin-top:6px;font-size:11px;color:#9CA3AF;">${esc(params.developerCredit)}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    subject,
    ``,
    headline,
    intro,
    ``,
    `Order ID: #${params.orderCode}`,
    `Store: ${params.shopName}`,
    `Customer: ${params.customerName} (${params.customerPhone})`,
    `Mode: ${params.fulfillmentLabel}`,
    `Payment: ${params.paymentLabel}`,
    `Grand Total: ${formatInrPlain(params.totalAmount)}`,
    ``,
    `Items:`,
    ...params.itemsSummary.map((i) => `- ${i.quantity}x ${i.name}: ${formatInrPlain(i.lineTotal)}`),
    ``,
    `View / Track: ${ctaUrl}`,
    `Support: ${params.supportEmail}`,
  ].join('\n');

  return { subject, html, text };
}

Deno.serve(async (req: Request) => {
  const siteUrl = safeUrl((Deno.env.get('SITE_URL') || '').trim(), 'https://snaporder.ai.studio');
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set(
      [siteUrl, 'https://snaporder.ai.studio', 'https://www.snaporder.ai.studio', ...extraOrigins].filter(
        Boolean
      )
    )
  );
  const allowOriginHeader = isOriginAllowed(reqOrigin, allowedOrigins) ? reqOrigin : siteUrl;

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOriginHeader,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed.' }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
    const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
    const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        {
          success: false,
          emailSent: false,
          emailError: 'Server environment is missing SUPABASE_SERVICE_ROLE_KEY.',
        },
        500,
        corsHeaders
      );
    }

    const body = (await req.json()) as {
      orderId?: string;
      storeId?: string;
      customerEmail?: string;
      customerPhone?: string;
      pdfBase64?: string;
      filename?: string;
      sendToOwner?: boolean;
    };

    const orderId = String(body.orderId || '').trim();
    const storeId = String(body.storeId || '').trim();
    const customerEmail = String(body.customerEmail || '').trim().toLowerCase();
    const providedPhoneTail = normalizePhoneTail(body.customerPhone || '');
    const sendToOwner = Boolean(body.sendToOwner);
    const rawBase64 = String(body.pdfBase64 || '')
      .replace(/^data:application\/pdf;[^,]*,/, '')
      .replace(/\s+/g, '');

    if (!isUuid(orderId) || !isUuid(storeId)) {
      return jsonResponse(
        {
          success: false,
          emailSent: false,
          emailError: 'Valid orderId and storeId UUIDs are required.',
        },
        400,
        corsHeaders
      );
    }
    if (customerEmail && !isValidEmail(customerEmail)) {
      return jsonResponse(
        { success: false, emailSent: false, emailError: 'Invalid customer email address.' },
        400,
        corsHeaders
      );
    }
    if (!rawBase64 || rawBase64.length > MAX_PDF_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      return jsonResponse(
        {
          success: false,
          emailSent: false,
          emailError: 'A valid PDF Base64 attachment (max 2 MB) is required.',
        },
        400,
        corsHeaders
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Strict tenant-scoped lookup (order must belong to storeId)
    let { data: storeRow, error: storeErr } = await admin
      .from('shops')
      .select('id, name, slug, owner_id, owner_email')
      .eq('id', storeId)
      .maybeSingle();

    if (
      storeErr &&
      (storeErr.code === '42703' || storeErr.code === 'PGRST204' || /owner_email/i.test(storeErr.message || ''))
    ) {
      const retry = await admin
        .from('shops')
        .select('id, name, slug, owner_id')
        .eq('id', storeId)
        .maybeSingle();
      storeRow = retry.data ? { ...retry.data, owner_email: null } : null;
      storeErr = retry.error;
    }

    if (storeErr) {
      console.error('[RECEIPT_EMAIL_STORE_ERROR]', storeErr.code, storeErr.message);
      return jsonResponse(
        {
          success: false,
          emailSent: false,
          emailError: `Store lookup failed (${storeErr.code || 'DB'}): ${storeErr.message}`,
        },
        500,
        corsHeaders
      );
    }

    if (!storeRow) {
      return jsonResponse(
        { success: false, emailSent: false, emailError: 'Store not found.' },
        404,
        corsHeaders
      );
    }

    const { data: orderRow, error: orderErr } = await admin
      .from('orders')
      .select(
        'id, order_code, shop_id, customer_name, customer_phone, customer_address, table_number, fulfillment_type, payment_method, payment_status, utr_number, items, total_amount'
      )
      .eq('id', orderId)
      .eq('shop_id', storeId)
      .maybeSingle();

    if (orderErr) {
      console.error('[RECEIPT_EMAIL_ORDER_ERROR]', orderErr.code, orderErr.message);
      return jsonResponse(
        {
          success: false,
          emailSent: false,
          emailError: `Order lookup failed (${orderErr.code || 'DB'}): ${orderErr.message}`,
        },
        500,
        corsHeaders
      );
    }

    if (!orderRow) {
      return jsonResponse(
        {
          success: false,
          emailSent: false,
          emailError: 'Order not found for this store.',
        },
        404,
        corsHeaders
      );
    }

    // Caller verification: allow authenticated admin/owner OR matching customer phone from checkout
    let authorizedBySession = false;
    const authHeader = req.headers.get('Authorization') || '';
    if (authHeader.toLowerCase().startsWith('bearer ') && anonKey) {
      const callerClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: callerData } = await callerClient.auth.getUser();
      const role = String(callerData?.user?.app_metadata?.role || '').toLowerCase();
      if (
        callerData?.user &&
        (role === 'admin' || callerData.user.id === String(storeRow.owner_id || ''))
      ) {
        authorizedBySession = true;
      }
    }

    const orderPhoneTail = normalizePhoneTail(String(orderRow.customer_phone || ''));
    if (!authorizedBySession) {
      if (!providedPhoneTail || providedPhoneTail !== orderPhoneTail) {
        return jsonResponse(
          {
            success: false,
            emailSent: false,
            emailError: 'Forbidden: provide matching customer phone or sign in as store owner.',
          },
          403,
          corsHeaders
        );
      }
    }

    // Clean SMTP config parsing
    const smtpHost = (Deno.env.get('SMTP_HOST') || '').trim() || 'smtp.gmail.com';
    const parsedPort = Number((Deno.env.get('SMTP_PORT') || '').trim() || '465');
    const smtpPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
    const smtpUser = (Deno.env.get('SMTP_USER') || '').trim();
    const smtpPass = (Deno.env.get('SMTP_PASS') || '').replace(/\s+/g, '');
    const supportEmail = (
      Deno.env.get('SUPPORT_EMAIL') ||
      smtpUser ||
      'vikashometv91@gmail.com'
    ).trim();

    if (!smtpUser || !smtpPass) {
      const missing: string[] = [];
      if (!smtpUser) missing.push('SMTP_USER');
      if (!smtpPass) missing.push('SMTP_PASS');
      const msg = `Missing Supabase Edge Function secret(s): ${missing.join(', ')}.`;
      console.error('[RECEIPT_EMAIL_ERROR]', { step: 'config', error: msg });
      return jsonResponse(
        { success: true, emailSent: false, emailError: msg },
        200,
        corsHeaders
      );
    }

    // Dynamic global branding from platform_settings
    const { data: platformRow } = await admin
      .from('platform_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    const pRow = (platformRow || {}) as Record<string, unknown>;
    const brandName = String(pRow.brand_name || pRow.app_name || 'SnapOrder').trim();
    const primaryColor = /^#[0-9a-fA-F]{6}$/.test(String(pRow.primary_color || '').trim())
      ? String(pRow.primary_color).trim()
      : '#FF6B00';
    const secondaryColor = /^#[0-9a-fA-F]{6}$/.test(String(pRow.secondary_color || '').trim())
      ? String(pRow.secondary_color).trim()
      : '#0C831F';
    const developerCredit = String(
      pRow.developer_credit_text || pRow.developer_credit || 'Developed by Vikas Yadav'
    ).trim();
    const effectiveSupportEmail = String(pRow.support_email || supportEmail).trim();

    const orderCode = String(orderRow.order_code || orderId.slice(0, 8));
    const pdfFilename = sanitizePdfFilename(body.filename, orderCode);
    const shopName = String(storeRow.name || `${brandName} Store`);
    const shopSlug = String(storeRow.slug || '');
    const ownerEmail = String(storeRow.owner_email || '').trim().toLowerCase();

    const fulfillmentLabel =
      orderRow.fulfillment_type === 'dine_in' && orderRow.table_number
        ? `Dine-In (Table #${orderRow.table_number})`
        : orderRow.fulfillment_type === 'self_pickup'
          ? 'Self-Pickup'
          : `Home Delivery (${String(orderRow.customer_address || '')})`;

    const paymentLabel =
      orderRow.payment_method === 'upi'
        ? `Direct UPI${orderRow.utr_number ? ` (UTR: ${orderRow.utr_number})` : ' (Pending Verification)'}`
        : 'Cash on Delivery (COD)';

    const rawItems = Array.isArray(orderRow.items) ? (orderRow.items as Record<string, unknown>[]) : [];
    const itemsSummary = rawItems.map((it) => {
      const qty = Math.max(1, Number(it.quantity) || 1);
      const price = Number(it.price) || 0;
      return {
        name: String(it.name || 'Item'),
        quantity: qty,
        lineTotal: qty * price,
      };
    });

    const errors: string[] = [];
    let customerEmailSent = false;
    let ownerEmailSent = false;

    if (customerEmail) {
      const tpl = buildReceiptEmailTemplate({
        audience: 'customer',
        siteUrl,
        brandName,
        primaryColor,
        secondaryColor,
        developerCredit,
        shopName,
        shopSlug,
        orderCode,
        customerName: String(orderRow.customer_name || 'Customer'),
        customerPhone: String(orderRow.customer_phone || ''),
        fulfillmentLabel,
        paymentLabel,
        totalAmount: Number(orderRow.total_amount) || 0,
        itemsSummary,
        pdfFilename,
        supportEmail: effectiveSupportEmail,
      });
      const res = await sendMailWithPdfViaSmtp({
        host: smtpHost,
        port: smtpPort,
        user: smtpUser,
        pass: smtpPass,
        fromName: shopName,
        to: customerEmail,
        subject: tpl.subject,
        html: tpl.html,
        text: tpl.text,
        pdfBase64: rawBase64,
        pdfFilename,
      });
      customerEmailSent = res.sent;
      if (!res.sent && res.error) errors.push(`Customer email: ${res.error}`);
    }

    if (sendToOwner && ownerEmail && isValidEmail(ownerEmail) && ownerEmail !== customerEmail) {
      const tpl = buildReceiptEmailTemplate({
        audience: 'owner',
        siteUrl,
        brandName,
        primaryColor,
        secondaryColor,
        developerCredit,
        shopName,
        shopSlug,
        orderCode,
        customerName: String(orderRow.customer_name || 'Customer'),
        customerPhone: String(orderRow.customer_phone || ''),
        fulfillmentLabel,
        paymentLabel,
        totalAmount: Number(orderRow.total_amount) || 0,
        itemsSummary,
        pdfFilename,
        supportEmail: effectiveSupportEmail,
      });
      const res = await sendMailWithPdfViaSmtp({
        host: smtpHost,
        port: smtpPort,
        user: smtpUser,
        pass: smtpPass,
        fromName: `${brandName} Orders`,
        to: ownerEmail,
        subject: tpl.subject,
        html: tpl.html,
        text: tpl.text,
        pdfBase64: rawBase64,
        pdfFilename,
      });
      ownerEmailSent = res.sent;
      if (!res.sent && res.error) errors.push(`Owner email: ${res.error}`);
    }

    const attemptedAny = Boolean(customerEmail) || (sendToOwner && Boolean(ownerEmail));
    if (!attemptedAny) {
      return jsonResponse(
        {
          success: true,
          emailSent: false,
          customerEmailSent: false,
          ownerEmailSent: false,
          emailError: 'No valid recipient email address provided.',
        },
        200,
        corsHeaders
      );
    }

    const emailSent = customerEmailSent || ownerEmailSent;
    return jsonResponse(
      {
        success: true,
        emailSent,
        customerEmailSent,
        ownerEmailSent,
        emailError: errors.length > 0 ? errors.join(' | ') : null,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('[RECEIPT_EMAIL_ERROR]', msg);
    return jsonResponse(
      { success: false, emailSent: false, emailError: msg },
      500,
      corsHeaders
    );
  }
});
