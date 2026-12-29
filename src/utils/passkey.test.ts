import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DUPLICATE_PASSKEY_ERROR,
  buildDefaultPasskeyLabel,
  buildExcludeCredentials,
  canRegisterNewPasskey,
  deduplicatePasskeysByAccount,
  hasSupabaseWebAuthnSupport,
  isPasskeySupported,
  type PasskeyCredentialMeta,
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

test('deduplicatePasskeysByAccount keeps only the newest passkey per account', () => {
  const sample: PasskeyCredentialMeta[] = [
    {
      credentialId: 'old-admin',
      userId: 'u-admin',
      email: 'admin@duklo.in',
      role: 'admin',
      label: 'Old Admin Key',
      createdAt: '2026-12-01T10:00:00.000Z',
      backendMode: 'device_only',
    },
    {
      credentialId: 'new-admin',
      userId: 'u-admin',
      email: 'ADMIN@duklo.in',
      role: 'admin',
      label: 'New Admin Key',
      createdAt: '2026-12-29T10:00:00.000Z',
      backendMode: 'device_only',
    },
    {
      credentialId: 'owner-1',
      userId: 'u-owner',
      email: 'owner@duklo.in',
      role: 'owner',
      label: 'Owner Key',
      createdAt: '2026-12-15T10:00:00.000Z',
      backendMode: 'device_only',
    },
  ];
  const deduped = deduplicatePasskeysByAccount(sample);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].credentialId, 'new-admin');
  assert.equal(deduped[1].credentialId, 'owner-1');
});

test('canRegisterNewPasskey strictly blocks duplicate passkeys with expected message', () => {
  assert.deepEqual(canRegisterNewPasskey(null), { allowed: true });
  assert.deepEqual(canRegisterNewPasskey(undefined), { allowed: true });
  const blocked = canRegisterNewPasskey({
    credentialId: 'cred-1',
    email: 'owner@duklo.in',
    role: 'owner',
    label: 'Owner Key',
    createdAt: '2026-12-29T10:00:00.000Z',
    backendMode: 'device_only',
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, DUPLICATE_PASSKEY_ERROR);
});

test('buildExcludeCredentials deduplicates valid base64url credential IDs', () => {
  const descriptors = buildExcludeCredentials(['AQID', 'AQID', 'BAUG', '']);
  assert.equal(descriptors.length, 2);
  assert.equal(descriptors[0].type, 'public-key');
  assert.equal(descriptors[1].type, 'public-key');
  assert.equal((descriptors[0].id as Uint8Array).byteLength, 3);
});
