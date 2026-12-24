// Supabase Edge Function: admin-update-store-email
// Securely overrides a single store owner's login email in BOTH Supabase Auth (strictly by UUID)
// and public.shops (strictly by store id), with rollback protection, audit logging, and
// Gmail SMTP confirmation + security notice emails.
//
// SECURITY:
//   - SUPABASE_SERVICE_ROLE_KEY, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SITE_URL
//     are read EXCLUSIVELY from server-side Deno.env secrets.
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

/**
 * Minimal, zero-dependency SMTP client over TLS (port 465) or STARTTLS (port 587)
 * designed for Gmail SMTP (`smtp.gmail.com`) in Supabase Deno Edge Runtime.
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
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  let conn: Deno.Conn | null = null;
  let buffer = '';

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
      const n = await conn!.read(chunk);
      if (n === null) {
        const remaining = buffer;
        buffer = '';
        return remaining;
      }
      buffer += decoder.decode(chunk.subarray(0, n));
    }
  };

  const sendLine = async (line: string): Promise<void> => {
    await conn!.write(encoder.encode(`${line}\r\n`));
  };

  const expectCode = async (prefixes: string[], step: string): Promise<void> => {
    const resp = await readResponse();
    if (!prefixes.some((p) => resp.startsWith(p))) {
      throw new Error(`SMTP ${step} failed: ${resp.trim().slice(0, 180)}`);
    }
  };

  try {
    if (params.port === 465) {
      conn = await Deno.connectTls({ hostname: params.host, port: params.port });
    } else {
      conn = await Deno.connect({ hostname: params.host, port: params.port });
    }

    await expectCode(['220'], 'greeting');
    await sendLine('EHLO snaporder.local');
    await expectCode(['250'], 'EHLO');

    if (params.port !== 465) {
      await sendLine('STARTTLS');
      await expectCode(['220'], 'STARTTLS');
      conn = await Deno.startTls(conn as Deno.TcpConn, { hostname: params.host });
      buffer = '';
      await sendLine('EHLO snaporder.local');
      await expectCode(['250'], 'EHLO TLS');
    }

    await sendLine('AUTH LOGIN');
    await expectCode(['334'], 'AUTH LOGIN');
    await sendLine(btoa(params.user));
    await expectCode(['334'], 'SMTP_USER');
    await sendLine(btoa(params.pass));
    await expectCode(['235'], 'SMTP_PASS');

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

    await conn.write(encoder.encode(`${body}\r\n`));
    await expectCode(['250'], 'message delivery');
    await sendLine('QUIT');
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'SMTP delivery failed.',
    };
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
  tempPassword?: string;
}): { subject: string; html: string; text: string } {
  const loginUrl = `${params.siteUrl}/${params.slug}/login`;
  const subject = `SnapOrder Login Email Updated — ${params.shopName}`;
  const passwordRow = params.tempPassword
    ? `<tr>
        <td style="padding:6px 0;color:#6B7280;font-size:13px;">Temporary Password</td>
        <td style="padding:6px 0;font-family:monospace;font-weight:700;color:#111827;font-size:14px;">${esc(params.tempPassword)}</td>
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
              <td style="background:#0C831F;padding:22px 28px;color:#FFFFFF;">
                <div style="font-size:21px;font-weight:800;">SnapOrder</div>
                <div style="font-size:13px;opacity:0.95;margin-top:4px;">Your store owner login email has been updated</div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px;">
                <h1 style="margin:0 0 10px;font-size:19px;color:#111827;">${esc(params.shopName)}</h1>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#4B5563;">
                  SnapOrder Admin has updated the owner login email for <strong>${esc(params.shopName)}</strong> (<code>/${esc(params.slug)}</code>) to this email address. Your previous login email is no longer linked to this store.
                </p>
                <table width="100%" cellpadding="0" cellspacing="0" style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:12px 16px;margin-bottom:18px;">
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;font-size:13px;width:42%;">New Login Email</td>
                    <td style="padding:6px 0;font-family:monospace;font-weight:700;font-size:13px;color:#0C831F;">${esc(params.newEmail)}</td>
                  </tr>
                  ${passwordRow}
                  <tr>
                    <td style="padding:6px 0;color:#6B7280;font-size:13px;">Reason</td>
                    <td style="padding:6px 0;font-size:13px;color:#111827;">${esc(params.reason)}</td>
                  </tr>
                </table>
                ${
                  params.tempPassword
                    ? `<div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:11px 14px;margin-bottom:18px;font-size:12px;color:#065F46;">
                        <strong>Security Note:</strong> You will be prompted to set a new private password immediately on your next login.
                      </div>`
                    : ''
                }
                <a href="${esc(loginUrl)}" style="display:inline-block;background:#FF6B00;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:10px;">Open Owner Login</a>
              </td>
            </tr>
            <tr>
              <td style="background:#F9FAFB;padding:12px 28px;border-top:1px solid #E5E7EB;font-size:11px;color:#6B7280;">
                If you did not request this update, contact SnapOrder Support immediately.
              </td>
            </tr>
          </table>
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
          `You will be prompted to set a new password immediately on your next login.`,
        ]
      : []),
    `Login URL: ${loginUrl}`,
    `Reason: ${params.reason}`,
    ``,
    `If you did not request this update, please contact SnapOrder Support immediately.`,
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
}): { subject: string; html: string; text: string } {
  const subject = `Security Notice: Login email changed for ${params.shopName}`;
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FFF5EB;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #FED7AA;">
            <tr>
              <td style="background:#FF6B00;padding:22px 28px;color:#FFFFFF;">
                <div style="font-size:21px;font-weight:800;">SnapOrder Security Notice</div>
                <div style="font-size:13px;opacity:0.95;margin-top:4px;">Store owner email address updated by Admin</div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px;">
                <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#374151;">
                  The owner login email for <strong>${esc(params.shopName)}</strong> (<code>/${esc(params.slug)}</code>) was updated by SnapOrder Admin from <strong>${esc(params.oldEmail)}</strong> to <strong>${esc(params.newEmail)}</strong>.
                </p>
                <div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;padding:12px 14px;margin-bottom:16px;font-size:12px;color:#991B1B;">
                  <strong>Important:</strong> This email address can no longer be used to sign in to <strong>${esc(params.shopName)}</strong>.
                </div>
                <p style="margin:0 0 10px;font-size:13px;color:#4B5563;"><strong>Admin Note:</strong> ${esc(params.reason)}</p>
                <p style="margin:0;font-size:13px;color:#4B5563;">If you did not authorize this change, please contact SnapOrder Support immediately at <a href="${esc(params.siteUrl)}" style="color:#FF6B00;">${esc(params.siteUrl)}</a>.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `SnapOrder Security Notice — ${params.shopName} (/${params.slug})`,
    ``,
    `The owner login email for ${params.shopName} was updated by SnapOrder Admin.`,
    `Previous Email: ${params.oldEmail}`,
    `New Email: ${params.newEmail}`,
    `Admin Note: ${params.reason}`,
    ``,
    `This email address can no longer sign in to ${params.shopName}.`,
    `If you did not authorize this change, contact SnapOrder Support immediately.`,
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
  const siteUrl = safeUrl(Deno.env.get('SITE_URL'), 'https://snaporder.ai.studio');
  const reqOrigin = req.headers.get('Origin') || '';
  const extraOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => safeUrl(o, ''))
    .filter(Boolean);
  const allowedOrigins = Array.from(new Set([siteUrl, ...extraOrigins].filter(Boolean)));
  const allowOriginHeader =
    reqOrigin && allowedOrigins.includes(reqOrigin.replace(/\/+$/, '')) ? reqOrigin : siteUrl;

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOriginHeader,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed.' }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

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

    // Extra safety assertion if client passed expected owner_user_id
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

    // Never allow store email override to mutate a Super Admin Auth account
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

    // Ensure newEmail is not already used by ANY other store (id != storeId)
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

    // Confirm linked Auth user exists & is not a Super Admin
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
      // Roll back Auth email so DB and Auth never drift out of sync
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

    // 7. Confirmation Email (newEmail) + Security Notice (oldEmail) via Gmail SMTP secrets
    const smtpHost = Deno.env.get('SMTP_HOST') || '';
    const smtpPort = Number(Deno.env.get('SMTP_PORT') || 465);
    const smtpUser = Deno.env.get('SMTP_USER') || '';
    const smtpPass = Deno.env.get('SMTP_PASS') || '';
    const shopName = String(shopRow.name || 'Your Store');
    const shopSlug = String(shopRow.slug || '');

    let emailSent = false;
    let oldEmailSent = false;
    const emailErrors: string[] = [];

    if (!smtpHost || !smtpUser || !smtpPass) {
      emailErrors.push(
        'Gmail SMTP secrets (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured yet.'
      );
    } else {
      const port = Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 465;

      const newRendered = buildNewEmailConfirmation({
        siteUrl,
        shopName,
        slug: shopSlug,
        newEmail,
        oldEmail: resolvedOldEmail,
        reason,
        tempPassword: resetTempPassword ? finalTempPassword : undefined,
      });
      const newMailRes = await sendMailViaSmtp({
        host: smtpHost,
        port,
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

      if (
        resolvedOldEmail &&
        isValidEmail(resolvedOldEmail) &&
        resolvedOldEmail !== newEmail
      ) {
        const oldRendered = buildOldEmailSecurityNotice({
          siteUrl,
          shopName,
          slug: shopSlug,
          oldEmail: resolvedOldEmail,
          newEmail,
          reason,
        });
        const oldMailRes = await sendMailViaSmtp({
          host: smtpHost,
          port,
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
          emailErrors.push(`Security notice: ${oldMailRes.error}`);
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
        ...(emailErrors.length > 0 ? { emailError: emailErrors.join(' | ') } : {}),
        ...(generatedServerTempPassword && finalTempPassword
          ? { tempPassword: finalTempPassword }
          : {}),
        auditLog: auditErr ? null : auditRow,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Unexpected server error.',
      },
      500,
      corsHeaders
    );
  }
});
