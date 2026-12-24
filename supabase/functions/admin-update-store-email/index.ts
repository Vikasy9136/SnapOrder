// Supabase Edge Function: admin-update-store-email (deployed as `hyper-handler`)
// Securely overrides a single store owner's login email in BOTH Supabase Auth (strictly by UUID)
// and public.shops (strictly by store id), with rollback protection, audit logging, and
// branded responsive Gmail SMTP confirmation + security notice emails.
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

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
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

function generateCryptoTempPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `Snap@${suffix}`;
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
    const body = [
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
    await withTimeout(conn.write(encoder.encode(`${body}\r\n`)), 20000, 'DATA write');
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

function buildNewEmailConfirmation(params: {
  siteUrl: string;
  shopName: string;
  slug: string;
  newEmail: string;
  oldEmail: string;
  reason: string;
  supportEmail: string;
  tempPassword?: string;
}): { subject: string; html: string; text: string } {
  const loginUrl = `${params.siteUrl}/${params.slug}/login`;
  const subject = `SnapOrder Login Email Updated — ${params.shopName}`;
  const passwordRow = params.tempPassword
    ? `<tr>
        <td style="padding:9px 0;color:#6B7280;font-size:13px;border-top:1px solid #F3F4F6;">Temporary Password</td>
        <td style="padding:9px 0;font-family:'Courier New',monospace;font-weight:700;color:#111827;font-size:14px;border-top:1px solid #F3F4F6;word-break:break-all;">${esc(params.tempPassword)}</td>
      </tr>`
    : '';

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
              <td style="background:#FF6B00;padding:26px 28px;color:#FFFFFF;" class="so-card-pad">
                <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;line-height:1.1;">SnapOrder</div>
                <div style="font-size:13px;opacity:0.95;margin-top:6px;">Your store owner login email has been updated</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;" class="so-card-pad">
                <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;color:#111827;">${esc(params.shopName)}</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4B5563;">
                  SnapOrder Admin has updated the owner login email for <strong>${esc(params.shopName)}</strong> (<code style="font-family:'Courier New',monospace;">/${esc(params.slug)}</code>) to this email address. Your previous login email is no longer linked to this store.
                </p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:6px 16px;margin-bottom:16px;">
                  <tr>
                    <td style="padding:9px 0;color:#6B7280;font-size:13px;width:40%;">New Login Email</td>
                    <td style="padding:9px 0;font-family:'Courier New',monospace;font-weight:700;font-size:13px;color:#0C831F;word-break:break-all;">${esc(params.newEmail)}</td>
                  </tr>
                  ${passwordRow}
                  <tr>
                    <td style="padding:9px 0;color:#6B7280;font-size:13px;border-top:1px solid #F3F4F6;">Admin Note</td>
                    <td style="padding:9px 0;font-size:13px;color:#111827;border-top:1px solid #F3F4F6;">${esc(params.reason)}</td>
                  </tr>
                </table>

                <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:12px 14px;margin-bottom:20px;font-size:12px;line-height:1.5;color:#065F46;">
                  <strong>Security Note:</strong> ${
                    params.tempPassword
                      ? 'You will be prompted to set a new private password immediately on your next login.'
                      : 'Keep your login credentials confidential. If you did not request this update, contact SnapOrder Support immediately.'
                  }
                </div>

                <a href="${esc(loginUrl)}" class="so-btn" style="display:inline-block;background:#0C831F;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:13px 24px;border-radius:10px;">Open Owner Login</a>
              </td>
            </tr>
            <tr>
              <td style="background:#F9FAFB;padding:16px 28px;border-top:1px solid #E5E7EB;font-size:12px;line-height:1.5;color:#6B7280;" class="so-card-pad">
                Questions or didn't request this change? Contact SnapOrder Support at
                <a href="mailto:${esc(params.supportEmail)}" style="color:#FF6B00;font-weight:600;text-decoration:none;">${esc(params.supportEmail)}</a>.
              </td>
            </tr>
          </table>
          <div style="max-width:600px;margin:12px auto 0;font-size:11px;color:#9CA3AF;text-align:center;">
            Zero-commission QR ordering · SnapOrder
          </div>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `SnapOrder Login Email Updated — ${params.shopName} (/${params.slug})`,
    ``,
    `Your store owner login email has been updated by SnapOrder Admin.`,
    `New Login Email: ${params.newEmail}`,
    ...(params.tempPassword
      ? [
          `Temporary Password: ${params.tempPassword}`,
          `Security Note: You will be prompted to set a new private password immediately on your next login.`,
        ]
      : []),
    `Login URL: ${loginUrl}`,
    `Admin Note: ${params.reason}`,
    ``,
    `If you did not request this update, contact SnapOrder Support immediately at ${params.supportEmail}.`,
  ].join('\n');

  return { subject, html, text };
}

function buildOldEmailSecurityNotice(params: {
  siteUrl: string;
  shopName: string;
  slug: string;
  oldEmail: string;
  newEmail: string;
  reason: string;
  supportEmail: string;
}): { subject: string; html: string; text: string } {
  const subject = `Security Alert: Login email changed for ${params.shopName}`;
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
              <td style="background:#FF6B00;padding:26px 28px;color:#FFFFFF;" class="so-card-pad">
                <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;line-height:1.1;">SnapOrder</div>
                <div style="font-size:13px;opacity:0.95;margin-top:6px;">Security Alert — Store Owner Email Changed</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;" class="so-card-pad">
                <h1 style="margin:0 0 10px;font-size:19px;line-height:1.3;color:#111827;">Login email updated for ${esc(params.shopName)}</h1>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
                  The owner login email for <strong>${esc(params.shopName)}</strong> (<code style="font-family:'Courier New',monospace;">/${esc(params.slug)}</code>) was changed by SnapOrder Admin.
                </p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:6px 16px;margin-bottom:16px;">
                  <tr>
                    <td style="padding:9px 0;color:#6B7280;font-size:13px;width:40%;">Previous Email</td>
                    <td style="padding:9px 0;font-family:'Courier New',monospace;font-size:13px;color:#111827;word-break:break-all;">${esc(params.oldEmail)}</td>
                  </tr>
                  <tr>
                    <td style="padding:9px 0;color:#6B7280;font-size:13px;border-top:1px solid #F3F4F6;">New Email</td>
                    <td style="padding:9px 0;font-family:'Courier New',monospace;font-weight:700;font-size:13px;color:#0C831F;border-top:1px solid #F3F4F6;word-break:break-all;">${esc(params.newEmail)}</td>
                  </tr>
                  <tr>
                    <td style="padding:9px 0;color:#6B7280;font-size:13px;border-top:1px solid #F3F4F6;">Admin Reason / Note</td>
                    <td style="padding:9px 0;font-size:13px;color:#111827;border-top:1px solid #F3F4F6;">${esc(params.reason)}</td>
                  </tr>
                </table>

                <div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;padding:12px 14px;margin-bottom:20px;font-size:12px;line-height:1.5;color:#991B1B;">
                  <strong>Unauthorized change?</strong> Your previous email (<strong>${esc(params.oldEmail)}</strong>) can no longer sign in to <strong>${esc(params.shopName)}</strong>. If you did not authorize this change, contact SnapOrder Support immediately at <a href="mailto:${esc(params.supportEmail)}" style="color:#991B1B;font-weight:700;">${esc(params.supportEmail)}</a>.
                </div>

                <a href="mailto:${esc(params.supportEmail)}?subject=${encodeURIComponent(`Unauthorized email change: ${params.shopName}`)}" class="so-btn" style="display:inline-block;background:#0C831F;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:13px 22px;border-radius:10px;">Contact SnapOrder Support</a>
              </td>
            </tr>
            <tr>
              <td style="background:#F9FAFB;padding:16px 28px;border-top:1px solid #E5E7EB;font-size:12px;line-height:1.5;color:#6B7280;" class="so-card-pad">
                SnapOrder Security Team ·
                <a href="mailto:${esc(params.supportEmail)}" style="color:#FF6B00;font-weight:600;text-decoration:none;">${esc(params.supportEmail)}</a>
                · <a href="${esc(params.siteUrl)}" style="color:#6B7280;text-decoration:none;">${esc(params.siteUrl)}</a>
              </td>
            </tr>
          </table>
          <div style="max-width:600px;margin:12px auto 0;font-size:11px;color:#9CA3AF;text-align:center;">
            Zero-commission QR ordering · SnapOrder
          </div>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `SnapOrder Security Alert — ${params.shopName} (/${params.slug})`,
    ``,
    `The owner login email for ${params.shopName} was changed by SnapOrder Admin.`,
    `Previous Email: ${params.oldEmail}`,
    `New Email: ${params.newEmail}`,
    `Admin Reason / Note: ${params.reason}`,
    ``,
    `This email address can no longer sign in to ${params.shopName}.`,
    `If you did not authorize this change, contact SnapOrder Support immediately at ${params.supportEmail}.`,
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
        { success: false, error: 'Server environment is missing SUPABASE_SERVICE_ROLE_KEY.' },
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

    // 2. Validate inputs strictly
    const body = (await req.json()) as {
      storeId?: string;
      ownerUserId?: string;
      owner_user_id?: string;
      newEmail?: string;
      reason?: string;
      resetTempPassword?: boolean;
      resetPassword?: boolean;
      tempPassword?: string;
    };

    const storeId = String(body.storeId || '').trim();
    const expectedOwnerUserId = String(body.ownerUserId || body.owner_user_id || '').trim();
    const newEmail = String(body.newEmail || '').trim().toLowerCase();
    const reason = String(body.reason || '').trim().slice(0, 500) || 'Updated by Super Admin';
    const resetTempPassword = Boolean(body.resetTempPassword ?? body.resetPassword);
    const providedTempPassword = String(body.tempPassword || '').trim();

    if (!isUuid(storeId)) {
      return jsonResponse(
        { success: false, error: 'Valid storeId UUID is required.' },
        400,
        corsHeaders
      );
    }
    if (expectedOwnerUserId && !isUuid(expectedOwnerUserId)) {
      return jsonResponse(
        { success: false, error: 'Invalid ownerUserId format.' },
        400,
        corsHeaders
      );
    }
    if (!isValidEmail(newEmail)) {
      return jsonResponse(
        { success: false, error: 'Enter a valid new owner email address.' },
        400,
        corsHeaders
      );
    }
    if (resetTempPassword && providedTempPassword && providedTempPassword.length < 8) {
      return jsonResponse(
        { success: false, error: 'Temporary password must be at least 8 characters long.' },
        400,
        corsHeaders
      );
    }

    let generatedServerTempPassword = false;
    let finalTempPassword: string | undefined;
    if (resetTempPassword) {
      if (providedTempPassword) {
        finalTempPassword = providedTempPassword;
      } else {
        finalTempPassword = generateCryptoTempPassword();
        generatedServerTempPassword = true;
      }
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 3. Strict Single-Store Lookup (WHERE id = storeId)
    const { data: shopRow, error: shopErr } = await admin
      .from('shops')
      .select('id, name, slug, owner_id, owner_email')
      .eq('id', storeId)
      .single();

    if (shopErr || !shopRow) {
      return jsonResponse({ success: false, error: 'Store not found.' }, 404, corsHeaders);
    }

    const targetUserId = shopRow.owner_id ? String(shopRow.owner_id).trim() : '';
    if (!targetUserId || !isUuid(targetUserId)) {
      return jsonResponse(
        {
          success: false,
          error:
            'This store is missing a linked Supabase Auth user ID (legacy store). Link an Auth owner account before overriding its email. No changes were made.',
        },
        422,
        corsHeaders
      );
    }

    if (expectedOwnerUserId && expectedOwnerUserId !== targetUserId) {
      return jsonResponse(
        {
          success: false,
          error:
            'Store owner link mismatch detected. Refresh the admin directory and try again. No changes were made.',
        },
        409,
        corsHeaders
      );
    }

    if (targetUserId === callerData.user.id) {
      return jsonResponse(
        {
          success: false,
          error: 'Cannot override your own Super Admin Auth account through store email override.',
        },
        403,
        corsHeaders
      );
    }

    const { data: dupShop } = await admin
      .from('shops')
      .select('id, name, slug')
      .neq('id', storeId)
      .ilike('owner_email', newEmail)
      .maybeSingle();

    if (dupShop) {
      return jsonResponse(
        { success: false, error: 'This email is already registered to another store.' },
        409,
        corsHeaders
      );
    }

    const { data: authUserRes, error: authLookupErr } =
      await admin.auth.admin.getUserById(targetUserId);

    if (authLookupErr || !authUserRes?.user) {
      return jsonResponse(
        {
          success: false,
          error: 'Linked Supabase Auth user was not found for this store. No changes were made.',
        },
        404,
        corsHeaders
      );
    }

    const targetRole = String(authUserRes.user.app_metadata?.role || '').toLowerCase();
    if (targetRole === 'admin') {
      return jsonResponse(
        {
          success: false,
          error: 'Cannot override a Super Admin Auth account through store email override.',
        },
        403,
        corsHeaders
      );
    }

    const previousAuthEmail = String(authUserRes.user.email || '').trim().toLowerCase();
    const resolvedOldEmail = String(shopRow.owner_email || previousAuthEmail || '')
      .trim()
      .toLowerCase();
    const existingUserMeta = (authUserRes.user.user_metadata || {}) as Record<string, unknown>;

    if (resolvedOldEmail === newEmail && previousAuthEmail === newEmail) {
      return jsonResponse(
        {
          success: false,
          error: 'New email must be different from the current owner email.',
        },
        400,
        corsHeaders
      );
    }

    // 4. Scoped Supabase Auth Override (STRICTLY targetUserId UUID)
    const authUpdatePayload: {
      email: string;
      email_confirm: boolean;
      password?: string;
      user_metadata?: Record<string, unknown>;
    } = {
      email: newEmail,
      email_confirm: true,
    };
    if (resetTempPassword && finalTempPassword) {
      authUpdatePayload.password = finalTempPassword;
      authUpdatePayload.user_metadata = {
        ...existingUserMeta,
        must_change_password: true,
      };
    }

    const { error: authUpdateErr } = await admin.auth.admin.updateUserById(
      targetUserId,
      authUpdatePayload
    );
    if (authUpdateErr) {
      const msgLower = authUpdateErr.message.toLowerCase();
      const isConflict =
        msgLower.includes('already') ||
        msgLower.includes('exists') ||
        msgLower.includes('registered') ||
        msgLower.includes('duplicate');
      return jsonResponse(
        {
          success: false,
          error: isConflict
            ? 'This email is already registered to another Auth account.'
            : `Supabase Auth override failed: ${authUpdateErr.message}`,
        },
        isConflict ? 409 : 400,
        corsHeaders
      );
    }

    // 5. Scoped Database Override (STRICTLY WHERE id = storeId, with Auth rollback on error)
    const updatedAt = new Date().toISOString();
    const shopPatch: Record<string, unknown> = {
      owner_email: newEmail,
      updated_at: updatedAt,
    };
    if (resetTempPassword) {
      shopPatch.must_change_password = true;
    }

    const { error: shopUpdateErr } = await admin
      .from('shops')
      .update(shopPatch)
      .eq('id', storeId);

    if (shopUpdateErr) {
      if (previousAuthEmail && isValidEmail(previousAuthEmail)) {
        await admin.auth.admin.updateUserById(targetUserId, {
          email: previousAuthEmail,
          email_confirm: true,
          user_metadata: existingUserMeta,
        });
      }
      return jsonResponse(
        {
          success: false,
          error: `Store DB update failed (Auth email rolled back): ${shopUpdateErr.message}`,
        },
        500,
        corsHeaders
      );
    }

    // 6. Audit Log Entry
    const updatedBy = String(callerData.user.email || callerData.user.id);
    const { data: auditRow, error: auditErr } = await admin
      .from('store_email_audit_logs')
      .insert({
        store_id: storeId,
        old_email: resolvedOldEmail || 'unassigned',
        new_email: newEmail,
        reason,
        updated_by: updatedBy,
        updated_at: updatedAt,
      })
      .select('*')
      .single();

    // 7. Confirmation Email (newEmail) + Security Alert (oldEmail) via Gmail SMTP secrets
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
    const smtpUserConfigured = smtpUser.length > 0;
    const smtpPassConfigured = smtpPass.length > 0;

    const shopName = String(shopRow.name || 'Your Store');
    const shopSlug = String(shopRow.slug || '');

    let emailSent = false;
    let oldEmailSent = false;
    const emailErrors: string[] = [];

    if (!smtpUserConfigured || !smtpPassConfigured) {
      const missing: string[] = [];
      if (!smtpUserConfigured) missing.push('SMTP_USER');
      if (!smtpPassConfigured) missing.push('SMTP_PASS');
      const msg = `Missing Supabase Edge Function secret(s): ${missing.join(', ')}.`;
      console.error('[SMTP_ERROR]', { step: 'config', error: msg });
      emailErrors.push(msg);
    } else {
      const newRendered = buildNewEmailConfirmation({
        siteUrl,
        shopName,
        slug: shopSlug,
        newEmail,
        oldEmail: resolvedOldEmail,
        reason,
        supportEmail,
        tempPassword: resetTempPassword ? finalTempPassword : undefined,
      });
      const newMailRes = await sendMailViaSmtp({
        host: smtpHost,
        port: smtpPort,
        user: smtpUser,
        pass: smtpPass,
        fromName: 'SnapOrder',
        to: newEmail,
        subject: newRendered.subject,
        html: newRendered.html,
        text: newRendered.text,
      });
      emailSent = newMailRes.sent;
      if (!newMailRes.sent && newMailRes.error) {
        emailErrors.push(`New email: ${newMailRes.error}`);
      }

      if (resolvedOldEmail && isValidEmail(resolvedOldEmail) && resolvedOldEmail !== newEmail) {
        const oldRendered = buildOldEmailSecurityNotice({
          siteUrl,
          shopName,
          slug: shopSlug,
          oldEmail: resolvedOldEmail,
          newEmail,
          reason,
          supportEmail,
        });
        const oldMailRes = await sendMailViaSmtp({
          host: smtpHost,
          port: smtpPort,
          user: smtpUser,
          pass: smtpPass,
          fromName: 'SnapOrder Security',
          to: resolvedOldEmail,
          subject: oldRendered.subject,
          html: oldRendered.html,
          text: oldRendered.text,
        });
        oldEmailSent = oldMailRes.sent;
        if (!oldMailRes.sent && oldMailRes.error) {
          emailErrors.push(`Security alert: ${oldMailRes.error}`);
        }
      }
    }

    return jsonResponse(
      {
        success: true,
        ok: true,
        storeId,
        ownerUserId: targetUserId,
        oldEmail: resolvedOldEmail,
        newEmail,
        authUpdated: true,
        dbUpdated: true,
        mustChangePassword: resetTempPassword,
        emailSent,
        oldEmailSent,
        emailError: emailErrors.length > 0 ? emailErrors.join(' | ') : null,
        smtpUserConfigured,
        smtpPassConfigured,
        ...(generatedServerTempPassword && finalTempPassword
          ? { tempPassword: finalTempPassword }
          : {}),
        auditLog: auditErr ? null : auditRow,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('[ADMIN_UPDATE_EMAIL_ERROR]', msg);
    return jsonResponse({ success: false, error: msg }, 500, corsHeaders);
  }
});
