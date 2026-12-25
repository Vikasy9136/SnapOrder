import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PLATFORM_SETTINGS,
  mapPlatformSettingsRow,
  normalizePlatformSettings,
  sanitizeExternalUrl,
  sanitizeHexColor,
  splitBrandWordmark,
} from './platformSettings';

test('normalizes platform settings safely and blocks unsafe URLs', () => {
  const normalized = normalizePlatformSettings({
    brandName: '  QuickBite  ',
    logoUrl: 'javascript:alert(1)',
    websiteUrl: 'https://snaporder.app',
    primaryColor: '#ff5500',
    secondaryColor: 'not-a-color',
    socialLinks: {
      instagram: 'https://instagram.com/snaporder',
      youtube: 'data:text/html,<script>alert(1)</script>',
    },
  });

  assert.equal(normalized.brandName, 'QuickBite');
  assert.equal(normalized.logoUrl, '');
  assert.equal(normalized.websiteUrl, 'https://snaporder.app/');
  assert.equal(normalized.primaryColor, '#FF5500');
  assert.equal(normalized.secondaryColor, DEFAULT_PLATFORM_SETTINGS.secondaryColor);
  assert.equal(normalized.socialLinks.instagram, 'https://instagram.com/snaporder');
  assert.equal(normalized.socialLinks.youtube, '');
  assert.equal(normalized.developerCreditText, 'Developed by Vikas Yadav');
});

test('maps Supabase platform_settings row and splits wordmarks cleanly', () => {
  const mapped = mapPlatformSettingsRow({
    brand_name: 'OrderFlow',
    brand_tagline: 'Fast Local QR Ordering',
    support_email: 'hello@orderflow.in',
    developer_credit_text: 'Developed by Vikas Yadav',
    social_links: { whatsapp_channel: 'https://whatsapp.com/channel/123' },
  });

  assert.equal(mapped.brandName, 'OrderFlow');
  assert.equal(mapped.supportEmail, 'hello@orderflow.in');
  assert.equal(mapped.socialLinks.whatsapp_channel, 'https://whatsapp.com/channel/123');
  assert.deepEqual(splitBrandWordmark('SnapOrder'), ['Snap', 'Order']);
  assert.deepEqual(splitBrandWordmark('Quick Menu'), ['Quick ', 'Menu']);
  assert.deepEqual(splitBrandWordmark('Bite'), ['Bite', '']);
  assert.equal(sanitizeHexColor('#0c831f', '#000000'), '#0C831F');
  assert.equal(sanitizeExternalUrl('/brand/logo.png'), '/brand/logo.png');
});
