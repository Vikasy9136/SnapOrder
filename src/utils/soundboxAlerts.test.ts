import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractPushSubscriptionPayload,
  urlBase64ToUint8Array,
} from './soundboxAlerts';
import {
  extractPlatformAssetPath,
  validatePlatformLogoFile,
} from '../lib/mediaUpload';

test('urlBase64ToUint8Array decodes URL-safe VAPID public keys accurately', () => {
  // "Hello!" in base64url is "SGVsbG8h"
  const bytes = urlBase64ToUint8Array('SGVsbG8h');
  assert.deepEqual(Array.from(bytes), [72, 101, 108, 108, 111, 33]);
});

test('extractPushSubscriptionPayload validates required endpoint and keys', () => {
  assert.equal(extractPushSubscriptionPayload(null), null);
  assert.equal(extractPushSubscriptionPayload({ endpoint: 'https://push.example/1' }), null);
  assert.deepEqual(
    extractPushSubscriptionPayload({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'KEY_P256DH', auth: 'KEY_AUTH' },
    }),
    {
      endpoint: 'https://push.example/abc',
      p256dh: 'KEY_P256DH',
      auth: 'KEY_AUTH',
    }
  );
});

test('extractPlatformAssetPath parses safe paths inside platform-assets bucket only', () => {
  assert.equal(
    extractPlatformAssetPath(
      'https://pvvylnojlhwokcuvkgeh.supabase.co/storage/v1/object/public/platform-assets/logos/brand-123.png'
    ),
    'logos/brand-123.png'
  );
  assert.equal(
    extractPlatformAssetPath(
      'https://pvvylnojlhwokcuvkgeh.supabase.co/storage/v1/object/public/other-bucket/logos/x.png'
    ),
    null
  );
  assert.equal(
    extractPlatformAssetPath(
      'https://pvvylnojlhwokcuvkgeh.supabase.co/storage/v1/object/public/platform-assets/../../secret'
    ),
    null
  );
});

test('validatePlatformLogoFile allows valid image types up to 5MB and rejects others', () => {
  const validPng = new File([new Uint8Array(128)], 'logo.png', { type: 'image/png' });
  assert.equal(validatePlatformLogoFile(validPng), null);

  const validSvg = new File(['<svg></svg>'], 'logo.svg', { type: 'image/svg+xml' });
  assert.equal(validatePlatformLogoFile(validSvg), null);

  const badType = new File(['hello'], 'doc.pdf', { type: 'application/pdf' });
  assert.ok(validatePlatformLogoFile(badType));
});
