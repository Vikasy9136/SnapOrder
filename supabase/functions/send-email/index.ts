// Supabase Edge Function: send-email
// Sends branded SnapOrder emails via Resend API using server-side secrets ONLY.
// Set secrets with:
//   supabase secrets set RESEND_API_KEY=re_xxx FROM_EMAIL="SnapOrder <noreply@yourdomain.com>" SITE_URL="https://yourdomain.com"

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

Deno.serve(async (req: Request) => {
  const allowedOrigin = Deno.env.get('SITE_URL') || 'https://snaporder.app';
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

    let brandName = 'SnapOrder';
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

    const siteUrl = safeUrl(Deno.env.get('SITE_URL'), 'https://snaporder.app').replace(/\/+$/, '');
    const subject = String(body.subject || `Update from ${brandName}`).slice(0, 180);
    const html =
      typeof body.html === 'string' && body.html.trim()
        ? body.html
        : `<div style="font-family:sans-serif;padding:24px;color:#111827;"><h2 style="color:${esc(primaryColor)};">${esc(brandName)}</h2><p>${esc(body.text || subject)}</p><p style="font-size:12px;color:#6B7280;"><a href="${esc(siteUrl)}/unsubscribe?email=${encodeURIComponent(recipient)}">Unsubscribe</a></p></div>`;

    const resendApiKey = Deno.env.get('RESEND_API_KEY') || '';
    const fromEmail = Deno.env.get('FROM_EMAIL') || `${brandName} <noreply@snaporder.app>`;

    if (!resendApiKey) {
      // Safe preview mode when email provider secret is not configured yet
      return new Response(
        JSON.stringify({
          sent: false,
          mode: 'preview',
          to: recipient,
          template,
          subject,
          message: 'RESEND_API_KEY not configured; email logged in safe preview mode.',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipient],
        subject,
        html,
        text: typeof body.text === 'string' ? body.text : undefined,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return new Response(JSON.stringify({ error: `Email provider error: ${errText.slice(0, 200)}` }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const payload = await res.json();
    return new Response(JSON.stringify({ sent: true, mode: 'live', id: payload.id }), {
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
