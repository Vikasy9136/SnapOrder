import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDeletionRequestCode, isValidContactIdentifier } from '../services/complianceService';
import { RESERVED_SLUGS } from './commerce';
import {
  buildAccountInviteEmail,
  buildEmailVerificationEmail,
  buildOrderDeliveredEmail,
  buildOrderInvoiceEmail,
  buildOrderPlacedEmail,
  buildOrderStatusUpdateEmail,
  buildPasswordResetEmail,
  buildShopOnboardingEmail,
  buildSubscriptionReceiptEmail,
  escapeHtml,
  safeEmailUrl,
} from './emailTemplates';

test('escapeHtml and safeEmailUrl neutralize XSS and unsafe URL schemes', () => {
  assert.equal(
    escapeHtml('<script>alert("x")</script>'),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
  );
  assert.equal(safeEmailUrl('javascript:alert(1)', 'https://duklo.in'), 'https://duklo.in');
  assert.equal(safeEmailUrl('{{ .ConfirmationURL }}'), '{{ .ConfirmationURL }}');
  assert.equal(safeEmailUrl('{{unsubscribe_url}}'), '{{unsubscribe_url}}');
});

test('all corporate Duklo email templates render clean table-safe HTML with fallback links and escaping', () => {
  const invite = buildAccountInviteEmail(
    {
      recipientName: 'Amit Verma',
      role: 'Sales Partner',
      email: 'amit@duklo.in',
      actionUrl: 'https://duklo.in/sales?invite=abc',
    },
    { supportEmail: 'support@duklo.in', supportPhone: '+91 98765 43210' }
  );
  assert.match(invite.html, /#f3f4f6/);
  assert.match(invite.html, /max-width:560px/);
  assert.match(invite.html, /Set Password &amp; Get Started/);
  assert.match(invite.html, /https:\/\/duklo\.in\/sales\?invite=abc/);
  assert.match(invite.html, /\+91 98765 43210/);
  assert.match(invite.html, /\/brand\/logo-full\.png/);
  assert.match(invite.html, /#0C831F/);
  assert.match(invite.html, /Duklo &mdash; Smart QR Ordering for Every Shop &amp; Restaurant/);
  assert.match(invite.html, /&copy; 2026 Duklo\. All rights reserved\./);

  const verify = buildEmailVerificationEmail({
    recipientName: 'Priya',
    verificationUrl: 'https://duklo.in/auth/confirm?token=xyz',
    email: 'priya@duklo.in',
  });
  assert.match(verify.html, /Confirm Email Address/);
  assert.match(verify.html, /https:\/\/duklo\.in\/auth\/confirm\?token=xyz/);

  const reset = buildPasswordResetEmail({
    recipientName: 'Vikash',
    resetUrl: 'https://duklo.in/auth?mode=reset',
  });
  assert.match(reset.html, /#0C831F/);
  assert.match(reset.html, /#FF6B00/);
  assert.match(reset.html, /Reset Password/);
  assert.match(reset.html, /safely ignore this email/);

  const order = buildOrderPlacedEmail({
    orderCode: 'DK-1001',
    shopName: 'Sharma <Kirana>',
    customerName: 'Ananya',
    orderDate: '29 Dec 2026',
    orderType: 'dine_in',
    tableNumber: '4',
    promoCode: 'SAVE50',
    items: [{ name: 'Rice <b>5kg</b>', quantity: 1, price: 390 }],
    subtotal: 390,
    deliveryFee: 0,
    discount: 50,
    totalAmount: 340,
    paymentMethod: 'upi',
    deliveryAddress: 'Table 4',
    whatsappUrl: 'https://wa.me/919876543210',
    storeUrl: 'https://duklo.in/sharma-kirana',
    trackOrderUrl: 'https://duklo.in/orders?code=DK-1001',
  });
  assert.match(order.html, /Sharma &lt;Kirana&gt;/);
  assert.doesNotMatch(order.html, /<b>5kg<\/b>/);
  assert.match(order.html, /Dine-in/);
  assert.match(order.html, /Table 4/);
  assert.match(order.html, /SAVE50/);
  assert.match(order.html, /₹340/);
  assert.match(order.html, /Track Your Order/);
  assert.match(order.html, /\{\{unsubscribe_url\}\}/);

  const statusUpdate = buildOrderStatusUpdateEmail({
    orderCode: 'DK-1001',
    shopName: 'Sharma Kirana',
    customerName: 'Ananya',
    statusLabel: 'Out for delivery',
    statusMessage: 'Your order is on the way.',
    orderType: 'home_delivery',
    deliveryAddress: '12 MG Road',
    totalAmount: 340,
    trackOrderUrl: 'https://duklo.in/orders?code=DK-1001',
  });
  assert.match(statusUpdate.html, /Out for delivery/);
  assert.match(statusUpdate.html, /Track Your Order/);

  const delivered = buildOrderDeliveredEmail({
    orderCode: 'DK-1001',
    shopName: 'Sharma Kirana',
    customerName: 'Ananya',
    deliveredAt: '29 Dec 2026',
    totalAmount: 340,
    reorderUrl: 'https://duklo.in/sharma-kirana',
  });
  assert.match(delivered.html, /Order #DK-1001 delivered/);

  const invoice = buildOrderInvoiceEmail({
    invoiceNumber: 'INV-1001',
    orderCode: 'DK-1001',
    shopName: 'Sharma Kirana',
    shopAddress: 'Bengaluru',
    customerName: 'Ananya',
    customerPhone: '9876543210',
    issuedAt: '29 Dec 2026',
    items: [{ name: 'Milk', quantity: 2, price: 30 }],
    subtotal: 60,
    deliveryFee: 20,
    discount: 0,
    totalAmount: 80,
    paymentMethod: 'upi',
    utrNumber: '123456789012',
  });
  assert.match(invoice.html, /INV-1001/);
  assert.match(invoice.html, /123456789012/);

  const onboarding = buildShopOnboardingEmail({
    ownerName: 'Rajesh',
    shopName: 'Sharma Kirana',
    category: 'Retail Shop',
    registeredAddress: '12 MG Road, <Indiranagar>, Bengaluru 560038',
    mobileNumber: '+91 98765 43210',
    ownerEmail: 'rajesh@sharmakirana.in',
    tempPassword: 'Snap@Ab12<Cd>',
    storefrontUrl: 'https://duklo.in/sharma-kirana',
    ownerLoginUrl: 'https://duklo.in/sharma-kirana/login',
  });
  assert.match(onboarding.html, /Store Summary/);
  assert.match(onboarding.html, /Owner Login Credentials/);
  assert.match(onboarding.html, /Snap@Ab12&lt;Cd&gt;/);
  assert.match(onboarding.html, /&lt;Indiranagar&gt;/);
  assert.match(onboarding.html, /vikashometv91@gmail\.com/);
  assert.match(onboarding.html, /Set Password &amp; Get Started/);

  const receipt = buildSubscriptionReceiptEmail({
    ownerName: 'Rajesh',
    shopName: 'Sharma Kirana',
    planName: 'Pro Monthly',
    amountInr: 499,
    paymentId: 'pay_ABC123',
    periodStart: '01 Dec 2026',
    periodEnd: '31 Dec 2026',
    manageUrl: 'https://duklo.in/sharma-kirana/dashboard?tab=subscription',
  });
  assert.match(receipt.html, /pay_ABC123/);
  assert.match(receipt.html, /₹499/);
});

test('unsubscribe and delete-data are reserved slugs and deletion request validation works', () => {
  assert.ok(RESERVED_SLUGS.includes('unsubscribe'));
  assert.ok(RESERVED_SLUGS.includes('delete-data'));
  assert.match(generateDeletionRequestCode(), /^DEL-[A-Z0-9]{6}$/);
  assert.equal(isValidContactIdentifier('user@example.com'), true);
  assert.equal(isValidContactIdentifier('9876543210'), true);
  assert.equal(isValidContactIdentifier('bad'), false);
});
