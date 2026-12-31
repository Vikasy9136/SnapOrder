// Supabase Edge Function: send-email
// Sends branded Duklo emails via Gmail SMTP using server-side secrets ONLY (no RESEND_API_KEY needed).
// Uses:
//   SMTP_HOST (default: smtp.gmail.com), SMTP_PORT (default: 465), SMTP_USER, SMTP_PASS, SITE_URL

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type EmailTemplateName =
  | 'password_reset'
  | 'order_placed'
  | 'order_delivered'
  | 'order_invoice'
  | 'shop_onboarding'
  | 'subscription_receipt'
  | 'store_email_updated'
  | 'store_email_security_alert';

const NON_ESSENTIAL_TEMPLATES = new Set<EmailTemplateName>(['order_delivered']);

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
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // invalid url
  }
  return fallback;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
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
  let step = 'connect';

  const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`SMTP ${label} timed out after ${ms / 1000}s`)),
        ms
      );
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
        if (/^\d{3} /.test(lines[i])) {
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
    await expectCode(['235'], 'AUTH PASS');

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
    return { sent: false, error: safeMsg };
  } finally {
    try {
      conn?.close();
    } catch {
      // ignore close errors
    }
  }
}

Deno.serve(async (req: Request) => {
  const allowedOrigin = Deno.env.get('SITE_URL') || 'https://duklo-app.ai.studio';
  const corsHeaders = {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    // Require a valid authenticated Supabase session to prevent open email relay abuse
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.toLowerCase().startsWith('bearer ') || !supabaseUrl || !(anonKey || serviceRoleKey)) {
      return new Response(JSON.stringify({ error: 'Authentication required.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const authClient = createClient(supabaseUrl, anonKey || serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: authErr } = await authClient.auth.getUser();
    if (authErr || !userData?.user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as {
      template?: EmailTemplateName;
      to?: string;
      subject?: string;
      html?: string;
      text?: string;
      isEssential?: boolean;
    };

    const recipient = String(body.to || '').trim().toLowerCase();
    if (!isValidEmail(recipient)) {
      return new Response(JSON.stringify({ error: 'Valid recipient email required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const template = body.template || 'order_placed';
    const isEssential = body.isEssential ?? !NON_ESSENTIAL_TEMPLATES.has(template);

    if (supabaseUrl && serviceRoleKey && !isEssential) {
      const admin = createClient(supabaseUrl, serviceRoleKey);
      const { data: pref } = await admin
        .from('email_preferences')
        .select('marketing_opt_out, updates_opt_out, all_opt_out')
        .eq('email', recipient)
        .maybeSingle();

      if (pref && (pref.all_opt_out || pref.updates_opt_out)) {
        return new Response(
          JSON.stringify({ sent: false, skipped: true, reason: 'Recipient unsubscribed.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    let brandName = 'Duklo';
    let primaryColor = '#FF6B00';
    if (supabaseUrl && serviceRoleKey) {
      const admin = createClient(supabaseUrl, serviceRoleKey);
      const { data: platformRow } = await admin
        .from('platform_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      const pRow = (platformRow || {}) as Record<string, unknown>;
      if (pRow.brand_name || pRow.app_name) {
        brandName = String(pRow.brand_name || pRow.app_name).trim() || brandName;
      }
      if (/^#[0-9a-fA-F]{6}$/.test(String(pRow.primary_color || '').trim())) {
        primaryColor = String(pRow.primary_color).trim();
      }
    }

    const siteUrl = safeUrl(Deno.env.get('SITE_URL'), 'https://duklo-app.ai.studio').replace(/\/+$/, '');
    const subject = String(body.subject || `Update from ${brandName}`).slice(0, 180);
    const html =
      typeof body.html === 'string' && body.html.trim()
        ? body.html
        : `<div style="font-family:sans-serif;padding:24px;color:#111827;"><h2 style="color:${esc(primaryColor)};">${esc(brandName)}</h2><p>${esc(body.text || subject)}</p><p style="font-size:12px;color:#6B7280;"><a href="${esc(siteUrl)}/unsubscribe?email=${encodeURIComponent(recipient)}">Unsubscribe</a></p></div>`;

    const smtpHost = (Deno.env.get('SMTP_HOST') || '').trim() || 'smtp.gmail.com';
    const parsedPort = Number((Deno.env.get('SMTP_PORT') || '').trim() || '465');
    const smtpPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
    const smtpUser = (Deno.env.get('SMTP_USER') || '').trim();
    const smtpPass = (Deno.env.get('SMTP_PASS') || '').replace(/\s+/g, '');

    if (!smtpUser || !smtpPass) {
      // Safe preview mode when Gmail SMTP secrets are not configured yet
      return new Response(
        JSON.stringify({
          sent: false,
          mode: 'preview',
          to: recipient,
          template,
          subject,
          message: 'SMTP_USER / SMTP_PASS not configured; email logged in safe preview mode.',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const plainText =
      typeof body.text === 'string' && body.text.trim() ? body.text.trim() : subject;

    const smtpRes = await sendMailViaSmtp({
      host: smtpHost,
      port: smtpPort,
      user: smtpUser,
      pass: smtpPass,
      fromName: brandName,
      to: recipient,
      subject,
      html,
      text: plainText,
    });

    if (!smtpRes.sent) {
      return new Response(
        JSON.stringify({ error: `SMTP delivery error: ${smtpRes.error || 'Unknown error'}` }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(JSON.stringify({ sent: true, mode: 'live' }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected email error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
