import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDeletionRequestCode, isValidContactIdentifier } from '../services/complianceService';
import { RESERVED_SLUGS } from './commerce';
import {
  buildOrderDeliveredEmail,
  buildOrderInvoiceEmail,
  buildOrderPlacedEmail,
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
  assert.equal(safeEmailUrl('javascript:alert(1)', 'https://snaporder.app'), 'https://snaporder.app');
  assert.equal(safeEmailUrl('{{ .ConfirmationURL }}'), '{{ .ConfirmationURL }}');
  assert.equal(safeEmailUrl('{{unsubscribe_url}}'), '{{unsubscribe_url}}');
});

test('all 6 branded email templates render HTML with SnapOrder branding and escaped inputs', () => {
  const reset = buildPasswordResetEmail({
    recipientName: 'Vikash',
    resetUrl: 'https://snaporder.app/auth?mode=reset',
  });
  assert.match(reset.html, /#FF6B00/);
  assert.match(reset.html, /Set New Password/);

  const order = buildOrderPlacedEmail({
    orderCode: 'SO-1001',
    shopName: 'Sharma <Kirana>',
    customerName: 'Ananya',
    items: [{ name: 'Rice <b>5kg</b>', quantity: 1, price: 390 }],
    subtotal: 390,
    deliveryFee: 0,
    discount: 0,
    totalAmount: 390,
    paymentMethod: 'upi',
    deliveryAddress: '12 MG Road',
    whatsappUrl: 'https://wa.me/919876543210',
    storeUrl: 'https://snaporder.app/sharma-kirana',
  });
  assert.match(order.html, /Sharma &lt;Kirana&gt;/);
  assert.doesNotMatch(order.html, /<b>5kg<\/b>/);
  assert.match(order.html, /\{\{unsubscribe_url\}\}/);

  const delivered = buildOrderDeliveredEmail({
    orderCode: 'SO-1001',
    shopName: 'Sharma Kirana',
    customerName: 'Ananya',
    deliveredAt: '23 Dec 2026',
    totalAmount: 390,
    reorderUrl: 'https://snaporder.app/sharma-kirana',
  });
  assert.match(delivered.html, /Reorder from Sharma Kirana/);

  const invoice = buildOrderInvoiceEmail({
    invoiceNumber: 'INV-1001',
    orderCode: 'SO-1001',
    shopName: 'Sharma Kirana',
    shopAddress: 'Bengaluru',
    customerName: 'Ananya',
    customerPhone: '9876543210',
    issuedAt: '23 Dec 2026',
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
    storefrontUrl: 'https://snaporder.app/sharma-kirana',
    ownerLoginUrl: 'https://snaporder.app/sharma-kirana/login',
  });
  assert.match(onboarding.html, /Quick 3-step setup/);
  assert.match(onboarding.html, /Store Summary/);
  assert.match(onboarding.html, /Owner Login Credentials/);
  assert.match(onboarding.html, /Snap@Ab12&lt;Cd&gt;/);
  assert.match(onboarding.html, /&lt;Indiranagar&gt;/);
  assert.match(onboarding.html, /set a new password immediately after your first login/i);
  assert.match(onboarding.html, /snaporder\.support@gmail\.com/);
  assert.match(onboarding.html, /View Live Store/);

  const receipt = buildSubscriptionReceiptEmail({
    ownerName: 'Rajesh',
    shopName: 'Sharma Kirana',
    planName: 'Pro Monthly',
    amountInr: 499,
    paymentId: 'pay_ABC123',
    periodStart: '01 Dec 2026',
    periodEnd: '31 Dec 2026',
    manageUrl: 'https://snaporder.app/sharma-kirana/dashboard?tab=subscription',
  });
  assert.match(receipt.html, /pay_ABC123/);
  assert.match(receipt.html, /#0C831F/);
});

test('unsubscribe and delete-data are reserved slugs and deletion request validation works', () => {
  assert.ok(RESERVED_SLUGS.includes('unsubscribe'));
  assert.ok(RESERVED_SLUGS.includes('delete-data'));
  assert.match(generateDeletionRequestCode(), /^DEL-[A-Z0-9]{6}$/);
  assert.equal(isValidContactIdentifier('user@example.com'), true);
  assert.equal(isValidContactIdentifier('9876543210'), true);
  assert.equal(isValidContactIdentifier('bad'), false);
});
