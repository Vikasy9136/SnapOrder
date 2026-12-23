import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthUser, Shop } from '../types';
import {
  buildGmailComposeUrl,
  buildWelcomeCredentialsText,
  buildWelcomeWhatsAppUrl,
  formatFullShopAddress,
  generateTempPassword,
  getPasswordRuleChecks,
  isValidIndianMobile,
  isValidIndianPincode,
  normalizeIndianMobile,
  validateAdminNewStoreForm,
  validateStrongPassword,
} from './adminOnboarding';

const sampleShop: Shop = {
  id: 'shop-1',
  slug: 'sharma-kirana',
  name: 'Sharma Kirana',
  tagline: 'Daily essentials',
  businessType: 'retail',
  themeColor: '#0C831F',
  phoneWhatsApp: '9876543210',
  ownerEmail: 'sharma@snaporder.app',
  upiId: 'sharma@okaxis',
  address: '12 Main Market, Indiranagar, Bengaluru, 560038',
  isOpen: true,
  status: 'active',
  plan: 'trial',
  tableCount: 0,
  deliverySettings: {
    minOrderAmount: 150,
    freeDeliveryAbove: 500,
    deliveryFeeBelowThreshold: 30,
    homeDeliveryEnabled: true,
    selfPickupEnabled: true,
    dineInEnabled: false,
    estimatedTimeMinutes: 25,
  },
  loyaltySettings: {
    enabled: true,
    pointsPer100: 5,
    pointValueInr: 1,
    minPointsToRedeem: 20,
    maxRedeemPercent: 20,
  },
  createdAt: '2026-01-01T00:00:00.000Z',
};

const sampleUser: AuthUser = {
  id: 'user-1',
  name: 'Rajesh Sharma',
  email: 'sharma@snaporder.app',
  role: 'owner',
  shopSlug: 'sharma-kirana',
  passwordHash: 'abc',
  createdAt: '2026-01-01T00:00:00.000Z',
};

test('generateTempPassword creates strong Snap@ temporary passwords', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const pw = generateTempPassword();
    assert.match(pw, /^Snap@[A-Za-z0-9]{6}$/);
    const checks = getPasswordRuleChecks(pw);
    assert.equal(checks.minLength, true);
    assert.equal(checks.hasUppercase, true);
    assert.equal(checks.hasNumber, true);
    assert.equal(checks.hasSpecial, true);
    seen.add(pw);
  }
  assert.ok(seen.size > 15, 'temporary passwords should be randomized');
});

test('Indian mobile and pincode normalization/validation', () => {
  assert.equal(normalizeIndianMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeIndianMobile('09876543210'), '9876543210');
  assert.equal(isValidIndianMobile('+91 98765 43210'), true);
  assert.equal(isValidIndianMobile('5123456789'), false);
  assert.equal(isValidIndianMobile('12345'), false);

  assert.equal(isValidIndianPincode('560038'), true);
  assert.equal(isValidIndianPincode('012345'), false);
  assert.equal(isValidIndianPincode('5600'), false);

  assert.equal(
    formatFullShopAddress({
      streetAddress: 'Shop 5, Main Road',
      area: 'Koramangala',
      city: 'Bengaluru',
      pincode: '560034',
    }),
    'Shop 5, Main Road, Koramangala, Bengaluru, 560034'
  );
});

test('validateStrongPassword enforces strength, mismatch, and different-from-temp rules', () => {
  const temp = 'Snap@Ab12Cd';
  assert.equal(
    validateStrongPassword({
      currentPassword: temp,
      newPassword: temp,
      confirmPassword: temp,
      requireCurrentPassword: true,
    }).valid,
    false
  );
  assert.equal(
    validateStrongPassword({
      currentPassword: temp,
      newPassword: 'weak',
      confirmPassword: 'weak',
      requireCurrentPassword: true,
    }).valid,
    false
  );
  assert.equal(
    validateStrongPassword({
      currentPassword: temp,
      newPassword: 'NewPassword@2026',
      confirmPassword: 'NewPassword@2027',
      requireCurrentPassword: true,
    }).valid,
    false
  );
  assert.equal(
    validateStrongPassword({
      currentPassword: temp,
      newPassword: 'NewPassword@2026',
      confirmPassword: 'NewPassword@2026',
      requireCurrentPassword: true,
    }).valid,
    true
  );
});

test('validateAdminNewStoreForm enforces all mandatory fields, uniqueness, and reserved slugs', () => {
  const invalid = validateAdminNewStoreForm(
    {
      name: '',
      slug: 'mai-hi-hun',
      businessType: 'retail',
      phoneWhatsApp: '12345',
      upiId: 'badupi',
      streetAddress: '',
      area: '',
      city: '',
      pincode: '000',
      ownerName: '',
      ownerEmail: 'sharma@snaporder.app',
      tempPassword: 'short',
      consentChecked: false,
    },
    [sampleShop],
    [sampleUser]
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.fieldErrors.name);
  assert.ok(invalid.fieldErrors.slug);
  assert.ok(invalid.fieldErrors.phoneWhatsApp);
  assert.ok(invalid.fieldErrors.upiId);
  assert.ok(invalid.fieldErrors.streetAddress);
  assert.ok(invalid.fieldErrors.area);
  assert.ok(invalid.fieldErrors.city);
  assert.ok(invalid.fieldErrors.pincode);
  assert.ok(invalid.fieldErrors.ownerName);
  assert.ok(invalid.fieldErrors.ownerEmail);
  assert.ok(invalid.fieldErrors.tempPassword);
  assert.ok(invalid.fieldErrors.consentChecked);

  const valid = validateAdminNewStoreForm(
    {
      name: 'Gupta Sweets',
      slug: 'gupta-sweets',
      businessType: 'restaurant',
      phoneWhatsApp: '+91 98765 12345',
      upiId: 'gupta@okaxis',
      streetAddress: 'Shop 12, Sector 18',
      area: 'Atta Market',
      city: 'Noida',
      pincode: '201301',
      ownerName: 'Vikram Gupta',
      ownerEmail: 'vikram@guptasweets.in',
      tempPassword: generateTempPassword(),
      consentChecked: true,
    },
    [sampleShop],
    [sampleUser]
  );
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.fieldErrors, {});
});

test('welcome kit builders generate copy text, wa.me URL, and Gmail compose link', () => {
  const details = {
    shopName: 'Gupta Sweets',
    shopSlug: 'gupta-sweets',
    categoryLabel: 'Restaurant / Cafe',
    ownerName: 'Vikram Gupta',
    ownerEmail: 'vikram@guptasweets.in',
    mobileNumber: '+91 98765 12345',
    registeredAddress: 'Shop 12, Atta Market, Noida, 201301',
    tempPassword: 'Snap@Xy89Za',
    storefrontUrl: 'https://snaporder.app/gupta-sweets',
    ownerLoginUrl: 'https://snaporder.app/gupta-sweets/login',
  };

  const text = buildWelcomeCredentialsText(details);
  assert.match(text, /Snap@Xy89Za/);
  assert.match(text, /gupta-sweets\/login/);

  const waUrl = buildWelcomeWhatsAppUrl(details);
  assert.ok(waUrl.startsWith('https://wa.me/919876512345?text='));
  assert.match(decodeURIComponent(waUrl), /Snap@Xy89Za/);

  const gmailUrl = buildGmailComposeUrl({
    to: details.ownerEmail,
    subject: 'Welcome to SnapOrder',
    body: text,
  });
  assert.ok(gmailUrl.startsWith('https://mail.google.com/mail/?view=cm&fs=1&'));
  assert.match(gmailUrl, /to=vikram%40guptasweets\.in/);
});
