// Supabase Edge Function: create-reseller
// Creates a Sales Agent / Reseller in Supabase Auth + public.sales_agents and sends
// a branded Duklo Welcome / Invite email via Gmail SMTP (zero RESEND_API_KEY needed).
// Also supports mode: 'resend_invite' to resend the welcome email with a password reset link
// or fresh temporary password.
//
// Required Supabase Edge Function Secrets (reuses the same SMTP secrets as admin-create-store):
//   - SMTP_USER                   (Gmail address, e.g. yourname@gmail.com)
//   - SMTP_PASS                   (16-character Gmail App Password)
//   - SUPABASE_SERVICE_ROLE_KEY   (Server-side only — NEVER expose to client)
// Optional Secrets:
//   - SMTP_HOST                   (Defaults to smtp.gmail.com)
//   - SMTP_PORT                   (Defaults to 465; supports 587 STARTTLS)
//   - SUPPORT_EMAIL               (Defaults to SMTP_USER)
//   - SITE_URL                    (Public app origin, e.g. https://duklo.in)
//   - ALLOWED_ORIGINS             (Comma-separated extra CORS origins)
//   - RESEND_API_KEY              (Optional fallback only if SMTP_USER/SMTP_PASS are unset)
//   - RESEND_FROM_EMAIL           (Optional verified sender for Resend fallback)
//
// SECURITY:
//   - Caller MUST present a valid authenticated Super Admin JWT (app_metadata.role === 'admin').
//   - Never logs or returns SMTP_PASS or SUPABASE_SERVICE_ROLE_KEY.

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

function safeLogoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // ignore invalid URL
  }
  return null;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isOriginAllowed(origin: string, allowedList: string[]): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedList.includes(normalized)) return true;

  for (const pattern of allowedList) {
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
      if (new RegExp(`^${escaped}$`, 'i').test(normalized)) return true;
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

function buildResellerWelcomeEmail(params: {
  brandName: string;
  logoUrl: string | null;
  primaryColor: string;
  supportEmail: string;
  resellerName: string;
  email: string;
  loginUrl: string;
  referralCode: string;
  tempPassword?: string;
  resetLink?: string;
}): { subject: string; html: string; text: string } {
  const subject = `Welcome to ${params.brandName} — Your Reseller Portal Login`;
  const fallbackSite = (() => {
    try {
      return new URL(params.loginUrl).origin;
    } catch {
      return 'https://duklo.in';
    }
  })();
  const resolvedHeaderLogo = params.logoUrl || `${fallbackSite}/brand/logo-full.png`;
  const logoHtml = `<img src="${esc(resolvedHeaderLogo)}" alt="${esc(params.brandName)}" height="52" style="display:block;height:52px;width:auto;max-width:220px;object-fit:contain;border:0;outline:none;" />`;

  const credentialBlock = params.tempPassword
    ? `<div style="margin:0 0 18px;background:#FFF5EB;border:2px dashed ${esc(params.primaryColor)};border-radius:14px;padding:16px;text-align:center;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#9A3412;margin-bottom:6px;">
          Temporary Password
        </div>
        <div style="display:inline-block;background:#FFFFFF;border:1px solid #FED7AA;border-radius:10px;padding:10px 18px;font-family:'Courier New',Courier,monospace;font-size:19px;font-weight:800;letter-spacing:0.06em;color:#111827;word-break:break-all;">
          ${esc(params.tempPassword)}
        </div>
        <div style="font-size:11px;color:#9A3412;margin-top:8px;">
          Please change your password immediately after your first login.
        </div>
      </div>`
    : params.resetLink
      ? `<div style="margin:0 0 18px;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:14px;padding:16px;text-align:center;">
          <div style="font-size:12px;font-weight:700;color:#065F46;margin-bottom:10px;">
            Set your reseller portal password using the secure link below:
          </div>
          <a href="${esc(params.resetLink)}" style="display:inline-block;background:#0C831F;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:11px 22px;border-radius:10px;">
            Set Password &amp; Activate
          </a>
        </div>`
      : '';

  const primaryActionUrl = params.resetLink || params.loginUrl;
  const primaryActionLabel = params.resetLink ? 'Set Password & Get Started' : 'Sign In to Portal';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f3f4f6;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#374151;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f4f6;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="padding:16px 28px;background-color:#ffffff;border-bottom:3px solid ${esc(params.primaryColor)};">
                ${logoHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:28px 28px 24px;">
                <h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;font-weight:700;color:#111827;">Welcome to ${esc(params.brandName)}</h1>
                <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">Hello ${esc(params.resellerName)},</p>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#374151;">
                  Your <strong style="color:#111827;">${esc(params.brandName)}</strong> Sales Partner account is ready. Use the details below to sign in, manage stores, and activate QR standees.
                </p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;margin-bottom:16px;">
                  <tr>
                    <td style="padding:12px 16px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
                        <tr>
                          <td style="padding:5px 0;color:#6b7280;width:40%;">Assigned Role</td>
                          <td align="right" style="padding:5px 0;font-weight:600;color:#111827;">Sales Partner</td>
                        </tr>
                        <tr>
                          <td style="padding:5px 0;color:#6b7280;border-top:1px solid #e5e7eb;">Registered Email</td>
                          <td align="right" style="padding:5px 0;font-family:'Courier New',Courier,monospace;font-weight:600;color:#111827;border-top:1px solid #e5e7eb;word-break:break-all;">${esc(params.email)}</td>
                        </tr>
                        <tr>
                          <td style="padding:5px 0;color:#6b7280;border-top:1px solid #e5e7eb;">Portal URL</td>
                          <td align="right" style="padding:5px 0;font-size:12px;border-top:1px solid #e5e7eb;word-break:break-all;">
                            <a href="${esc(params.loginUrl)}" style="color:#c2410c;text-decoration:underline;">${esc(params.loginUrl)}</a>
                          </td>
                        </tr>
                        ${
                          params.referralCode
                            ? `<tr>
                                <td style="padding:5px 0;color:#6b7280;border-top:1px solid #e5e7eb;">Partner Code</td>
                                <td align="right" style="padding:5px 0;font-family:'Courier New',Courier,monospace;font-weight:700;color:#0c831f;border-top:1px solid #e5e7eb;">${esc(params.referralCode)}</td>
                              </tr>`
                            : ''
                        }
                      </table>
                    </td>
                  </tr>
                </table>

                ${credentialBlock}

                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;">
                  <tr>
                    <td align="center" bgcolor="${esc(params.primaryColor)}" style="border-radius:6px;">
                      <a href="${esc(primaryActionUrl)}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:6px;">
                        ${esc(primaryActionLabel)}
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:12px 0 16px;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all;">
                  If the button does not work, copy and paste this link into your browser:<br />
                  <a href="${esc(primaryActionUrl)}" style="color:#c2410c;text-decoration:underline;">${esc(primaryActionUrl)}</a>
                </p>

                <p style="margin:0;font-size:12px;line-height:1.5;color:#4b5563;">
                  Please change your password on your first sign-in and keep your credentials confidential.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background-color:#f9fafb;padding:16px 28px;border-top:1px solid #e5e7eb;font-size:12px;color:#374151;line-height:1.5;">
                Need help? Contact <a href="mailto:${esc(params.supportEmail)}" style="color:#111827;font-weight:600;text-decoration:underline;">${esc(params.supportEmail)}</a>
                <p style="margin:6px 0 0;font-size:11px;color:#6b7280;">You received this email because an administrator created a ${esc(params.brandName)} Sales Partner account for ${esc(params.email)}.</p>
                <p style="margin:8px 0 0;font-size:11px;color:#6b7280;font-weight:600;">${esc(params.brandName)} &mdash; Smart QR Ordering for Every Shop &amp; Restaurant</p>
                <p style="margin:4px 0 0;font-size:11px;color:#9ca3af;">&copy; 2026 ${esc(params.brandName)}. All rights reserved.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `Welcome to ${params.brandName}, ${params.resellerName}!`,
    ``,
    `Your Reseller Portal account is ready.`,
    `Login URL: ${params.loginUrl}`,
    `Registered Email: ${params.email}`,
    ...(params.referralCode ? [`Partner Code: ${params.referralCode}`] : []),
    ...(params.tempPassword ? [`Temporary Password: ${params.tempPassword}`] : []),
    ...(params.resetLink ? [`Set Password Link: ${params.resetLink}`] : []),
    ``,
    `Please change your password on your first login.`,
    `Support: ${params.supportEmail}`,
  ].join('\n');

  return { subject, html, text };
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

/**
 * Minimal, zero-dependency SMTP client over SSL/TLS (port 465) or STARTTLS (port 587)
 * matching admin-create-store. Never logs or returns `params.pass`.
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
}): Promise<{ sent: boolean; error?: string }> {
  if (!params.user || !params.pass) {
    const missing: string[] = [];
    if (!params.user) missing.push('SMTP_USER');
    if (!params.pass) missing.push('SMTP_PASS');
    return {
      sent: false,
      error: `Missing Supabase Edge Function secret(s): ${missing.join(', ')}. Configure Gmail SMTP secrets (no RESEND_API_KEY needed).`,
    };
  }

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
    await sendLine('EHLO duklo.local');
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
      await sendLine('EHLO duklo.local');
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
    const boundary = `duklo_${crypto.randomUUID().replace(/-/g, '')}`;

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
    return { sent: true };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err || 'SMTP delivery failed.');
    const safeMsg = params.pass ? rawMsg.split(params.pass).join('[REDACTED]') : rawMsg;
    console.error('[RESELLER_SMTP_ERROR]', {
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

async function sendMailViaResendFallback(params: {
  apiKey: string;
  fromEmail: string;
  fromName: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ sent: boolean; error?: string }> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${sanitizeHeaderValue(params.fromName)} <${sanitizeHeaderValue(params.fromEmail)}>`,
        to: [sanitizeHeaderValue(params.to)],
        subject: sanitizeHeaderValue(params.subject),
        html: params.html,
        text: params.text,
      }),
    });
    if (!res.ok) {
      const errText = (await res.text()).slice(0, 220);
      return { sent: false, error: `Resend fallback failed (${res.status}): ${errText}` };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Resend fallback delivery failed.',
    };
  }
}

async function sendResellerWelcomeMail(params: {
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  resendApiKey: string;
  resendFromEmail: string;
  fromName: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ sent: boolean; provider: 'smtp' | 'resend' | 'none'; error?: string }> {
  if (params.smtpUser && params.smtpPass) {
    const smtpRes = await sendMailViaSmtp({
      host: params.smtpHost,
      port: params.smtpPort,
      user: params.smtpUser,
      pass: params.smtpPass,
      fromName: params.fromName,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return { sent: smtpRes.sent, provider: 'smtp', error: smtpRes.error };
  }

  if (params.resendApiKey) {
    const resendRes = await sendMailViaResendFallback({
      apiKey: params.resendApiKey,
      fromEmail: params.resendFromEmail,
      fromName: params.fromName,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return { sent: resendRes.sent, provider: 'resend', error: resendRes.error };
  }

  const missing: string[] = [];
  if (!params.smtpUser) missing.push('SMTP_USER');
  if (!params.smtpPass) missing.push('SMTP_PASS');
  return {
    sent: false,
    provider: 'none',
    error: `Missing Supabase Edge Function secret(s): ${missing.join(', ')}. Configure Gmail SMTP secrets (no RESEND_API_KEY needed).`,
  };
}

Deno.serve(async (req: Request) => {
  const siteUrl = safeUrl((Deno.env.get('SITE_URL') || '').trim(), 'https://duklo-app.ai.studio');
  const reqOrigin = (req.headers.get('Origin') || '').trim();
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(
    new Set([siteUrl, 'https://duklo-app.ai.studio', 'https://duklo.in', 'https://www.duklo.in', ...extraOrigins].filter(Boolean))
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
    const smtpHost = (Deno.env.get('SMTP_HOST') || '').trim() || 'smtp.gmail.com';
    const parsedPort = Number((Deno.env.get('SMTP_PORT') || '').trim() || '465');
    const smtpPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
    const smtpUser = (Deno.env.get('SMTP_USER') || '').trim();
    const smtpPass = (Deno.env.get('SMTP_PASS') || '').replace(/\s+/g, '');
    const smtpUserConfigured = smtpUser.length > 0;
    const smtpPassConfigured = smtpPass.length > 0;
    const resendApiKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
    const resendFromEmail =
      (Deno.env.get('RESEND_FROM_EMAIL') || '').trim() || 'onboarding@resend.dev';

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { success: false, error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY.' },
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

    // Load dynamic brand settings from platform_settings
    let brandName = 'Duklo';
    let logoUrl: string | null = null;
    let primaryColor = '#0C831F';
    let supportEmail = (Deno.env.get('SUPPORT_EMAIL') || 'duklo.app+partner@gmail.com').trim();
    try {
      const { data: pRow } = await admin
        .from('platform_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (pRow) {
        const rec = pRow as Record<string, unknown>;
        const fetchedBrand = String(rec.app_name || rec.brand_name || '').trim();
        if (fetchedBrand) brandName = fetchedBrand;
        logoUrl = safeLogoUrl(rec.logo_url);
        const col = String(rec.primary_color || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(col)) primaryColor = col;
        if (typeof rec.support_email === 'string' && isValidEmail(rec.support_email)) {
          supportEmail = rec.support_email.trim();
        }
      }
    } catch {
      // fallback to Duklo defaults
    }

    if (!Deno.env.get('SUPPORT_EMAIL') && smtpUser) {
      supportEmail = smtpUser;
    }

    const body = (await req.json()) as {
      mode?: 'create' | 'resend_invite';
      reseller_id?: string;
      name?: string;
      email?: string;
      phone?: string;
      referral_code?: string;
      password?: string;
      password_hash?: string;
      origin?: string;
    };

    const mode = body.mode || 'create';
    const requestedOrigin = safeUrl(body.origin, '');
    const effectiveSiteUrl =
      requestedOrigin && isOriginAllowed(requestedOrigin, allowedOrigins)
        ? requestedOrigin
        : siteUrl;
    const loginUrl = `${effectiveSiteUrl}/sales`;

    if (mode === 'resend_invite') {
      const resellerId = String(body.reseller_id || '').trim();
      let email = String(body.email || '').trim().toLowerCase();
      let name = String(body.name || 'Partner').trim();
      let referralCode = String(body.referral_code || '').trim().toUpperCase();
      let authUserId = '';

      if (isUuid(resellerId)) {
        const { data: row } = await admin
          .from('sales_agents')
          .select('id, auth_user_id, name, email, referral_code')
          .eq('id', resellerId)
          .maybeSingle();
        if (row) {
          email = String(row.email || email).trim().toLowerCase();
          name = String(row.name || name).trim();
          referralCode = String(row.referral_code || referralCode).trim().toUpperCase();
          authUserId = row.auth_user_id ? String(row.auth_user_id) : '';
        }
      }

      if (!isValidEmail(email)) {
        return jsonResponse(
          { success: false, error: 'Valid reseller email is required.' },
          400,
          corsHeaders
        );
      }

      let resetLink: string | undefined;
      const providedPassword = String(body.password || '').trim();
      if (!providedPassword) {
        try {
          const { data: linkData } = await admin.auth.admin.generateLink({
            type: 'recovery',
            email,
            options: { redirectTo: loginUrl },
          });
          resetLink = linkData?.properties?.action_link || undefined;
        } catch {
          // still send email with login URL
        }
      } else if (authUserId && isUuid(authUserId)) {
        await admin.auth.admin.updateUserById(authUserId, {
          password: providedPassword,
          email_confirm: true,
        });
      }

      const rendered = buildResellerWelcomeEmail({
        brandName,
        logoUrl,
        primaryColor,
        supportEmail,
        resellerName: name,
        email,
        loginUrl,
        referralCode,
        tempPassword: providedPassword || undefined,
        resetLink,
      });

      const mailRes = await sendResellerWelcomeMail({
        smtpHost,
        smtpPort,
        smtpUser,
        smtpPass,
        resendApiKey,
        resendFromEmail,
        fromName: brandName,
        to: email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });

      return jsonResponse(
        {
          success: true,
          email_sent: mailRes.sent,
          email_provider: mailRes.provider,
          smtpUserConfigured,
          smtpPassConfigured,
          ...(mailRes.error ? { email_error: mailRes.error } : {}),
        },
        200,
        corsHeaders
      );
    }

    // mode === 'create'
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const referralCode = String(body.referral_code || '').trim().toUpperCase();
    const password = String(body.password || '').trim();
    const passwordHash = String(body.password_hash || '').trim();

    if (name.length < 2) {
      return jsonResponse({ success: false, error: 'Reseller name is required.' }, 400, corsHeaders);
    }
    if (!isValidEmail(email)) {
      return jsonResponse({ success: false, error: 'Valid email is required.' }, 400, corsHeaders);
    }
    if (password.length < 6) {
      return jsonResponse(
        { success: false, error: 'Password must be at least 6 characters.' },
        400,
        corsHeaders
      );
    }

    // 1. Create Supabase Auth user with email confirmed and role 'reseller'
    const { data: authRes, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        role: 'reseller',
        full_name: name,
        must_change_password: true,
      },
      app_metadata: {
        role: 'reseller',
      },
    });

    if (authErr || !authRes?.user) {
      const msg = authErr?.message || 'Could not create Auth account.';
      const isDup =
        msg.toLowerCase().includes('already') ||
        msg.toLowerCase().includes('exists') ||
        msg.toLowerCase().includes('registered');
      return jsonResponse(
        {
          success: false,
          email_sent: false,
          error: isDup
            ? 'An Auth account with this email already exists. Delete the old reseller first or use a different email.'
            : msg,
        },
        isDup ? 409 : 400,
        corsHeaders
      );
    }

    const authUserId = authRes.user.id;

    // 2. Insert row into public.sales_agents (rollback Auth user if DB insert fails)
    const { data: insertedAgent, error: insertErr } = await admin
      .from('sales_agents')
      .insert({
        auth_user_id: authUserId,
        name,
        email,
        phone,
        referral_code: referralCode,
        password_hash: passwordHash,
        is_active: true,
        is_banned: false,
        ban_reason: '',
      })
      .select('*')
      .single();

    if (insertErr || !insertedAgent) {
      await admin.auth.admin.deleteUser(authUserId);
      return jsonResponse(
        {
          success: false,
          email_sent: false,
          error: `Reseller DB insert failed (Auth account rolled back): ${insertErr?.message || 'Unknown error'}`,
        },
        500,
        corsHeaders
      );
    }

    // 3. Send branded welcome email via Gmail SMTP (never silently swallow errors)
    const rendered = buildResellerWelcomeEmail({
      brandName,
      logoUrl,
      primaryColor,
      supportEmail,
      resellerName: name,
      email,
      loginUrl,
      referralCode,
      tempPassword: password,
    });

    const mailRes = await sendResellerWelcomeMail({
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPass,
      resendApiKey,
      resendFromEmail,
      fromName: brandName,
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    return jsonResponse(
      {
        success: true,
        reseller: insertedAgent,
        auth_user_id: authUserId,
        email_sent: mailRes.sent,
        email_provider: mailRes.provider,
        smtpUserConfigured,
        smtpPassConfigured,
        ...(mailRes.error ? { email_error: mailRes.error } : {}),
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('[CREATE_RESELLER_ERROR]', msg);
    return jsonResponse({ success: false, email_sent: false, error: msg }, 500, corsHeaders);
  }
});
