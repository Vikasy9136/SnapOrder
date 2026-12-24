// Supabase Edge Function: admin-create-store (deployed as `smooth-endpoint`)
// Atomically creates/links a store owner in Supabase Auth (service role),
// inserts or approves the store record in public.shops (with rollback on failure),
// and sends the branded SnapOrder HTML Welcome Email via Gmail SMTP.
//
// SECURITY:
//   - SUPABASE_SERVICE_ROLE_KEY, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SITE_URL, ALLOWED_ORIGINS
//     are read EXCLUSIVELY from server-side Deno.env secrets.
//   - Never logs or returns SMTP_PASS.
//   - Caller MUST present a valid authenticated Super Admin JWT (app_metadata.role === 'admin').

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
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
  return b64.match(/.{1,76}/g)?.join('\r\n') || b64;
}

function isOriginAllowed(origin: string, allowedList: string[]): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedList.includes(normalized)) return true;

  // Allow explicitly configured wildcard patterns like https://ais-dev-*.run.app
  for (const pattern of allowedList) {
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
      if (new RegExp(`^${escaped}$`, 'i').test(normalized)) {
        return true;
      }
    }
  }

  // Safely allow AI Studio Cloud Run preview origins (ais-dev-* / ais-pre-*)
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

/**
 * Minimal, zero-dependency SMTP client over SSL/TLS (port 465) or STARTTLS (port 587)
 * designed for Gmail SMTP (`smtp.gmail.com`) in Supabase Deno Edge Runtime.
 * Never logs or returns `params.pass`.
 */
async function sendMailViaSmtp(params: {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName: string;
  to: string;
  subject: string;
  html: string;
  text: string;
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
    const boundary = `snaporder_${crypto.randomUUID().replace(/-/g, '')}`;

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
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      ``,
      `--${boundary}`,
      `Content-Type: text/plain; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64(base64EncodeUtf8(params.text)),
      ``,
      `--${boundary}`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64(base64EncodeUtf8(params.html)),
      ``,
      `--${boundary}--`,
      `.`,
    ].join('\r\n');

    step = 'DATA write';
    await withTimeout(conn.write(encoder.encode(`${messageBody}\r\n`)), 20000, 'DATA write');
    await expectCode(['250'], 'message delivery');
    try {
      await sendLine('QUIT');
    } catch {
      // ignore QUIT errors after 250 OK
    }
    return { sent: true, error: null };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err || 'SMTP delivery failed.');
    // Ensure password is never echoed if an unexpected error includes it
    const safeMsg = params.pass ? rawMsg.split(params.pass).join('[REDACTED]') : rawMsg;
    console.error('[SMTP_ERROR]', {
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

function buildBrandedWelcomeEmail(params: {
  siteUrl: string;
  shopName: string;
  slug: string;
  categoryLabel: string;
  registeredAddress: string;
  mobileNumber: string;
  ownerName: string;
  ownerEmail: string;
  tempPassword?: string;
}): { subject: string; html: string; text: string } {
  const storeUrl = `${params.siteUrl}/${params.slug}`;
  const loginUrl = `${params.siteUrl}/${params.slug}/login`;
  const subject = `Welcome to SnapOrder — ${params.shopName} is live!`;

  const passwordRow = params.tempPassword
    ? `<tr>
        <td style="padding:8px 0;color:#6B7280;font-size:13px;">Temporary Password</td>
        <td style="padding:8px 0;font-family:monospace;font-weight:700;color:#111827;font-size:14px;">${esc(params.tempPassword)}</td>
      </tr>`
    : '';

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FFF5EB;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #FED7AA;">
            <tr>
              <td style="background:#FF6B00;padding:24px 28px;color:#FFFFFF;">
                <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;">SnapOrder</div>
                <div style="font-size:13px;opacity:0.95;margin-top:4px;">Your store is officially live &amp; ready for QR orders</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 8px;font-size:20px;color:#111827;">Welcome aboard, ${esc(params.ownerName || params.shopName)}!</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#4B5563;">
                  <strong>${esc(params.shopName)}</strong> (${esc(params.categoryLabel)}) has been activated on SnapOrder. Here are your live store links and owner login details.
                </p>

                <table width="100%" cellpadding="0" cellspacing="0" style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:14px 18px;margin-bottom:20px;">
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;font-size:13px;width:42%;">Store Slug</td>
                    <td style="padding:6px 0;font-family:monospace;font-weight:700;font-size:13px;">/${esc(params.slug)}</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;font-size:13px;">Registered Address</td>
                    <td style="padding:6px 0;font-size:13px;color:#111827;">${esc(params.registeredAddress)}</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;font-size:13px;">Mobile / WhatsApp</td>
                    <td style="padding:6px 0;font-size:13px;color:#111827;">${esc(params.mobileNumber)}</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;font-size:13px;">Owner Login Email</td>
                    <td style="padding:6px 0;font-family:monospace;font-weight:700;font-size:13px;">${esc(params.ownerEmail)}</td>
                  </tr>
                  ${passwordRow}
                </table>

                ${
                  params.tempPassword
                    ? `<div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:12px 14px;margin-bottom:20px;font-size:12px;color:#065F46;">
                        <strong>Security Note:</strong> You will be prompted to set a new private password on your first login.
                      </div>`
                    : ''
                }

                <table cellpadding="0" cellspacing="0" style="margin-bottom:22px;">
                  <tr>
                    <td style="padding-right:10px;">
                      <a href="${esc(loginUrl)}" style="display:inline-block;background:#0C831F;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 18px;border-radius:10px;">Open Owner Dashboard</a>
                    </td>
                    <td>
                      <a href="${esc(storeUrl)}" style="display:inline-block;background:#FF6B00;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 18px;border-radius:10px;">View Live Storefront</a>
                    </td>
                  </tr>
                </table>

                <h2 style="margin:0 0 8px;font-size:14px;color:#111827;">3-Step Quick Start Guide</h2>
                <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;color:#4B5563;">
                  <li>Sign in at <a href="${esc(loginUrl)}" style="color:#FF6B00;">${esc(loginUrl)}</a> and set your new password.</li>
                  <li>Add your menu/catalog items, verify your UPI ID, and set opening hours.</li>
                  <li>Download your printable QR code from <strong>QR Codes</strong> and start taking orders!</li>
                </ol>
              </td>
            </tr>
            <tr>
              <td style="background:#F9FAFB;padding:14px 28px;border-top:1px solid #E5E7EB;font-size:11px;color:#6B7280;">
                Need help? Reply to this email or contact SnapOrder Support.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `Welcome to SnapOrder — ${params.shopName} is live!`,
    ``,
    `Category: ${params.categoryLabel}`,
    `Registered Address: ${params.registeredAddress}`,
    `Mobile / WhatsApp: ${params.mobileNumber}`,
    `Live Store URL: ${storeUrl}`,
    `Owner Login URL: ${loginUrl}`,
    `Email: ${params.ownerEmail}`,
    ...(params.tempPassword
      ? [
          `Temporary Password: ${params.tempPassword}`,
          `Security Note: You will be prompted to set a new password on first login.`,
        ]
      : []),
    ``,
    `3-Step Quick Start:`,
    `1. Sign in at ${loginUrl} and set your new password.`,
    `2. Add your catalog/menu items, verify UPI ID, and set store hours.`,
    `3. Print your QR code from QR Codes and start receiving orders!`,
  ].join('\n');

  return { subject, html, text };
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

Deno.serve(async (req: Request) => {
  const siteUrl = safeUrl((Deno.env.get('SITE_URL') || '').trim(), 'https://snaporder.ai.studio');
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set([siteUrl, 'https://snaporder.ai.studio', ...extraOrigins].filter(Boolean))
  );
  const allowOriginHeader = isOriginAllowed(reqOrigin, allowedOrigins) ? reqOrigin : siteUrl;

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOriginHeader,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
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
          error: 'Server environment is missing SUPABASE_SERVICE_ROLE_KEY.',
        },
        500,
        corsHeaders
      );
    }

    // 1. Verify caller is an authenticated Super Admin
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse({ success: false, error: 'Authentication required.' }, 401, corsHeaders);
    }

    const callerClient = createClient(supabaseUrl, anonKey || serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !callerData?.user) {
      return jsonResponse(
        { success: false, error: 'Invalid or expired admin session.' },
        401,
        corsHeaders
      );
    }
    const callerRole = String(callerData.user.app_metadata?.role || '').toLowerCase();
    if (callerRole !== 'admin') {
      return jsonResponse(
        { success: false, error: 'Forbidden: Super Admin access required.' },
        403,
        corsHeaders
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = (await req.json()) as {
      mode?: 'create' | 'approve' | 'resend_welcome';
      existingStoreId?: string;
      linkExistingAuthUser?: boolean;
      ownerName?: string;
      ownerEmail?: string;
      tempPassword?: string;
      categoryLabel?: string;
      registeredAddress?: string;
      mobileNumber?: string;
      store?: Record<string, unknown>;
      deliverySettings?: Record<string, unknown>;
      loyaltySettings?: Record<string, unknown>;
    };

    const mode = body.mode || 'create';
    const ownerEmail = String(body.ownerEmail || body.store?.owner_email || '').trim().toLowerCase();
    const ownerName = String(body.ownerName || body.store?.name || 'Store Owner').trim();
    const tempPassword = String(body.tempPassword || '').trim();
    const categoryLabel = String(
      body.categoryLabel ||
        (body.store?.business_type === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop')
    ).trim();
    const registeredAddress = String(body.registeredAddress || body.store?.address || '').trim();
    const mobileNumber = String(body.mobileNumber || body.store?.phone_whatsapp || '').trim();
    const storeSlug = String(body.store?.slug || '').trim().toLowerCase();
    const storeName = String(body.store?.name || ownerName).trim();

    if (!isValidEmail(ownerEmail)) {
      return jsonResponse(
        { success: false, error: 'A valid owner email address is required.' },
        400,
        corsHeaders
      );
    }

    // Clean SMTP config parsing (strip ALL whitespace from Gmail App Password)
    const smtpHost = (Deno.env.get('SMTP_HOST') || '').trim() || 'smtp.gmail.com';
    const parsedPort = Number((Deno.env.get('SMTP_PORT') || '').trim() || '465');
    const smtpPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
    const smtpUser = (Deno.env.get('SMTP_USER') || '').trim();
    const smtpPass = (Deno.env.get('SMTP_PASS') || '').replace(/\s+/g, '');
    const smtpUserConfigured = smtpUser.length > 0;
    const smtpPassConfigured = smtpPass.length > 0;

    const trySendWelcome = async (
      slugForEmail: string,
      nameForEmail: string,
      pwd?: string
    ): Promise<{ emailSent: boolean; emailError: string | null }> => {
      const rendered = buildBrandedWelcomeEmail({
        siteUrl,
        shopName: nameForEmail,
        slug: slugForEmail,
        categoryLabel,
        registeredAddress,
        mobileNumber,
        ownerName,
        ownerEmail,
        tempPassword: pwd,
      });

      if (!smtpUserConfigured || !smtpPassConfigured) {
        const missing: string[] = [];
        if (!smtpUserConfigured) missing.push('SMTP_USER');
        if (!smtpPassConfigured) missing.push('SMTP_PASS');
        const msg = `Missing Supabase Edge Function secret(s): ${missing.join(', ')}. Configure Gmail SMTP secrets and redeploy.`;
        console.error('[SMTP_ERROR]', { step: 'config', error: msg });
        return { emailSent: false, emailError: msg };
      }

      try {
        const smtpRes = await sendMailViaSmtp({
          host: smtpHost,
          port: smtpPort,
          user: smtpUser,
          pass: smtpPass,
          fromName: 'SnapOrder',
          to: ownerEmail,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
        return { emailSent: smtpRes.sent, emailError: smtpRes.error };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err || 'SMTP send failed.');
        const safeMsg = smtpPass ? rawMsg.split(smtpPass).join('[REDACTED]') : rawMsg;
        console.error('[SMTP_ERROR]', { step: 'unexpected', error: safeMsg });
        return { emailSent: false, emailError: safeMsg };
      }
    };

    // Mode: Resend / Retry welcome email for an existing store
    if (mode === 'resend_welcome') {
      const mailRes = await trySendWelcome(storeSlug, storeName, tempPassword || undefined);
      return jsonResponse(
        {
          success: true,
          mode,
          emailSent: mailRes.emailSent,
          emailError: mailRes.emailError,
          smtpUserConfigured,
          smtpPassConfigured,
        },
        200,
        corsHeaders
      );
    }

    if (!tempPassword || tempPassword.length < 8) {
      return jsonResponse(
        {
          success: false,
          error: 'Temporary password must be at least 8 characters long.',
        },
        400,
        corsHeaders
      );
    }

    // 2. Create Auth user via Service Role
    let authUserId: string | null = null;
    let authCreated = false;
    let authAlreadyExists = false;

    const { data: createdUserRes, error: createUserErr } = await admin.auth.admin.createUser({
      email: ownerEmail,
      password: tempPassword,
      email_confirm: true,
      user_metadata: {
        full_name: ownerName,
        store_slug: storeSlug,
        role: 'store_owner',
        must_change_password: true,
      },
      app_metadata: {
        role: 'owner',
      },
    });

    if (createUserErr) {
      const msgLower = createUserErr.message.toLowerCase();
      const existsErr =
        msgLower.includes('already') || msgLower.includes('exists') || msgLower.includes('registered');
      if (existsErr) {
        if (body.linkExistingAuthUser) {
          const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
          const existing = listData?.users?.find(
            (u) => String(u.email || '').toLowerCase() === ownerEmail
          );
          if (!existing) {
            return jsonResponse(
              { success: false, error: 'User with this email already exists in Auth' },
              409,
              corsHeaders
            );
          }
          authUserId = existing.id;
          authAlreadyExists = true;
          await admin.auth.admin.updateUserById(existing.id, {
            password: tempPassword,
            email_confirm: true,
            user_metadata: {
              ...(existing.user_metadata || {}),
              full_name: ownerName,
              store_slug: storeSlug,
              role: 'store_owner',
              must_change_password: true,
            },
          });
        } else {
          return jsonResponse(
            { success: false, error: 'User with this email already exists in Auth' },
            409,
            corsHeaders
          );
        }
      } else {
        return jsonResponse(
          { success: false, error: `Auth creation failed: ${createUserErr.message}` },
          400,
          corsHeaders
        );
      }
    } else if (createdUserRes?.user) {
      authUserId = createdUserRes.user.id;
      authCreated = true;
    }

    // 3. Insert or Approve store record in public.shops (with rollback if DB fails)
    let savedStore: Record<string, unknown> | null = null;

    if (mode === 'approve' && body.existingStoreId) {
      const { data: updated, error: updateErr } = await admin
        .from('shops')
        .update({
          owner_id: authUserId,
          owner_email: ownerEmail,
          approval_status: 'approved',
          rejection_reason: '',
          approved_at: new Date().toISOString(),
          must_change_password: true,
          status: 'active',
          updated_at: new Date().toISOString(),
        })
        .eq('id', body.existingStoreId)
        .select('*, delivery_settings(*), loyalty_settings(*)')
        .single();

      if (updateErr || !updated) {
        if (authCreated && authUserId) {
          await admin.auth.admin.deleteUser(authUserId);
        }
        return jsonResponse(
          {
            success: false,
            error: `Store approval DB update failed: ${updateErr?.message || 'Unknown error'}`,
          },
          500,
          corsHeaders
        );
      }
      savedStore = updated as Record<string, unknown>;
    } else {
      const storePayload = {
        ...(body.store || {}),
        owner_id: authUserId,
        owner_email: ownerEmail,
        owner_phone: mobileNumber,
        must_change_password: true,
        approval_status: 'approved',
        approved_at: new Date().toISOString(),
      };

      const { data: inserted, error: insertErr } = await admin
        .from('shops')
        .insert(storePayload)
        .select('*')
        .single();

      if (insertErr || !inserted) {
        if (authCreated && authUserId) {
          await admin.auth.admin.deleteUser(authUserId);
        }
        return jsonResponse(
          {
            success: false,
            error: `Store DB insert failed (Auth account rolled back): ${insertErr?.message || 'Unknown error'}`,
          },
          500,
          corsHeaders
        );
      }
      savedStore = inserted as Record<string, unknown>;

      const createdShopId = String(savedStore.id || '');
      if (createdShopId && body.deliverySettings) {
        await admin.from('delivery_settings').upsert({
          shop_id: createdShopId,
          ...body.deliverySettings,
        });
      }
      if (createdShopId && body.loyaltySettings) {
        await admin.from('loyalty_settings').upsert({
          shop_id: createdShopId,
          ...body.loyaltySettings,
        });
      }
    }

    // 4. Send Branded Welcome Email via Gmail SMTP (explicitly log & return errors)
    const mailRes = await trySendWelcome(
      String(savedStore.slug || storeSlug),
      String(savedStore.name || storeName),
      tempPassword
    );

    return jsonResponse(
      {
        success: true,
        mode,
        store: savedStore,
        authUserId,
        authCreated,
        authAlreadyExists,
        emailSent: mailRes.emailSent,
        emailError: mailRes.emailError,
        smtpUserConfigured,
        smtpPassConfigured,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('[ADMIN_CREATE_STORE_ERROR]', msg);
    return jsonResponse({ success: false, error: msg }, 500, corsHeaders);
  }
});
