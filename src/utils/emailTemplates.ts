/**
 * SnapOrder Branded HTML + Text Email Template Library
 * Colors: Orange #FF6B00 | Emerald #0C831F | Charcoal #111827 | Soft Peach #FFF5EB
 * All dynamic fields are strictly HTML-escaped and URL-validated before rendering.
 */

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailBrandOptions {
  siteUrl?: string;
  logoUrl?: string;
  unsubscribeUrl?: string;
  supportEmail?: string;
  isEssential?: boolean;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeEmailUrl(rawUrl: string | undefined, fallback = 'https://snaporder.app'): string {
  if (!rawUrl) return fallback;
  const trimmed = rawUrl.trim();
  if (trimmed === '{{ .ConfirmationURL }}' || trimmed === '{{unsubscribe_url}}') {
    return trimmed;
  }
  if (trimmed.startsWith('mailto:')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // fall through
  }
  return fallback;
}

function cleanSiteUrl(siteUrl?: string): string {
  const raw = (siteUrl || 'https://snaporder.app').trim().replace(/\/+$/, '');
  return safeEmailUrl(raw, 'https://snaporder.app').replace(/\/+$/, '');
}

function formatInrPlain(amount: number): string {
  return `₹${Math.round(Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN')}`;
}

function renderEmailShell(params: {
  preheader: string;
  badgeText?: string;
  badgeTone?: 'orange' | 'green' | 'slate';
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  options?: EmailBrandOptions;
}): string {
  const site = cleanSiteUrl(params.options?.siteUrl);
  const logoUrl = safeEmailUrl(
    params.options?.logoUrl || `${site}/brand/snaporder-mark-white.png`,
    `${site}/brand/snaporder-mark-white.png`
  );
  const supportEmail = escapeHtml(params.options?.supportEmail || 'support@snaporder.app');
  const isEssential = Boolean(params.options?.isEssential);
  const unsubscribeRaw = params.options?.unsubscribeUrl || '{{unsubscribe_url}}';
  const unsubscribeHref = safeEmailUrl(unsubscribeRaw, `${site}/unsubscribe`);

  const badgeBg =
    params.badgeTone === 'green'
      ? '#ECFDF5'
      : params.badgeTone === 'slate'
        ? '#F3F4F6'
        : '#FFF5EB';
  const badgeColor =
    params.badgeTone === 'green'
      ? '#0C831F'
      : params.badgeTone === 'slate'
        ? '#374151'
        : '#C2410C';
  const badgeBorder =
    params.badgeTone === 'green'
      ? '#A7F3D0'
      : params.badgeTone === 'slate'
        ? '#E5E7EB'
        : '#FED7AA';

  const badgeBlock = params.badgeText
    ? `<span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${badgeBg};color:${badgeColor};border:1px solid ${badgeBorder};font-size:12px;font-weight:700;letter-spacing:0.02em;margin-bottom:12px;">${escapeHtml(params.badgeText)}</span>`
    : '';

  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px;">
          <tr>
            <td align="center" bgcolor="#FF6B00" style="border-radius:999px;">
              <a href="${escapeHtml(safeEmailUrl(params.ctaUrl, site))}" target="_blank" rel="noopener noreferrer"
                style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;font-family:'Manrope',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                ${escapeHtml(params.ctaLabel)}
              </a>
            </td>
          </tr>
        </table>`
      : '';

  const unsubscribeLine = isEssential
    ? `<p style="margin:8px 0 0;font-size:11px;color:#9CA3AF;">This is an essential account or transactional email from SnapOrder.</p>`
    : `<p style="margin:10px 0 0;font-size:11px;color:#6B7280;">Don&apos;t want these updates or offers? <a href="${escapeHtml(unsubscribeHref)}" style="color:#FF6B00;font-weight:600;text-decoration:underline;">Unsubscribe anytime</a></p>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background:#F9FAFB;font-family:'Manrope',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(params.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F9FAFB;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:20px;overflow:hidden;box-shadow:0 4px 16px rgba(17,24,39,0.05);">
          <tr>
            <td style="background:#FF6B00;padding:20px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="background:#FFFFFF;border-radius:10px;padding:4px;line-height:0;">
                          <img src="${escapeHtml(logoUrl)}" width="30" height="30" alt="SnapOrder" style="display:block;border:0;outline:none;border-radius:6px;" />
                        </td>
                        <td style="padding-left:10px;font-size:20px;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em;">
                          SnapOrder
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle" style="font-size:11px;font-weight:600;color:#FFF5EB;letter-spacing:0.04em;text-transform:uppercase;">
                    Zero-Commission QR Commerce
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:32px 28px 24px;">
              ${badgeBlock}
              <h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:800;color:#111827;letter-spacing:-0.02em;">
                ${escapeHtml(params.title)}
              </h1>
              ${params.bodyHtml}
              ${ctaBlock}
            </td>
          </tr>

          <tr>
            <td style="background:#FFF5EB;border-top:1px solid #FED7AA;padding:20px 28px;text-align:center;">
              <p style="margin:0 0 8px;font-size:12px;color:#4B5563;">
                Questions? Contact <a href="mailto:${supportEmail}" style="color:#111827;font-weight:700;text-decoration:none;">${supportEmail}</a>
              </p>
              <p style="margin:0;font-size:11px;color:#6B7280;line-height:1.6;">
                <a href="${escapeHtml(`${site}/privacy`)}" style="color:#4B5563;text-decoration:none;">Privacy Policy</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(`${site}/terms`)}" style="color:#4B5563;text-decoration:none;">Terms</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(`${site}/refund-policy`)}" style="color:#4B5563;text-decoration:none;">Refund Policy</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(`${site}/contact`)}" style="color:#4B5563;text-decoration:none;">Contact</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(`${site}/delete-data`)}" style="color:#4B5563;text-decoration:none;">Delete Data</a>
              </p>
              ${unsubscribeLine}
              <p style="margin:10px 0 0;font-size:11px;color:#9CA3AF;">&copy; 2026 SnapOrder &middot; Built for local Indian shops &amp; restaurants</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* 1. Password Reset Email */
export function buildPasswordResetEmail(
  data: { recipientName?: string; resetUrl: string; expiresInMinutes?: number },
  options?: EmailBrandOptions
): RenderedEmail {
  const name = data.recipientName?.trim() || 'there';
  const mins = data.expiresInMinutes ?? 60;
  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4B5563;">
      Hi ${escapeHtml(name)}, we received a request to reset your SnapOrder account password. Click the button below to choose a new password.
    </p>
    <div style="background:#FFF5EB;border:1px solid #FED7AA;border-radius:12px;padding:14px 16px;margin:16px 0;font-size:13px;color:#9A3412;">
      <strong>Security note:</strong> This link expires in ${escapeHtml(mins)} minutes. If you didn&apos;t request a password reset, you can safely ignore this email.
    </div>
  `;
  return {
    subject: 'Reset your SnapOrder password',
    html: renderEmailShell({
      preheader: 'Use this secure link to reset your SnapOrder password.',
      badgeText: 'Account Security',
      badgeTone: 'orange',
      title: 'Reset your password',
      bodyHtml,
      ctaLabel: 'Set New Password →',
      ctaUrl: data.resetUrl,
      options: { ...options, isEssential: true },
    }),
    text: `Hi ${name},\n\nReset your SnapOrder password using this link (expires in ${mins} minutes):\n${data.resetUrl}\n\nIf you did not request this, ignore this email.`,
  };
}

/* 2. Order Placed Confirmation Email */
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
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const rows = data.items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:#111827;">
          ${escapeHtml(item.name)}${item.unit ? ` <span style="color:#6B7280;font-size:12px;">(${escapeHtml(item.unit)})</span>` : ''}
        </td>
        <td align="center" style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:#4B5563;">&times;${escapeHtml(item.quantity)}</td>
        <td align="right" style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;font-weight:700;color:#111827;">${escapeHtml(formatInrPlain(item.price * item.quantity))}</td>
      </tr>`
    )
    .join('');

  const paymentBadge =
    data.paymentMethod === 'upi'
      ? data.paymentStatusLabel || 'Direct UPI · Pending Verification'
      : 'Cash on Delivery';

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B5563;">
      Hi ${escapeHtml(data.customerName)}, your order with <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> has been received!
    </p>
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:14px;padding:16px;margin-bottom:18px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="font-size:12px;color:#6B7280;">Order ID</td>
          <td align="right" style="font-size:13px;font-weight:800;color:#111827;font-family:'JetBrains Mono',monospace;">#${escapeHtml(data.orderCode)}</td>
        </tr>
        <tr>
          <td style="padding-top:8px;font-size:12px;color:#6B7280;">Payment Status</td>
          <td align="right" style="padding-top:8px;">
            <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#ECFDF5;color:#0C831F;border:1px solid #A7F3D0;font-size:11px;font-weight:700;">${escapeHtml(paymentBadge)}</span>
          </td>
        </tr>
        <tr>
          <td style="padding-top:8px;font-size:12px;color:#6B7280;vertical-align:top;">Delivery / Mode</td>
          <td align="right" style="padding-top:8px;font-size:12px;color:#111827;max-width:260px;">${escapeHtml(data.deliveryAddress)}</td>
        </tr>
      </table>
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
      <thead>
        <tr>
          <th align="left" style="padding-bottom:6px;border-bottom:2px solid #E5E7EB;font-size:11px;text-transform:uppercase;color:#6B7280;">Item</th>
          <th align="center" style="padding-bottom:6px;border-bottom:2px solid #E5E7EB;font-size:11px;text-transform:uppercase;color:#6B7280;">Qty</th>
          <th align="right" style="padding-bottom:6px;border-bottom:2px solid #E5E7EB;font-size:11px;text-transform:uppercase;color:#6B7280;">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">
      <tr><td style="padding:3px 0;color:#4B5563;">Subtotal</td><td align="right">${escapeHtml(formatInrPlain(data.subtotal))}</td></tr>
      ${data.deliveryFee > 0 ? `<tr><td style="padding:3px 0;color:#4B5563;">Delivery Fee</td><td align="right">${escapeHtml(formatInrPlain(data.deliveryFee))}</td></tr>` : ''}
      ${data.discount > 0 ? `<tr><td style="padding:3px 0;color:#0C831F;">Discount</td><td align="right" style="color:#0C831F;">-${escapeHtml(formatInrPlain(data.discount))}</td></tr>` : ''}
      <tr><td style="padding:10px 0 0;border-top:2px solid #111827;font-size:15px;font-weight:800;color:#111827;">Total Payable</td><td align="right" style="padding:10px 0 0;border-top:2px solid #111827;font-size:16px;font-weight:800;color:#FF6B00;">${escapeHtml(formatInrPlain(data.totalAmount))}</td></tr>
    </table>
    <p style="margin:18px 0 0;font-size:13px;color:#4B5563;">
      Need quick help with your order? <a href="${escapeHtml(safeEmailUrl(data.whatsappUrl))}" style="color:#0C831F;font-weight:700;text-decoration:none;">Chat with ${escapeHtml(data.shopName)} on WhatsApp →</a>
    </p>
  `;

  return {
    subject: `Order #${data.orderCode} confirmed with ${data.shopName}`,
    html: renderEmailShell({
      preheader: `Order #${data.orderCode} totaling ${formatInrPlain(data.totalAmount)} received by ${data.shopName}.`,
      badgeText: 'Order Confirmed',
      badgeTone: 'green',
      title: `Order #${data.orderCode} placed`,
      bodyHtml,
      ctaLabel: `View ${data.shopName}`,
      ctaUrl: data.storeUrl,
      options,
    }),
    text: `Order #${data.orderCode} placed with ${data.shopName}\nTotal: ${formatInrPlain(data.totalAmount)} (${paymentBadge})\nAddress/Mode: ${data.deliveryAddress}\nWhatsApp: ${data.whatsappUrl}`,
  };
}

/* 3. Order Delivered Email */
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
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B5563;">
      Hi ${escapeHtml(data.customerName)}, your order <strong style="color:#111827;">#${escapeHtml(data.orderCode)}</strong> from <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> has been delivered! Thank you for supporting a local business.
    </p>
    <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:14px;padding:16px;font-size:13px;color:#065F46;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td>Delivered At</td><td align="right" style="font-weight:700;">${escapeHtml(data.deliveredAt)}</td></tr>
        <tr><td style="padding-top:6px;">Order Total</td><td align="right" style="padding-top:6px;font-weight:800;">${escapeHtml(formatInrPlain(data.totalAmount))}</td></tr>
      </table>
    </div>
  `;
  return {
    subject: `Order #${data.orderCode} delivered — Thank you!`,
    html: renderEmailShell({
      preheader: `Your order #${data.orderCode} from ${data.shopName} has been delivered.`,
      badgeText: 'Delivered',
      badgeTone: 'green',
      title: 'Order delivered — thank you!',
      bodyHtml,
      ctaLabel: `Reorder from ${data.shopName} →`,
      ctaUrl: data.reorderUrl,
      options,
    }),
    text: `Hi ${data.customerName}, order #${data.orderCode} (${formatInrPlain(data.totalAmount)}) from ${data.shopName} was delivered on ${data.deliveredAt}. Reorder anytime: ${data.reorderUrl}`,
  };
}

/* 4. Order Bill / Invoice Email */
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
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const itemRows = data.items
    .map(
      (i) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #E5E7EB;font-size:13px;">${escapeHtml(i.name)}</td>
        <td align="center" style="padding:8px 0;border-bottom:1px solid #E5E7EB;font-size:13px;">${escapeHtml(i.quantity)}</td>
        <td align="right" style="padding:8px 0;border-bottom:1px solid #E5E7EB;font-size:13px;">${escapeHtml(formatInrPlain(i.price))}</td>
        <td align="right" style="padding:8px 0;border-bottom:1px solid #E5E7EB;font-size:13px;font-weight:700;">${escapeHtml(formatInrPlain(i.price * i.quantity))}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div style="border:1px solid #E5E7EB;border-radius:14px;padding:18px;background:#FFFFFF;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
        <tr>
          <td valign="top">
            <div style="font-size:15px;font-weight:800;color:#111827;">${escapeHtml(data.shopName)}</div>
            <div style="font-size:12px;color:#6B7280;margin-top:2px;">${escapeHtml(data.shopAddress)}</div>
          </td>
          <td align="right" valign="top" style="font-size:12px;color:#4B5563;">
            <div><strong>Invoice:</strong> ${escapeHtml(data.invoiceNumber)}</div>
            <div><strong>Order:</strong> #${escapeHtml(data.orderCode)}</div>
            <div><strong>Date:</strong> ${escapeHtml(data.issuedAt)}</div>
          </td>
        </tr>
      </table>
      <div style="background:#F9FAFB;border-radius:10px;padding:10px 12px;font-size:12px;color:#4B5563;margin-bottom:14px;">
        <strong style="color:#111827;">Billed To:</strong> ${escapeHtml(data.customerName)} (${escapeHtml(data.customerPhone)})
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <thead>
          <tr>
            <th align="left" style="padding-bottom:6px;border-bottom:2px solid #111827;font-size:11px;text-transform:uppercase;">Item</th>
            <th align="center" style="padding-bottom:6px;border-bottom:2px solid #111827;font-size:11px;text-transform:uppercase;">Qty</th>
            <th align="right" style="padding-bottom:6px;border-bottom:2px solid #111827;font-size:11px;text-transform:uppercase;">Rate</th>
            <th align="right" style="padding-bottom:6px;border-bottom:2px solid #111827;font-size:11px;text-transform:uppercase;">Total</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;font-size:13px;">
        <tr><td style="padding:3px 0;color:#4B5563;">Subtotal</td><td align="right">${escapeHtml(formatInrPlain(data.subtotal))}</td></tr>
        <tr><td style="padding:3px 0;color:#4B5563;">Delivery Fee</td><td align="right">${escapeHtml(formatInrPlain(data.deliveryFee))}</td></tr>
        ${data.discount > 0 ? `<tr><td style="padding:3px 0;color:#0C831F;">Discount</td><td align="right" style="color:#0C831F;">-${escapeHtml(formatInrPlain(data.discount))}</td></tr>` : ''}
        <tr><td style="padding:10px 0 0;border-top:2px solid #111827;font-size:15px;font-weight:800;">Grand Total</td><td align="right" style="padding:10px 0 0;border-top:2px solid #111827;font-size:16px;font-weight:800;color:#0C831F;">${escapeHtml(formatInrPlain(data.totalAmount))}</td></tr>
      </table>
      <div style="margin-top:12px;padding-top:10px;border-top:1px dashed #D1D5DB;font-size:12px;color:#4B5563;">
        <strong>Payment Method:</strong> ${data.paymentMethod === 'upi' ? 'Direct UPI' : 'Cash on Delivery'}
        ${data.utrNumber ? `&nbsp;&middot;&nbsp;<strong>UTR:</strong> <span style="font-family:monospace;">${escapeHtml(data.utrNumber)}</span>` : ''}
      </div>
    </div>
  `;

  return {
    subject: `Invoice ${data.invoiceNumber} — ${data.shopName}`,
    html: renderEmailShell({
      preheader: `Receipt ${data.invoiceNumber} for ${formatInrPlain(data.totalAmount)} from ${data.shopName}.`,
      badgeText: 'Order Invoice',
      badgeTone: 'slate',
      title: `Receipt ${data.invoiceNumber}`,
      bodyHtml,
      options: { ...options, isEssential: true },
    }),
    text: `Invoice ${data.invoiceNumber} (${data.shopName})\nOrder: #${data.orderCode}\nTotal: ${formatInrPlain(data.totalAmount)}\nPayment: ${data.paymentMethod.toUpperCase()}${data.utrNumber ? ` UTR: ${data.utrNumber}` : ''}`,
  };
}

/* 5. Shop Onboarding Welcome Email */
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
  },
  options?: EmailBrandOptions
): RenderedEmail {
  const safeStoreUrl = safeEmailUrl(data.storefrontUrl);
  const safeLoginUrl = safeEmailUrl(data.ownerLoginUrl);
  const hasSummary = Boolean(data.category || data.registeredAddress || data.mobileNumber);
  const summaryHtml = hasSummary
    ? `<div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:14px;padding:16px;margin-bottom:16px;font-size:13px;">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#6B7280;margin-bottom:10px;">Store Summary</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr><td style="color:#6B7280;padding:3px 0;vertical-align:top;width:130px;">Store Name</td><td style="color:#111827;font-weight:700;padding:3px 0;">${escapeHtml(data.shopName)}</td></tr>
          ${data.category ? `<tr><td style="color:#6B7280;padding:3px 0;vertical-align:top;">Category</td><td style="color:#111827;font-weight:600;padding:3px 0;">${escapeHtml(data.category)}</td></tr>` : ''}
          ${data.registeredAddress ? `<tr><td style="color:#6B7280;padding:3px 0;vertical-align:top;">Address</td><td style="color:#111827;padding:3px 0;line-height:1.45;">${escapeHtml(data.registeredAddress)}</td></tr>` : ''}
          ${data.mobileNumber ? `<tr><td style="color:#6B7280;padding:3px 0;vertical-align:top;">Mobile / WhatsApp</td><td style="color:#111827;font-weight:600;font-family:'JetBrains Mono',monospace;font-size:12px;padding:3px 0;">${escapeHtml(data.mobileNumber)}</td></tr>` : ''}
        </table>
      </div>`
    : '';

  const credentialsHtml =
    data.ownerEmail || data.tempPassword
      ? `<div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:14px;padding:16px;margin-bottom:18px;font-size:13px;">
          <div style="font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#065F46;margin-bottom:10px;">Owner Login Credentials</div>
          <div style="margin-bottom:8px;"><strong style="color:#111827;">Login URL:</strong><br /><a href="${escapeHtml(safeLoginUrl)}" style="color:#0C831F;font-weight:700;text-decoration:none;word-break:break-all;">${escapeHtml(data.ownerLoginUrl)}</a></div>
          ${data.ownerEmail ? `<div style="margin-bottom:8px;"><strong style="color:#111827;">Email / Username:</strong><br /><span style="font-family:'JetBrains Mono',monospace;font-size:12px;color:#111827;">${escapeHtml(data.ownerEmail)}</span></div>` : ''}
          ${data.tempPassword ? `<div style="margin-bottom:10px;"><strong style="color:#111827;">Temporary Password:</strong><br /><span style="display:inline-block;margin-top:3px;padding:6px 10px;border-radius:8px;background:#FFFFFF;border:1px solid #A7F3D0;font-family:'JetBrains Mono',monospace;font-size:14px;font-weight:800;color:#111827;letter-spacing:0.04em;">${escapeHtml(data.tempPassword)}</span></div>` : ''}
          <p style="margin:0;padding-top:8px;border-top:1px dashed #6EE7B7;font-size:12px;line-height:1.5;color:#065F46;">
            <strong>Security note:</strong> For your security, you will be asked to set a new password immediately after your first login.
          </p>
        </div>`
      : `<div style="background:#FFF5EB;border:1px solid #FED7AA;border-radius:14px;padding:16px;margin-bottom:18px;font-size:13px;">
          <div style="margin-bottom:8px;"><strong>Live Storefront URL:</strong><br /><a href="${escapeHtml(safeStoreUrl)}" style="color:#FF6B00;font-weight:700;text-decoration:none;">${escapeHtml(data.storefrontUrl)}</a></div>
          <div><strong>Owner Login URL:</strong><br /><a href="${escapeHtml(safeLoginUrl)}" style="color:#111827;font-weight:700;text-decoration:none;">${escapeHtml(data.ownerLoginUrl)}</a></div>
        </div>`;

  const liveStoreButtonHtml = `
    <div style="margin-bottom:18px;">
      <a href="${escapeHtml(safeStoreUrl)}" target="_blank" rel="noopener noreferrer"
        style="display:inline-block;padding:10px 20px;border-radius:999px;background:#0C831F;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;">
        View Live Store →
      </a>
      <span style="display:inline-block;margin-left:10px;font-size:12px;color:#4B5563;font-family:'JetBrains Mono',monospace;word-break:break-all;">${escapeHtml(data.storefrontUrl)}</span>
    </div>
  `;

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B5563;">
      Hi ${escapeHtml(data.ownerName)}, welcome to SnapOrder! Your online store <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> is now ready to accept direct zero-commission orders.
    </p>
    ${summaryHtml}
    ${liveStoreButtonHtml}
    ${credentialsHtml}
    <h2 style="margin:0 0 10px;font-size:15px;font-weight:800;color:#111827;">Quick 3-step setup</h2>
    <ol style="margin:0;padding-left:20px;font-size:13px;line-height:1.75;color:#4B5563;">
      <li>Log in with your credentials and update your password right away.</li>
      <li>Upload your logo, add products or menu items, and verify your direct UPI ID in Settings.</li>
      <li>Download your Store or Table QR Standee from <strong>QR Studio</strong> and start accepting zero-commission orders.</li>
    </ol>
  `;

  const textLines = [
    `Welcome ${data.ownerName}!`,
    `Your store ${data.shopName} is live on SnapOrder.`,
    data.category ? `Category: ${data.category}` : '',
    data.registeredAddress ? `Address: ${data.registeredAddress}` : '',
    data.mobileNumber ? `Mobile / WhatsApp: ${data.mobileNumber}` : '',
    '',
    `Live Store URL: ${data.storefrontUrl}`,
    `Owner Login URL: ${data.ownerLoginUrl}`,
    data.ownerEmail ? `Email / Username: ${data.ownerEmail}` : '',
    data.tempPassword ? `Temporary Password: ${data.tempPassword}` : '',
    data.tempPassword
      ? 'For your security, you will be asked to set a new password immediately after your first login.'
      : '',
    '',
    'Quick 3-step setup:',
    '1. Log in and update your password.',
    '2. Upload your logo, add products/menu items, and configure your direct UPI ID.',
    '3. Download your Store or Table QR Standee from QR Studio.',
    '',
    `Support: ${data.supportEmail || options?.supportEmail || 'snaporder.support@gmail.com'}`,
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

  return {
    subject: `Welcome to SnapOrder — ${data.shopName} is live!`,
    html: renderEmailShell({
      preheader: `Your SnapOrder store ${data.shopName} is live. Sign in with your onboarding credentials to get started.`,
      badgeText: 'Store Created',
      badgeTone: 'green',
      title: `${data.shopName} is live on SnapOrder`,
      bodyHtml,
      ctaLabel: 'Open Owner Login →',
      ctaUrl: data.ownerLoginUrl,
      options: {
        ...options,
        supportEmail: data.supportEmail || options?.supportEmail || 'snaporder.support@gmail.com',
        isEssential: true,
      },
    }),
    text: textLines.join('\n'),
  };
}

/* 6. Subscription Renewal / Payment Receipt Email */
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
  const title = data.isReminder
    ? `Subscription renewal reminder`
    : `Subscription payment received`;
  const badge = data.isReminder ? 'Renewal Reminder' : 'Payment Verified';
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B5563;">
      Hi ${escapeHtml(data.ownerName)}, ${
        data.isReminder
          ? `your <strong style="color:#111827;">${escapeHtml(data.planName)}</strong> plan for <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> is coming up for renewal.`
          : `thank you for renewing <strong style="color:#111827;">${escapeHtml(data.planName)}</strong> for <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong>.`
      }
    </p>
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:14px;padding:16px;font-size:13px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td style="color:#6B7280;">Plan</td><td align="right" style="font-weight:700;color:#111827;">${escapeHtml(data.planName)}</td></tr>
        <tr><td style="padding-top:6px;color:#6B7280;">Amount</td><td align="right" style="padding-top:6px;font-weight:800;color:#0C831F;">${escapeHtml(formatInrPlain(data.amountInr))}</td></tr>
        <tr><td style="padding-top:6px;color:#6B7280;">Validity</td><td align="right" style="padding-top:6px;color:#111827;">${escapeHtml(data.periodStart)} – ${escapeHtml(data.periodEnd)}</td></tr>
        ${data.paymentId ? `<tr><td style="padding-top:6px;color:#6B7280;">Razorpay ID</td><td align="right" style="padding-top:6px;font-family:'JetBrains Mono',monospace;font-size:12px;">${escapeHtml(data.paymentId)}</td></tr>` : ''}
      </table>
    </div>
  `;

  return {
    subject: data.isReminder
      ? `Renewal reminder: ${data.shopName} (${data.planName})`
      : `Payment receipt: ${data.shopName} (${formatInrPlain(data.amountInr)})`,
    html: renderEmailShell({
      preheader: `${data.planName} billing update for ${data.shopName}.`,
      badgeText: badge,
      badgeTone: data.isReminder ? 'orange' : 'green',
      title,
      bodyHtml,
      ctaLabel: data.isReminder ? 'Renew Plan →' : 'View Subscription',
      ctaUrl: data.manageUrl,
      options: { ...options, isEssential: !data.isReminder },
    }),
    text: `${title} for ${data.shopName}\nPlan: ${data.planName}\nAmount: ${formatInrPlain(data.amountInr)}\nPeriod: ${data.periodStart} to ${data.periodEnd}${data.paymentId ? `\nPayment ID: ${data.paymentId}` : ''}`,
  };
}

/* 7. Store Email Updated Confirmation (Sent to NEW Email) */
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
  const safeLoginUrl = safeEmailUrl(data.ownerLoginUrl);
  const supportEmail = data.supportEmail || options?.supportEmail || 'snaporder.support@gmail.com';
  const tempBlock = data.tempPassword
    ? `<div style="margin-top:10px;padding-top:10px;border-top:1px dashed #6EE7B7;">
        <strong style="color:#111827;">New Temporary Password:</strong><br />
        <span style="display:inline-block;margin-top:4px;padding:6px 10px;border-radius:8px;background:#FFFFFF;border:1px solid #A7F3D0;font-family:'JetBrains Mono',monospace;font-size:14px;font-weight:800;color:#111827;">${escapeHtml(data.tempPassword)}</span>
        <p style="margin:6px 0 0;font-size:12px;color:#065F46;">For your security, you will be asked to set a new password immediately after your next login.</p>
      </div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B5563;">
      Your SnapOrder login email for <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> (<span style="font-family:'JetBrains Mono',monospace;">/${escapeHtml(data.shopSlug)}</span>) has been updated by the SnapOrder Admin team.
    </p>
    <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:14px;padding:16px;margin-bottom:16px;font-size:13px;">
      <div style="margin-bottom:8px;"><strong style="color:#111827;">New Login Email:</strong><br /><span style="font-family:'JetBrains Mono',monospace;color:#065F46;font-weight:700;">${escapeHtml(data.newEmail)}</span></div>
      <div><strong style="color:#111827;">Owner Login URL:</strong><br /><a href="${escapeHtml(safeLoginUrl)}" style="color:#0C831F;font-weight:700;text-decoration:none;word-break:break-all;">${escapeHtml(data.ownerLoginUrl)}</a></div>
      ${tempBlock}
    </div>
    ${data.reason ? `<p style="margin:0;font-size:12px;color:#6B7280;"><strong>Note:</strong> ${escapeHtml(data.reason)}</p>` : ''}
  `;

  return {
    subject: `Login email updated — ${data.shopName} (SnapOrder)`,
    html: renderEmailShell({
      preheader: `Your SnapOrder login email for ${data.shopName} is now ${data.newEmail}.`,
      badgeText: 'Email Updated',
      badgeTone: 'green',
      title: 'Your SnapOrder login email is updated',
      bodyHtml,
      ctaLabel: 'Open Owner Login →',
      ctaUrl: data.ownerLoginUrl,
      options: { ...options, supportEmail, isEssential: true },
    }),
    text: [
      `Your SnapOrder login email for ${data.shopName} (/${data.shopSlug}) has been updated.`,
      `New Email: ${data.newEmail}`,
      `Login URL: ${data.ownerLoginUrl}`,
      data.tempPassword ? `Temporary Password: ${data.tempPassword}` : '',
      data.tempPassword
        ? 'You will be asked to set a new password immediately after your next login.'
        : '',
      data.reason ? `Reason: ${data.reason}` : '',
      `Support: ${supportEmail}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

/* 8. Store Email Changed Security Alert (Sent to OLD Email) */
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
  const supportEmail = data.supportEmail || options?.supportEmail || 'snaporder.support@gmail.com';
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B5563;">
      This is a security alert to inform you that the registered owner login email for <strong style="color:#111827;">${escapeHtml(data.shopName)}</strong> (<span style="font-family:'JetBrains Mono',monospace;">/${escapeHtml(data.shopSlug)}</span>) has been changed by SnapOrder Admin.
    </p>
    <div style="background:#FFF5EB;border:1px solid #FED7AA;border-radius:14px;padding:16px;margin-bottom:16px;font-size:13px;">
      <div style="margin-bottom:6px;"><strong>Previous Email:</strong> <span style="font-family:'JetBrains Mono',monospace;">${escapeHtml(data.oldEmail)}</span></div>
      <div><strong>Updated To:</strong> <span style="font-family:'JetBrains Mono',monospace;font-weight:700;color:#C2410C;">${escapeHtml(data.newEmail)}</span></div>
      ${data.reason ? `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #FDBA74;font-size:12px;color:#7C2D12;"><strong>Admin Note:</strong> ${escapeHtml(data.reason)}</div>` : ''}
    </div>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#4B5563;">
      If you requested this change, no further action is needed. <strong style="color:#111827;">If you did NOT request this change</strong>, please contact our support team immediately at <a href="mailto:${escapeHtml(supportEmail)}" style="color:#FF6B00;font-weight:700;text-decoration:none;">${escapeHtml(supportEmail)}</a>.
    </p>
  `;

  return {
    subject: `Security Alert: Login email changed for ${data.shopName}`,
    html: renderEmailShell({
      preheader: `Security notice: ${data.shopName}'s SnapOrder email was updated to ${data.newEmail}.`,
      badgeText: 'Security Alert',
      badgeTone: 'orange',
      title: 'Store owner email was changed',
      bodyHtml,
      ctaLabel: 'Contact Support',
      ctaUrl: `mailto:${supportEmail}`,
      options: { ...options, supportEmail, isEssential: true },
    }),
    text: [
      `Security Alert: The SnapOrder owner email for ${data.shopName} (/${data.shopSlug}) was updated by Admin.`,
      `Previous Email: ${data.oldEmail}`,
      `New Email: ${data.newEmail}`,
      data.reason ? `Reason: ${data.reason}` : '',
      `If you did NOT request this change, contact ${supportEmail} immediately.`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
