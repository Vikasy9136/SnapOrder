// Supabase Edge Function: create-reseller
// Creates a Sales Agent / Reseller in Supabase Auth + public.sales_agents and sends
// a branded Duklo Welcome / Invite email via Resend (with transparent error reporting).
// Also supports mode: 'resend_invite' to resend the welcome email with a password reset link
// or fresh temporary password.
//
// Required Supabase Edge Function Secrets:
//   - RESEND_API_KEY              (Resend API key, e.g. re_xxxxxxxxx)
//   - MAIL_FROM                   (Verified sender, e.g. "Duklo <noreply@yourdomain.com>"; falls back to FROM_EMAIL)
//   - SUPABASE_SERVICE_ROLE_KEY   (Server-side only — NEVER expose to client)
// Optional Secrets:
//   - SITE_URL                    (Public app origin, e.g. https://duklo.in)
//   - ALLOWED_ORIGINS             (Comma-separated extra CORS origins)
//
// SECURITY:
//   - Caller MUST present a valid authenticated Super Admin JWT (app_metadata.role === 'admin').
//   - Never logs or returns RESEND_API_KEY or SUPABASE_SERVICE_ROLE_KEY.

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
  const logoHtml = params.logoUrl
    ? `<img src="${esc(params.logoUrl)}" alt="${esc(params.brandName)}" width="40" height="40" style="display:inline-block;vertical-align:middle;border-radius:10px;background:#FFFFFF;padding:4px;margin-right:10px;object-fit:contain;" />`
    : '';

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

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#F9FAFB;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F9FAFB;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #E5E7EB;">
            <tr>
              <td style="background:${esc(params.primaryColor)};padding:24px 26px;color:#FFFFFF;">
                <div style="font-size:22px;font-weight:800;line-height:1.2;">
                  ${logoHtml}<span style="vertical-align:middle;">${esc(params.brandName)}</span>
                </div>
                <div style="font-size:12px;opacity:0.95;margin-top:6px;">Reseller &amp; Sales Partner Portal</div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px;">
                <h1 style="margin:0 0 8px;font-size:19px;color:#111827;">Welcome, ${esc(params.resellerName)}!</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4B5563;">
                  Your <strong>${esc(params.brandName)}</strong> reseller account is ready. Use the details below to sign in, onboard local shops, and activate QR standees.
                </p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:6px 16px;margin-bottom:16px;">
                  <tr>
                    <td style="padding:9px 0;color:#6B7280;font-size:13px;width:40%;">Login URL</td>
                    <td style="padding:9px 0;font-size:12px;font-family:'Courier New',monospace;word-break:break-all;">
                      <a href="${esc(params.loginUrl)}" style="color:${esc(params.primaryColor)};font-weight:700;text-decoration:none;">${esc(params.loginUrl)}</a>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:9px 0;color:#6B7280;font-size:13px;border-top:1px solid #E5E7EB;">Registered Email</td>
                    <td style="padding:9px 0;font-size:13px;font-family:'Courier New',monospace;font-weight:700;color:#111827;border-top:1px solid #E5E7EB;word-break:break-all;">${esc(params.email)}</td>
                  </tr>
                  ${
                    params.referralCode
                      ? `<tr>
                          <td style="padding:9px 0;color:#6B7280;font-size:13px;border-top:1px solid #E5E7EB;">Partner Code</td>
                          <td style="padding:9px 0;font-size:13px;font-family:'Courier New',monospace;font-weight:700;color:#0C831F;border-top:1px solid #E5E7EB;">${esc(params.referralCode)}</td>
                        </tr>`
                      : ''
                  }
                </table>

                ${credentialBlock}

                <div style="text-align:center;margin-bottom:18px;">
                  <a href="${esc(params.loginUrl)}" style="display:inline-block;background:${esc(params.primaryColor)};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 26px;border-radius:10px;">
                    Open Reseller Portal
                  </a>
                </div>

                <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
                  Security reminder: Please change your temporary password on first login and never share your portal credentials.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#F9FAFB;padding:14px 26px;border-top:1px solid #E5E7EB;font-size:12px;color:#6B7280;">
                Need help? Contact ${esc(params.brandName)} Support at
                <a href="mailto:${esc(params.supportEmail)}" style="color:${esc(params.primaryColor)};font-weight:600;text-decoration:none;">${esc(params.supportEmail)}</a>.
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

async function sendViaResend(params: {
  apiKey: string;
  fromEmail: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ sent: boolean; error?: string; id?: string }> {
  if (!params.apiKey) {
    return {
      sent: false,
      error: 'Missing Supabase Edge Function secret: RESEND_API_KEY.',
    };
  }
  if (!params.fromEmail) {
    return {
      sent: false,
      error: 'Missing Supabase Edge Function secret: MAIL_FROM (or FROM_EMAIL).',
    };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: params.fromEmail,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });

    const rawBody = await res.text();
    if (!res.ok) {
      let detail = rawBody.slice(0, 260);
      try {
        const parsed = JSON.parse(rawBody) as { message?: string; error?: string };
        detail = String(parsed.message || parsed.error || detail);
      } catch {
        // keep raw text snippet
      }
      console.error('[RESELLER_EMAIL_ERROR]', { status: res.status, detail });
      return { sent: false, error: `Resend rejected email (${res.status}): ${detail}` };
    }

    let id: string | undefined;
    try {
      const parsed = JSON.parse(rawBody) as { id?: string };
      id = parsed.id;
    } catch {
      // ignore parse issue on 2xx
    }
    return { sent: true, id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error calling Resend API.';
    console.error('[RESELLER_EMAIL_EXCEPTION]', msg);
    return { sent: false, error: msg };
  }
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
    const resendApiKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
    const mailFromEnv = (
      Deno.env.get('MAIL_FROM') ||
      Deno.env.get('FROM_EMAIL') ||
      ''
    ).trim();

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
    let primaryColor = '#FF6B00';
    let supportEmail = (Deno.env.get('SUPPORT_EMAIL') || 'vikashometv91@gmail.com').trim();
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

    const fromEmail = mailFromEnv || `${brandName} <noreply@duklo.in>`;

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
    const effectiveSiteUrl = safeUrl(body.origin, siteUrl);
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

      const mailRes = await sendViaResend({
        apiKey: resendApiKey,
        fromEmail,
        to: email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });

      return jsonResponse(
        {
          success: true,
          email_sent: mailRes.sent,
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

    // 3. Send branded welcome email via Resend (never silently swallow errors)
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

    const mailRes = await sendViaResend({
      apiKey: resendApiKey,
      fromEmail,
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
