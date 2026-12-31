/**
 * Duklo Official Corporate Transactional Email Template Library
 * Clean, minimal Amazon / Flipkart / Zomato style corporate layout:
 *   - Light grey outer backdrop (#f3f4f6)
 *   - Centered white card (max-width: 560px, 1px solid #e5e7eb, crisp rounded corners)
 *   - Clean white header with Duklo logo + thin brand bottom accent line (#FF6B00)
 *   - Table-safe inline CSS responsive for Gmail, Outlook, mobile & desktop clients
 *   - Single flat primary CTA button + plain-text fallback URL
 *   - Corporate footer with support email/phone, copyright, and deliverability reason note
 *
 * All dynamic values are strictly HTML-escaped and URL-validated before rendering.
 */

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailBrandOptions {
  brandName?: string;
  brandTagline?: string;
  siteUrl?: string;
  logoUrl?: string;
  unsubscribeUrl?: string;
  supportEmail?: string;
  supportPhone?: string;
  isEssential?: boolean;
}

const DEFAULT_EMAIL_TAGLINE = 'Smart QR Ordering for Every Shop & Restaurant';

export type OrderEmailFulfillment = 'home_delivery' | 'self_pickup' | 'dine_in';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeEmailUrl(rawUrl: string | undefined, fallback = 'https://duklo.in'): string {
  if (!rawUrl) return fallback;
  const trimmed = rawUrl.trim();
  if (trimmed === '{{ .ConfirmationURL }}' || trimmed === '{{unsubscribe_url}}') {
    return trimmed;
  }
  if (trimmed.startsWith('mailto:') || trimmed.startsWith('tel:')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // fall through to safe fallback
  }
  return fallback;
}

function cleanSiteUrl(siteUrl?: string): string {
  const raw = (siteUrl || 'https://duklo.in').trim().replace(/\/+$/, '');
  return safeEmailUrl(raw, 'https://duklo.in').replace(/\/+$/, '');
}

function formatInrPlain(amount: number): string {
  return `₹${Math.round(Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN')}`;
}

function formatOrderTypeLabel(type?: OrderEmailFulfillment): string {
  if (type === 'self_pickup') return 'Pickup';
  if (type === 'dine_in') return 'Dine-in';
  return 'Delivery';
}

function renderEmailShell(params: {
  preheader: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  whyReceived: string;
  options?: EmailBrandOptions;
}): string {
  const brandName = (params.options?.brandName || 'Duklo').trim() || 'Duklo';
  const brandTagline = (params.options?.brandTagline || DEFAULT_EMAIL_TAGLINE).trim() || DEFAULT_EMAIL_TAGLINE;
  const site = cleanSiteUrl(params.options?.siteUrl);
  const logoUrl = safeEmailUrl(
    params.options?.logoUrl || `${site}/pwa-192x192.png`,
    `${site}/pwa-192x192.png`
  );
  const supportEmail = (params.options?.supportEmail || 'support@duklo.in').trim();
  const supportPhone = (params.options?.supportPhone || '').trim();
  const isEssential = Boolean(params.options?.isEssential);
  const unsubscribeRaw = params.options?.unsubscribeUrl || '{{unsubscribe_url}}';
  const unsubscribeHref = safeEmailUrl(unsubscribeRaw, `${site}/unsubscribe`);

  const ctaSafeUrl = params.ctaUrl ? safeEmailUrl(params.ctaUrl, site) : '';
  const showFallbackLink =
    Boolean(ctaSafeUrl) &&
    !ctaSafeUrl.startsWith('mailto:') &&
    !ctaSafeUrl.startsWith('tel:') &&
    ctaSafeUrl !== '{{unsubscribe_url}}';

  const ctaBlock =
    params.ctaLabel && ctaSafeUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;">
          <tr>
            <td align="center" bgcolor="#FF6B00" style="border-radius:6px;">
              <a href="${escapeHtml(ctaSafeUrl)}" target="_blank" rel="noopener noreferrer"
                style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:6px;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
                ${escapeHtml(params.ctaLabel)}
              </a>
            </td>
          </tr>
        </table>${
          showFallbackLink
            ? `<p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all;">
                If the button does not work, copy and paste this link into your browser:<br />
                <a href="${escapeHtml(ctaSafeUrl)}" style="color:#c2410c;text-decoration:underline;">${escapeHtml(ctaSafeUrl)}</a>
              </p>`
            : ''
        }`
      : '';

  const supportContactHtml = supportPhone
    ? `Need help? Contact <a href="mailto:${escapeHtml(supportEmail)}" style="color:#111827;font-weight:600;text-decoration:underline;">${escapeHtml(supportEmail)}</a> or <a href="tel:${escapeHtml(supportPhone.replace(/[^\d+]/g, ''))}" style="color:#111827;font-weight:600;text-decoration:none;">${escapeHtml(supportPhone)}</a>`
    : `Need help? Contact <a href="mailto:${escapeHtml(supportEmail)}" style="color:#111827;font-weight:600;text-decoration:underline;">${escapeHtml(supportEmail)}</a>`;

  const preferenceLine = isEssential
    ? ''
    : `<p style="margin:8px 0 0;font-size:11px;line-height:1.5;color:#6b7280;">Don&apos;t want order update or promotional emails? <a href="${escapeHtml(unsubscribeHref)}" style="color:#4b5563;text-decoration:underline;">Unsubscribe</a></p>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#374151;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(params.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f4f6;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="padding:18px 28px;background-color:#ffffff;border-bottom:3px solid #FF6B00;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="line-height:0;padding-right:10px;">
                          <img src="${escapeHtml(logoUrl)}" width="28" height="28" alt="${escapeHtml(brandName)}" style="display:block;border:0;outline:none;border-radius:6px;" />
                        </td>
                        <td style="font-size:18px;font-weight:700;color:#111827;letter-spacing:-0.01em;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
                          ${escapeHtml(brandName)}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:28px 28px 24px;">
              <h1 style="margin:0 0 14px;font-size:20px;line-height:1.35;font-weight:700;color:#111827;letter-spacing:-0.01em;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
                ${escapeHtml(params.title)}
              </h1>
              ${params.bodyHtml}
              ${ctaBlock}
            </td>
          </tr>

          <!-- Corporate Footer -->
          <tr>
            <td style="padding:18px 28px;background-color:#f9fafb;border-top:1px solid #e5e7eb;">
              <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#374151;">
                ${supportContactHtml}
              </p>
              <p style="margin:0;font-size:11px;line-height:1.5;color:#6b7280;">
                ${escapeHtml(params.whyReceived)}
              </p>
              ${preferenceLine}
              <p style="margin:10px 0 0;font-size:11px;line-height:1.5;color:#6b7280;font-weight:600;">
                ${escapeHtml(brandName)} &mdash; ${escapeHtml(brandTagline)}
              </p>
              <p style="margin:4px 0 0;font-size:11px;line-height:1.5;color:#9ca3af;">
                &copy; 2026 ${escapeHtml(brandName)}. All rights reserved.
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(`${site}/privacy`)}" style="color:#6b7280;text-decoration:none;">Privacy</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(`${site}/terms`)}" style="color:#6b7280;text-decoration:none;">Terms</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* -------------------------------------------------------------------------- */
/* 1. Account Invite / Welcome Email (Sales Partner / Store Owner / Waiter)   */
/* -------------------------------------------------------------------------- */

export type InviteAccountRole = 'Sales Partner' | 'Store Owner' | 'Waiter' | 'Staff';

export function buildAccountInviteEmail(
  data: {
    recipientName: string;
    role: InviteAccountRole | string;
    email: string;
    organizationName?: string;
    tempPassword?: string;
    actionUrl: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const name = data.recipientName.trim() || 'there';
  const roleLabel = data.role.trim() || 'Team Member';
  const orgRow = data.organizationName?.trim()
    ? `<tr>
        <td style="padding:7px 0;font-size:13px;color:#6b7280;border-bottom:1px solid #f3f4f6;">Store / Team</td>
        <td align="right" style="padding:7px 0;font-size:13px;font-weight:600;color:#111827;border-bottom:1px solid #f3f4f6;">${escapeHtml(data.organizationName)}</td>
      </tr>`
    : '';
  const tempPasswordRow = data.tempPassword
    ? `<tr>
        <td style="padding:7px 0 0;font-size:13px;color:#6b7280;">Temporary Password</td>
        <td align="right" style="padding:7px 0 0;font-size:13px;font-weight:600;color:#111827;font-family:'Courier New',Courier,monospace;">${escapeHtml(data.tempPassword)}</td>
      </tr>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(name)},
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#374151;">
      Your ${escapeHtml(brandName)} account has been created with the role of <strong style="color:#111827;">${escapeHtml(roleLabel)}</strong>. Use the button below to set your password and sign in to your dashboard.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:0 0 7px;font-size:13px;color:#6b7280;border-bottom:1px solid #f3f4f6;">Assigned Role</td>
              <td align="right" style="padding:0 0 7px;font-size:13px;font-weight:600;color:#111827;border-bottom:1px solid #f3f4f6;">${escapeHtml(roleLabel)}</td>
            </tr>
            ${orgRow}
            <tr>
              <td style="padding:7px 0;font-size:13px;color:#6b7280;${data.tempPassword ? 'border-bottom:1px solid #f3f4f6;' : ''}">Login Email</td>
              <td align="right" style="padding:7px 0;font-size:13px;font-weight:600;color:#111827;${data.tempPassword ? 'border-bottom:1px solid #f3f4f6;' : ''}">${escapeHtml(data.email)}</td>
            </tr>
            ${tempPasswordRow}
          </table>
        </td>
      </tr>
    </table>
    <p style="margin:16px 0 0;font-size:13px;line-height:1.55;color:#4b5563;">
      For your account security, please choose a strong password after opening the link below.
    </p>
  `;

  return {
    subject: `Welcome to ${brandName} — Set up your ${roleLabel} account`,
    html: renderEmailShell({
      preheader: `Your ${brandName} ${roleLabel} account is ready. Set your password to get started.`,
      title: `Welcome to ${brandName}`,
      bodyHtml,
      ctaLabel: 'Set Password & Get Started',
      ctaUrl: data.actionUrl,
      whyReceived: `You received this email because an administrator invited ${data.email} to join ${brandName} as ${roleLabel}.`,
      options: { ...options, isEssential: true },
    }),
    text: [
      `Hello ${name},`,
      '',
      `Your ${brandName} account has been created with the role of ${roleLabel}.`,
      data.organizationName ? `Store / Team: ${data.organizationName}` : '',
      `Login Email: ${data.email}`,
      data.tempPassword ? `Temporary Password: ${data.tempPassword}` : '',
      '',
      `Set Password & Get Started: ${data.actionUrl}`,
      '',
      `You received this email because an administrator invited ${data.email} to join ${brandName}.`,
    ]
      .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
      .join('\n'),
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Email Confirmation / Verification Email                                 */
/* -------------------------------------------------------------------------- */

export function buildEmailVerificationEmail(
  data: { recipientName?: string; verificationUrl: string; email?: string },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const name = data.recipientName?.trim() || 'there';

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(name)},
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      Please confirm your email address to complete your ${escapeHtml(brandName)} account setup and keep your account secure.
    </p>
    <p style="margin:0;font-size:13px;line-height:1.55;color:#4b5563;">
      If you did not create a ${escapeHtml(brandName)} account, you can safely ignore this email.
    </p>
  `;

  return {
    subject: `Confirm your email address for ${brandName}`,
    html: renderEmailShell({
      preheader: `Confirm your email address to activate your ${brandName} account.`,
      title: 'Confirm your email address',
      bodyHtml,
      ctaLabel: 'Confirm Email Address',
      ctaUrl: data.verificationUrl,
      whyReceived: `You received this email because ${data.email ? data.email : 'this email address'} was registered on ${brandName}.`,
      options: { ...options, isEssential: true },
    }),
    text: `Hello ${name},\n\nConfirm your email address for ${brandName}:\n${data.verificationUrl}\n\nIf you did not create this account, you can safely ignore this email.`,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Password Reset Email                                                    */
/* -------------------------------------------------------------------------- */

export function buildPasswordResetEmail(
  data: { recipientName?: string; resetUrl: string; expiresInMinutes?: number },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const name = data.recipientName?.trim() || 'there';
  const mins = data.expiresInMinutes ?? 60;

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(name)},
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      We received a request to reset the password for your ${escapeHtml(brandName)} account. Click the button below to choose a new password.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-left:3px solid #FF6B00;background-color:#f9fafb;border-radius:4px;">
      <tr>
        <td style="padding:12px 14px;font-size:13px;line-height:1.55;color:#374151;">
          <strong style="color:#111827;">Security notice:</strong> This link expires in ${escapeHtml(mins)} minutes. If you did not request a password reset, no action is needed and you can safely ignore this email.
        </td>
      </tr>
    </table>
  `;

  return {
    subject: `Reset your ${brandName} password`,
    html: renderEmailShell({
      preheader: `Use this link to reset your ${brandName} password. It expires in ${mins} minutes.`,
      title: 'Reset your password',
      bodyHtml,
      ctaLabel: 'Reset Password',
      ctaUrl: data.resetUrl,
      whyReceived: `You received this email because a password reset was requested for your ${brandName} account.`,
      options: { ...options, isEssential: true },
    }),
    text: `Hello ${name},\n\nReset your ${brandName} password using this link (expires in ${mins} minutes):\n${data.resetUrl}\n\nIf you did not request a password reset, you can safely ignore this email.`,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Order Confirmation, Status Update, Delivered & Invoice Emails           */
/* -------------------------------------------------------------------------- */

export interface OrderEmailItem {
  name: string;
  quantity: number;
  price: number;
  unit?: string;
}

export function buildOrderPlacedEmail(
  data: {
    orderCode: string;
    shopName: string;
    customerName: string;
    orderDate?: string;
    orderType?: OrderEmailFulfillment;
    tableNumber?: string;
    promoCode?: string;
    items: OrderEmailItem[];
    subtotal: number;
    deliveryFee: number;
    discount: number;
    totalAmount: number;
    paymentMethod: 'cod' | 'upi';
    paymentStatusLabel?: string;
    deliveryAddress: string;
    whatsappUrl: string;
    storeUrl: string;
    trackOrderUrl?: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const orderTypeLabel = formatOrderTypeLabel(data.orderType);
  const trackUrl = data.trackOrderUrl || data.storeUrl;
  const dateDisplay = data.orderDate?.trim() || '';
  const paymentBadge =
    data.paymentMethod === 'upi'
      ? data.paymentStatusLabel || 'UPI (Pending verification)'
      : 'Cash on Delivery';

  const addressLabel =
    data.orderType === 'dine_in'
      ? 'Table Number'
      : data.orderType === 'self_pickup'
        ? 'Pickup Location'
        : 'Delivery Address';
  const addressValue =
    data.orderType === 'dine_in' && data.tableNumber
      ? `Table ${data.tableNumber}`
      : data.deliveryAddress;

  const rows = data.items
    .map(
      (item) => `
      <tr>
        <td style="padding:9px 8px 9px 0;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;">
          ${escapeHtml(item.name)}${item.unit ? ` <span style="color:#6b7280;font-size:12px;">(${escapeHtml(item.unit)})</span>` : ''}
        </td>
        <td align="center" style="padding:9px 8px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#374151;white-space:nowrap;">${escapeHtml(item.quantity)}</td>
        <td align="right" style="padding:9px 0 9px 8px;border-bottom:1px solid #e5e7eb;font-size:13px;font-weight:600;color:#111827;white-space:nowrap;">${escapeHtml(formatInrPlain(item.price * item.quantity))}</td>
      </tr>`
    )
    .join('');

  const discountLabel = data.promoCode ? `Discount (${escapeHtml(data.promoCode)})` : 'Discount';

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(data.customerName)},
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#374151;">
      Thank you for ordering from <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong>. Here is your order summary.
    </p>

    <!-- Order Details Summary Table -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;margin-bottom:18px;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
            <tr>
              <td style="padding:3px 0;color:#6b7280;width:130px;">Order ID</td>
              <td align="right" style="padding:3px 0;font-weight:700;color:#111827;font-family:'Courier New',Courier,monospace;">#${escapeHtml(data.orderCode)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;color:#6b7280;">Store Name</td>
              <td align="right" style="padding:3px 0;font-weight:600;color:#111827;">${escapeHtml(data.shopName)}</td>
            </tr>
            ${
              dateDisplay
                ? `<tr>
                    <td style="padding:3px 0;color:#6b7280;">Date</td>
                    <td align="right" style="padding:3px 0;color:#111827;">${escapeHtml(dateDisplay)}</td>
                  </tr>`
                : ''
            }
            <tr>
              <td style="padding:3px 0;color:#6b7280;">Order Type</td>
              <td align="right" style="padding:3px 0;font-weight:600;color:#111827;">${escapeHtml(orderTypeLabel)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;color:#6b7280;">Payment Status</td>
              <td align="right" style="padding:3px 0;font-weight:600;color:#0c831f;">${escapeHtml(paymentBadge)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;color:#6b7280;vertical-align:top;">${escapeHtml(addressLabel)}</td>
              <td align="right" style="padding:3px 0;color:#111827;max-width:260px;">${escapeHtml(addressValue)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Itemized Receipt Table -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
      <thead>
        <tr>
          <th align="left" style="padding:0 8px 8px 0;border-bottom:2px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">Item</th>
          <th align="center" style="padding:0 8px 8px;border-bottom:2px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">Qty</th>
          <th align="right" style="padding:0 0 8px 8px;border-bottom:2px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">Price</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <!-- Totals -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
      <tr>
        <td style="padding:4px 0;color:#4b5563;">Subtotal</td>
        <td align="right" style="padding:4px 0;color:#111827;">${escapeHtml(formatInrPlain(data.subtotal))}</td>
      </tr>
      ${
        data.deliveryFee > 0
          ? `<tr>
              <td style="padding:4px 0;color:#4b5563;">Delivery Fee</td>
              <td align="right" style="padding:4px 0;color:#111827;">${escapeHtml(formatInrPlain(data.deliveryFee))}</td>
            </tr>`
          : ''
      }
      ${
        data.discount > 0
          ? `<tr>
              <td style="padding:4px 0;color:#0c831f;">${discountLabel}</td>
              <td align="right" style="padding:4px 0;color:#0c831f;">-${escapeHtml(formatInrPlain(data.discount))}</td>
            </tr>`
          : ''
      }
      <tr>
        <td style="padding:10px 0 0;border-top:2px solid #111827;font-size:15px;font-weight:700;color:#111827;">Total Amount</td>
        <td align="right" style="padding:10px 0 0;border-top:2px solid #111827;font-size:15px;font-weight:700;color:#111827;">${escapeHtml(formatInrPlain(data.totalAmount))}</td>
      </tr>
    </table>

    <p style="margin:18px 0 0;font-size:13px;line-height:1.55;color:#4b5563;">
      Questions about your order? <a href="${escapeHtml(safeEmailUrl(data.whatsappUrl))}" style="color:#0c831f;font-weight:600;text-decoration:underline;">Message ${escapeHtml(data.shopName)} on WhatsApp</a>.
    </p>
  `;

  return {
    subject: `Order #${data.orderCode} confirmed — ${data.shopName}`,
    html: renderEmailShell({
      preheader: `Order #${data.orderCode} (${formatInrPlain(data.totalAmount)}) confirmed with ${data.shopName}.`,
      title: `Order #${data.orderCode} confirmed`,
      bodyHtml,
      ctaLabel: 'Track Your Order',
      ctaUrl: trackUrl,
      whyReceived: `You received this email because you placed order #${data.orderCode} with ${data.shopName} on ${brandName}.`,
      options,
    }),
    text: [
      `Order #${data.orderCode} confirmed — ${data.shopName}`,
      dateDisplay ? `Date: ${dateDisplay}` : '',
      `Order Type: ${orderTypeLabel}`,
      `${addressLabel}: ${addressValue}`,
      `Payment Status: ${paymentBadge}`,
      data.discount > 0 ? `Discount${data.promoCode ? ` (${data.promoCode})` : ''}: -${formatInrPlain(data.discount)}` : '',
      `Total Amount: ${formatInrPlain(data.totalAmount)}`,
      `Track Your Order: ${trackUrl}`,
      `WhatsApp: ${data.whatsappUrl}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export function buildOrderStatusUpdateEmail(
  data: {
    orderCode: string;
    shopName: string;
    customerName: string;
    statusLabel: string;
    statusMessage: string;
    orderDate?: string;
    orderType?: OrderEmailFulfillment;
    tableNumber?: string;
    deliveryAddress?: string;
    totalAmount: number;
    paymentStatusLabel?: string;
    trackOrderUrl: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const orderTypeLabel = formatOrderTypeLabel(data.orderType);

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(data.customerName)},
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      ${escapeHtml(data.statusMessage)}
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
            <tr>
              <td style="padding:3px 0;color:#6b7280;">Order ID</td>
              <td align="right" style="padding:3px 0;font-weight:700;color:#111827;font-family:'Courier New',Courier,monospace;">#${escapeHtml(data.orderCode)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;color:#6b7280;">Store Name</td>
              <td align="right" style="padding:3px 0;font-weight:600;color:#111827;">${escapeHtml(data.shopName)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;color:#6b7280;">Current Status</td>
              <td align="right" style="padding:3px 0;font-weight:700;color:#0c831f;">${escapeHtml(data.statusLabel)}</td>
            </tr>
            <tr>
              <td style="padding:3px 0;color:#6b7280;">Order Type</td>
              <td align="right" style="padding:3px 0;color:#111827;">${escapeHtml(orderTypeLabel)}</td>
            </tr>
            ${
              data.tableNumber && data.orderType === 'dine_in'
                ? `<tr><td style="padding:3px 0;color:#6b7280;">Table Number</td><td align="right" style="padding:3px 0;color:#111827;">Table ${escapeHtml(data.tableNumber)}</td></tr>`
                : data.deliveryAddress
                  ? `<tr><td style="padding:3px 0;color:#6b7280;vertical-align:top;">Address</td><td align="right" style="padding:3px 0;color:#111827;">${escapeHtml(data.deliveryAddress)}</td></tr>`
                  : ''
            }
            ${
              data.paymentStatusLabel
                ? `<tr><td style="padding:3px 0;color:#6b7280;">Payment Status</td><td align="right" style="padding:3px 0;color:#111827;">${escapeHtml(data.paymentStatusLabel)}</td></tr>`
                : ''
            }
            <tr>
              <td style="padding:6px 0 0;border-top:1px solid #e5e7eb;color:#111827;font-weight:600;">Total Amount</td>
              <td align="right" style="padding:6px 0 0;border-top:1px solid #e5e7eb;font-weight:700;color:#111827;">${escapeHtml(formatInrPlain(data.totalAmount))}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  `;

  return {
    subject: `Order #${data.orderCode} update: ${data.statusLabel}`,
    html: renderEmailShell({
      preheader: `Order #${data.orderCode} from ${data.shopName} is now ${data.statusLabel}.`,
      title: `Order #${data.orderCode}: ${data.statusLabel}`,
      bodyHtml,
      ctaLabel: 'Track Your Order',
      ctaUrl: data.trackOrderUrl,
      whyReceived: `You received this email because you placed order #${data.orderCode} with ${data.shopName} on ${brandName}.`,
      options: { ...options, isEssential: true },
    }),
    text: `Hello ${data.customerName},\n\nOrder #${data.orderCode} from ${data.shopName} status: ${data.statusLabel}.\n${data.statusMessage}\nTotal: ${formatInrPlain(data.totalAmount)}\nTrack Your Order: ${data.trackOrderUrl}`,
  };
}

export function buildOrderDeliveredEmail(
  data: {
    orderCode: string;
    shopName: string;
    customerName: string;
    deliveredAt: string;
    totalAmount: number;
    reorderUrl: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(data.customerName)},
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      Your order <strong style="color:#111827;">#${escapeHtml(data.orderCode)}</strong> from <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> has been delivered. Thank you for shopping locally.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
            <tr><td style="padding:3px 0;color:#6b7280;">Delivered On</td><td align="right" style="padding:3px 0;font-weight:600;color:#111827;">${escapeHtml(data.deliveredAt)}</td></tr>
            <tr><td style="padding:3px 0;color:#6b7280;">Total Amount</td><td align="right" style="padding:3px 0;font-weight:700;color:#111827;">${escapeHtml(formatInrPlain(data.totalAmount))}</td></tr>
          </table>
        </td>
      </tr>
    </table>
  `;

  return {
    subject: `Order #${data.orderCode} delivered — ${data.shopName}`,
    html: renderEmailShell({
      preheader: `Your order #${data.orderCode} from ${data.shopName} has been delivered.`,
      title: `Order #${data.orderCode} delivered`,
      bodyHtml,
      ctaLabel: 'Track Your Order',
      ctaUrl: data.reorderUrl,
      whyReceived: `You received this email regarding your completed order #${data.orderCode} with ${data.shopName} on ${brandName}.`,
      options,
    }),
    text: `Hello ${data.customerName}, order #${data.orderCode} (${formatInrPlain(data.totalAmount)}) from ${data.shopName} was delivered on ${data.deliveredAt}. View store: ${data.reorderUrl}`,
  };
}

export function buildOrderInvoiceEmail(
  data: {
    invoiceNumber: string;
    orderCode: string;
    shopName: string;
    shopAddress: string;
    customerName: string;
    customerPhone: string;
    issuedAt: string;
    items: OrderEmailItem[];
    subtotal: number;
    deliveryFee: number;
    discount: number;
    totalAmount: number;
    paymentMethod: 'cod' | 'upi';
    utrNumber?: string;
    trackOrderUrl?: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const itemRows = data.items
    .map(
      (i) => `
      <tr>
        <td style="padding:8px 8px 8px 0;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;">${escapeHtml(i.name)}</td>
        <td align="center" style="padding:8px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#374151;">${escapeHtml(i.quantity)}</td>
        <td align="right" style="padding:8px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#374151;">${escapeHtml(formatInrPlain(i.price))}</td>
        <td align="right" style="padding:8px 0 8px 8px;border-bottom:1px solid #e5e7eb;font-size:13px;font-weight:600;color:#111827;">${escapeHtml(formatInrPlain(i.price * i.quantity))}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;margin-bottom:16px;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
            <tr>
              <td valign="top">
                <div style="font-size:14px;font-weight:700;color:#111827;">${escapeHtml(data.shopName)}</div>
                <div style="font-size:12px;color:#6b7280;margin-top:2px;">${escapeHtml(data.shopAddress)}</div>
              </td>
              <td align="right" valign="top" style="font-size:12px;color:#374151;line-height:1.5;">
                <div><strong>Invoice:</strong> ${escapeHtml(data.invoiceNumber)}</div>
                <div><strong>Order:</strong> #${escapeHtml(data.orderCode)}</div>
                <div><strong>Date:</strong> ${escapeHtml(data.issuedAt)}</div>
              </td>
            </tr>
          </table>
          <div style="margin-top:10px;padding-top:10px;border-top:1px solid #e5e7eb;font-size:12px;color:#374151;">
            <strong style="color:#111827;">Billed To:</strong> ${escapeHtml(data.customerName)} (${escapeHtml(data.customerPhone)})
          </div>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <thead>
        <tr>
          <th align="left" style="padding:0 8px 8px 0;border-bottom:2px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">Item</th>
          <th align="center" style="padding:0 8px 8px;border-bottom:2px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">Qty</th>
          <th align="right" style="padding:0 8px 8px;border-bottom:2px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">Rate</th>
          <th align="right" style="padding:0 0 8px 8px;border-bottom:2px solid #e5e7eb;font-size:12px;font-weight:600;color:#6b7280;">Total</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;font-size:13px;">
      <tr><td style="padding:3px 0;color:#4b5563;">Subtotal</td><td align="right" style="color:#111827;">${escapeHtml(formatInrPlain(data.subtotal))}</td></tr>
      <tr><td style="padding:3px 0;color:#4b5563;">Delivery Fee</td><td align="right" style="color:#111827;">${escapeHtml(formatInrPlain(data.deliveryFee))}</td></tr>
      ${data.discount > 0 ? `<tr><td style="padding:3px 0;color:#0c831f;">Discount</td><td align="right" style="color:#0c831f;">-${escapeHtml(formatInrPlain(data.discount))}</td></tr>` : ''}
      <tr><td style="padding:10px 0 0;border-top:2px solid #111827;font-size:15px;font-weight:700;color:#111827;">Total Amount</td><td align="right" style="padding:10px 0 0;border-top:2px solid #111827;font-size:15px;font-weight:700;color:#111827;">${escapeHtml(formatInrPlain(data.totalAmount))}</td></tr>
    </table>
    <p style="margin:14px 0 0;font-size:12px;color:#4b5563;">
      <strong>Payment Method:</strong> ${data.paymentMethod === 'upi' ? 'Direct UPI' : 'Cash on Delivery'}
      ${data.utrNumber ? ` &middot; <strong>UTR:</strong> <span style="font-family:'Courier New',Courier,monospace;">${escapeHtml(data.utrNumber)}</span>` : ''}
    </p>
  `;

  return {
    subject: `Invoice ${data.invoiceNumber} — ${data.shopName}`,
    html: renderEmailShell({
      preheader: `Receipt ${data.invoiceNumber} for ${formatInrPlain(data.totalAmount)} from ${data.shopName}.`,
      title: `Receipt ${data.invoiceNumber}`,
      bodyHtml,
      ctaLabel: data.trackOrderUrl ? 'Track Your Order' : undefined,
      ctaUrl: data.trackOrderUrl,
      whyReceived: `You received this invoice for order #${data.orderCode} placed with ${data.shopName} on ${brandName}.`,
      options: { ...options, isEssential: true },
    }),
    text: `Invoice ${data.invoiceNumber} (${data.shopName})\nOrder: #${data.orderCode}\nTotal: ${formatInrPlain(data.totalAmount)}\nPayment: ${data.paymentMethod.toUpperCase()}${data.utrNumber ? ` UTR: ${data.utrNumber}` : ''}`,
  };
}

/* -------------------------------------------------------------------------- */
/* 5. Shop Onboarding Welcome Email (Store Owner)                             */
/* -------------------------------------------------------------------------- */

export function buildShopOnboardingEmail(
  data: {
    ownerName: string;
    shopName: string;
    category?: string;
    registeredAddress?: string;
    mobileNumber?: string;
    ownerEmail?: string;
    tempPassword?: string;
    storefrontUrl: string;
    ownerLoginUrl: string;
    supportEmail?: string;
    supportPhone?: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const safeStoreUrl = safeEmailUrl(data.storefrontUrl);
  const safeLoginUrl = safeEmailUrl(data.ownerLoginUrl);
  const hasSummary = Boolean(data.category || data.registeredAddress || data.mobileNumber);

  const summaryHtml = hasSummary
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;margin-bottom:16px;">
        <tr>
          <td style="padding:14px 16px;">
            <div style="font-size:12px;font-weight:700;color:#111827;margin-bottom:8px;">Store Summary</div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
              <tr><td style="color:#6b7280;padding:3px 0;vertical-align:top;width:130px;">Store Name</td><td style="color:#111827;font-weight:600;padding:3px 0;">${escapeHtml(data.shopName)}</td></tr>
              ${data.category ? `<tr><td style="color:#6b7280;padding:3px 0;vertical-align:top;">Category</td><td style="color:#111827;padding:3px 0;">${escapeHtml(data.category)}</td></tr>` : ''}
              ${data.registeredAddress ? `<tr><td style="color:#6b7280;padding:3px 0;vertical-align:top;">Address</td><td style="color:#111827;padding:3px 0;line-height:1.45;">${escapeHtml(data.registeredAddress)}</td></tr>` : ''}
              ${data.mobileNumber ? `<tr><td style="color:#6b7280;padding:3px 0;vertical-align:top;">Mobile</td><td style="color:#111827;padding:3px 0;font-family:'Courier New',Courier,monospace;font-size:12px;">${escapeHtml(data.mobileNumber)}</td></tr>` : ''}
              <tr><td style="color:#6b7280;padding:3px 0;vertical-align:top;">Live Storefront</td><td style="padding:3px 0;"><a href="${escapeHtml(safeStoreUrl)}" style="color:#c2410c;text-decoration:underline;word-break:break-all;">${escapeHtml(data.storefrontUrl)}</a></td></tr>
            </table>
          </td>
        </tr>
      </table>`
    : '';

  const credentialsHtml =
    data.ownerEmail || data.tempPassword
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-left:3px solid #0c831f;border-radius:6px;background-color:#f9fafb;margin-bottom:18px;">
          <tr>
            <td style="padding:14px 16px;font-size:13px;">
              <div style="font-size:12px;font-weight:700;color:#111827;margin-bottom:8px;">Owner Login Credentials</div>
              <div style="margin-bottom:6px;color:#374151;"><strong style="color:#111827;">Login URL:</strong> <a href="${escapeHtml(safeLoginUrl)}" style="color:#0c831f;text-decoration:underline;word-break:break-all;">${escapeHtml(data.ownerLoginUrl)}</a></div>
              ${data.ownerEmail ? `<div style="margin-bottom:6px;color:#374151;"><strong style="color:#111827;">Email:</strong> <span style="font-family:'Courier New',Courier,monospace;font-size:12px;color:#111827;">${escapeHtml(data.ownerEmail)}</span></div>` : ''}
              ${data.tempPassword ? `<div style="margin-bottom:8px;color:#374151;"><strong style="color:#111827;">Temporary Password:</strong> <span style="font-family:'Courier New',Courier,monospace;font-size:13px;font-weight:700;color:#111827;background:#ffffff;border:1px solid #d1d5db;border-radius:4px;padding:2px 6px;">${escapeHtml(data.tempPassword)}</span></div>` : ''}
              <p style="margin:0;font-size:12px;line-height:1.5;color:#4b5563;">
                For your security, please set a new password immediately after your first login.
              </p>
            </td>
          </tr>
        </table>`
      : '';

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(data.ownerName)},
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      Your store <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> is now active on ${escapeHtml(brandName)}. You can sign in below to manage your products, payments, and QR standees.
    </p>
    ${summaryHtml}
    ${credentialsHtml}
    <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#111827;">Getting started</p>
    <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;color:#374151;">
      <li>Sign in with your account email and update your password.</li>
      <li>Add your logo, products or menu items, and verify your UPI ID in Settings.</li>
      <li>Download your Store or Table QR Standee from QR Studio.</li>
    </ol>
  `;

  const supportEmail = data.supportEmail || options?.supportEmail || 'vikashometv91@gmail.com';
  const supportPhone = data.supportPhone || options?.supportPhone;

  const textLines = [
    `Hello ${data.ownerName},`,
    `Your store ${data.shopName} is live on ${brandName}.`,
    data.category ? `Category: ${data.category}` : '',
    data.registeredAddress ? `Address: ${data.registeredAddress}` : '',
    data.mobileNumber ? `Mobile: ${data.mobileNumber}` : '',
    `Live Store URL: ${data.storefrontUrl}`,
    `Owner Login URL: ${data.ownerLoginUrl}`,
    data.ownerEmail ? `Email: ${data.ownerEmail}` : '',
    data.tempPassword ? `Temporary Password: ${data.tempPassword}` : '',
    data.tempPassword ? 'Please set a new password immediately after your first login.' : '',
    `Support: ${supportEmail}${supportPhone ? ` / ${supportPhone}` : ''}`,
  ].filter(Boolean);

  return {
    subject: `Welcome to ${brandName} — ${data.shopName} is ready`,
    html: renderEmailShell({
      preheader: `Your ${brandName} store ${data.shopName} is ready. Set your password to get started.`,
      title: `Welcome to ${brandName} — ${data.shopName}`,
      bodyHtml,
      ctaLabel: 'Set Password & Get Started',
      ctaUrl: data.ownerLoginUrl,
      whyReceived: `You received this email because a store owner account for ${data.shopName} was created on ${brandName}.`,
      options: {
        ...options,
        supportEmail,
        supportPhone,
        isEssential: true,
      },
    }),
    text: textLines.join('\n'),
  };
}

/* -------------------------------------------------------------------------- */
/* 6. Subscription Renewal / Payment Receipt Email                            */
/* -------------------------------------------------------------------------- */

export function buildSubscriptionReceiptEmail(
  data: {
    ownerName: string;
    shopName: string;
    planName: string;
    amountInr: number;
    paymentId?: string;
    periodStart: string;
    periodEnd: string;
    isReminder?: boolean;
    manageUrl: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const title = data.isReminder
    ? 'Subscription renewal reminder'
    : 'Subscription payment received';

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#374151;">
      Hello ${escapeHtml(data.ownerName)},
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      ${
        data.isReminder
          ? `Your <strong style="color:#111827;">${escapeHtml(data.planName)}</strong> plan for <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> is coming up for renewal.`
          : `Thank you for your payment for <strong style="color:#111827;">${escapeHtml(data.planName)}</strong> (${escapeHtml(data.shopName)}).`
      }
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-radius:6px;background-color:#f9fafb;">
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
            <tr><td style="padding:3px 0;color:#6b7280;">Plan</td><td align="right" style="padding:3px 0;font-weight:600;color:#111827;">${escapeHtml(data.planName)}</td></tr>
            <tr><td style="padding:3px 0;color:#6b7280;">Amount</td><td align="right" style="padding:3px 0;font-weight:700;color:#111827;">${escapeHtml(formatInrPlain(data.amountInr))}</td></tr>
            <tr><td style="padding:3px 0;color:#6b7280;">Validity</td><td align="right" style="padding:3px 0;color:#111827;">${escapeHtml(data.periodStart)} – ${escapeHtml(data.periodEnd)}</td></tr>
            ${data.paymentId ? `<tr><td style="padding:3px 0;color:#6b7280;">Payment ID</td><td align="right" style="padding:3px 0;font-family:'Courier New',Courier,monospace;font-size:12px;color:#111827;">${escapeHtml(data.paymentId)}</td></tr>` : ''}
          </table>
        </td>
      </tr>
    </table>
  `;

  return {
    subject: data.isReminder
      ? `Renewal reminder: ${data.shopName} (${data.planName})`
      : `Payment receipt: ${data.shopName} (${formatInrPlain(data.amountInr)})`,
    html: renderEmailShell({
      preheader: `${data.planName} billing update for ${data.shopName}.`,
      title,
      bodyHtml,
      ctaLabel: data.isReminder ? 'Renew Plan' : 'View Subscription',
      ctaUrl: data.manageUrl,
      whyReceived: `You received this email because you manage the ${brandName} subscription for ${data.shopName}.`,
      options: { ...options, isEssential: !data.isReminder },
    }),
    text: `${title} for ${data.shopName}\nPlan: ${data.planName}\nAmount: ${formatInrPlain(data.amountInr)}\nPeriod: ${data.periodStart} to ${data.periodEnd}${data.paymentId ? `\nPayment ID: ${data.paymentId}` : ''}`,
  };
}

/* -------------------------------------------------------------------------- */
/* 7. Store Email Updated Confirmation (Sent to NEW Email)                    */
/* -------------------------------------------------------------------------- */

export function buildStoreEmailUpdatedConfirmationEmail(
  data: {
    shopName: string;
    shopSlug: string;
    newEmail: string;
    ownerLoginUrl: string;
    tempPassword?: string;
    reason?: string;
    supportEmail?: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const safeLoginUrl = safeEmailUrl(data.ownerLoginUrl);
  const supportEmail = data.supportEmail || options?.supportEmail || 'vikashometv91@gmail.com';

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      Your ${escapeHtml(brandName)} login email for <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> (<span style="font-family:'Courier New',Courier,monospace;">/${escapeHtml(data.shopSlug)}</span>) has been updated by the administrator team.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-left:3px solid #0c831f;border-radius:6px;background-color:#f9fafb;margin-bottom:14px;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;">
          <div style="margin-bottom:6px;"><strong style="color:#111827;">New Login Email:</strong> <span style="font-family:'Courier New',Courier,monospace;color:#111827;">${escapeHtml(data.newEmail)}</span></div>
          <div><strong style="color:#111827;">Login URL:</strong> <a href="${escapeHtml(safeLoginUrl)}" style="color:#0c831f;text-decoration:underline;word-break:break-all;">${escapeHtml(data.ownerLoginUrl)}</a></div>
          ${
            data.tempPassword
              ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #e5e7eb;">
                  <strong style="color:#111827;">Temporary Password:</strong> <span style="font-family:'Courier New',Courier,monospace;font-weight:700;color:#111827;">${escapeHtml(data.tempPassword)}</span>
                  <div style="margin-top:4px;font-size:12px;color:#4b5563;">Please set a new password immediately after your next sign-in.</div>
                </div>`
              : ''
          }
        </td>
      </tr>
    </table>
    ${data.reason ? `<p style="margin:0;font-size:13px;color:#4b5563;"><strong>Note:</strong> ${escapeHtml(data.reason)}</p>` : ''}
  `;

  return {
    subject: `Login email updated — ${data.shopName} (${brandName})`,
    html: renderEmailShell({
      preheader: `Your ${brandName} login email for ${data.shopName} is now ${data.newEmail}.`,
      title: 'Your login email has been updated',
      bodyHtml,
      ctaLabel: 'Sign In to Dashboard',
      ctaUrl: data.ownerLoginUrl,
      whyReceived: `You received this email because ${data.newEmail} is now the registered owner email for ${data.shopName} on ${brandName}.`,
      options: { ...options, supportEmail, isEssential: true },
    }),
    text: [
      `Your ${brandName} login email for ${data.shopName} (/${data.shopSlug}) has been updated.`,
      `New Email: ${data.newEmail}`,
      `Login URL: ${data.ownerLoginUrl}`,
      data.tempPassword ? `Temporary Password: ${data.tempPassword}` : '',
      data.reason ? `Reason: ${data.reason}` : '',
      `Support: ${supportEmail}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

/* -------------------------------------------------------------------------- */
/* 8. Store Email Changed Security Alert (Sent to OLD Email)                  */
/* -------------------------------------------------------------------------- */

export function buildStoreEmailChangedSecurityAlertEmail(
  data: {
    shopName: string;
    shopSlug: string;
    oldEmail: string;
    newEmail: string;
    reason?: string;
    supportEmail?: string;
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const brandName = (options?.brandName || 'Duklo').trim() || 'Duklo';
  const supportEmail = data.supportEmail || options?.supportEmail || 'vikashometv91@gmail.com';

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      The registered owner login email for <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> (<span style="font-family:'Courier New',Courier,monospace;">/${escapeHtml(data.shopSlug)}</span>) has been changed.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e5e7eb;border-left:3px solid #FF6B00;border-radius:6px;background-color:#f9fafb;margin-bottom:14px;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;">
          <div style="margin-bottom:5px;"><strong style="color:#111827;">Previous Email:</strong> <span style="font-family:'Courier New',Courier,monospace;">${escapeHtml(data.oldEmail)}</span></div>
          <div><strong style="color:#111827;">Updated To:</strong> <span style="font-family:'Courier New',Courier,monospace;font-weight:700;color:#111827;">${escapeHtml(data.newEmail)}</span></div>
          ${data.reason ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #e5e7eb;font-size:12px;color:#4b5563;"><strong>Note:</strong> ${escapeHtml(data.reason)}</div>` : ''}
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#374151;">
      If you requested this change, no action is needed. If you did not authorize this change, please contact support immediately at <a href="mailto:${escapeHtml(supportEmail)}" style="color:#c2410c;font-weight:600;text-decoration:underline;">${escapeHtml(supportEmail)}</a>.
    </p>
  `;

  return {
    subject: `Security notice: Login email changed for ${data.shopName}`,
    html: renderEmailShell({
      preheader: `Notice: ${data.shopName}'s ${brandName} login email was changed to ${data.newEmail}.`,
      title: 'Store login email was changed',
      bodyHtml,
      ctaLabel: 'Contact Support',
      ctaUrl: `mailto:${supportEmail}`,
      whyReceived: `You received this security notice because ${data.oldEmail} was previously linked to ${data.shopName} on ${brandName}.`,
      options: { ...options, supportEmail, isEssential: true },
    }),
    text: [
      `Security notice: The ${brandName} owner email for ${data.shopName} (/${data.shopSlug}) was updated.`,
      `Previous Email: ${data.oldEmail}`,
      `New Email: ${data.newEmail}`,
      data.reason ? `Reason: ${data.reason}` : '',
      `If you did not request this change, contact ${supportEmail} immediately.`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
