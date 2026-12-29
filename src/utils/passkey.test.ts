import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDefaultPasskeyLabel,
  hasSupabaseWebAuthnSupport,
  isPasskeySupported,
} from './passkey';

test('isPasskeySupported detects WebAuthn browser capabilities cleanly', () => {
  assert.equal(isPasskeySupported({}), false);
  assert.equal(isPasskeySupported({ PublicKeyCredential: function () {} }), false);
  assert.equal(
    isPasskeySupported({
      PublicKeyCredential: function () {},
      navigator: { credentials: {} },
    }),
    true
  );
});

test('hasSupabaseWebAuthnSupport detects whether native auth passkey APIs exist', () => {
  assert.equal(hasSupabaseWebAuthnSupport({ auth: {} }), false);
  assert.equal(hasSupabaseWebAuthnSupport({ auth: { webauthn: {} } }), true);
  assert.equal(hasSupabaseWebAuthnSupport({ auth: { signInWithPasskey: () => {} } }), true);
});

test('buildDefaultPasskeyLabel returns role-appropriate labels', () => {
  assert.equal(buildDefaultPasskeyLabel('admin'), 'Admin Biometric Passkey');
  assert.equal(buildDefaultPasskeyLabel('reseller'), 'Sales Partner Biometric Passkey');
  assert.equal(buildDefaultPasskeyLabel('owner'), 'Store Owner Biometric Passkey');
});
