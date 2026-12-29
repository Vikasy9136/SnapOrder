import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSimpleQrFilename,
  buildStandeeFooterLines,
  buildStandeePdfFilename,
  formatStandeeMiniFooter,
  getStandeeGridConfig,
  isSafeStandeeLogoUrl,
} from './qrStandee';

test('getStandeeGridConfig returns clean A4 3x3, 2x2, and 4x4 grids that fit inside 210x297mm', () => {
  for (const layout of ['standee_9', 'standee_4', 'sticker_16'] as const) {
    const cfg = getStandeeGridConfig(layout);
    const totalW = cfg.marginX * 2 + cfg.cols * cfg.cardW + (cfg.cols - 1) * cfg.gap;
    const totalH = cfg.marginY * 2 + cfg.rows * cfg.cardH + (cfg.rows - 1) * cfg.gap;
    assert.ok(Math.abs(totalW - 210) < 0.01);
    assert.ok(Math.abs(totalH - 297) < 0.01);
    assert.ok(cfg.cardW > 40 && cfg.cardH > 60);
  }
  assert.equal(getStandeeGridConfig('standee_9').perPage, 9);
  assert.equal(getStandeeGridConfig('standee_4').perPage, 4);
  assert.equal(getStandeeGridConfig('sticker_16').perPage, 16);
});

test('standee mini-footer includes only support phone (optional) and Powered by app_name', () => {
  const withPhone = buildStandeeFooterLines({ appName: 'QuickMart', supportPhone: '+91 98765 43210' });
  assert.equal(withPhone.phoneLine, '+91 98765 43210');
  assert.equal(withPhone.poweredByLine, 'Powered by QuickMart');
  assert.equal(
    formatStandeeMiniFooter({ appName: 'QuickMart', supportPhone: '+91 98765 43210' }),
    '+91 98765 43210  •  Powered by QuickMart'
  );

  const withoutPhone = buildStandeeFooterLines({ appName: 'SnapOrder', supportPhone: '   ' });
  assert.equal(withoutPhone.phoneLine, null);
  assert.equal(withoutPhone.poweredByLine, 'Powered by SnapOrder');
  assert.equal(formatStandeeMiniFooter({ appName: 'SnapOrder' }), 'Powered by SnapOrder');
});

test('buildStandeePdfFilename omits batch metadata and sanitizes store name', () => {
  assert.equal(
    buildStandeePdfFilename({ appName: 'SnapOrder', mode: 'standard', layout: 'standee_9' }),
    'snaporder-qr-kit-standee-9.pdf'
  );
  assert.equal(
    buildStandeePdfFilename({
      appName: 'My Brand',
      mode: 'custom',
      customStoreName: 'Gupta Grocery & Dairy!',
      layout: 'standee_4',
    }),
    'my-brand-standee-gupta-grocery-dairy.pdf'
  );
});

test('isSafeStandeeLogoUrl allows only https, http, relative paths, and image base64 data URLs', () => {
  assert.equal(isSafeStandeeLogoUrl('https://cdn.example.com/logo.png'), true);
  assert.equal(isSafeStandeeLogoUrl('/pwa-192x192.png'), true);
  assert.equal(isSafeStandeeLogoUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeStandeeLogoUrl('javascript:alert(1)'), false);
  assert.equal(isSafeStandeeLogoUrl('//evil.example/x.png'), false);
  assert.equal(isSafeStandeeLogoUrl(''), false);
});

test('buildSimpleQrFilename sanitizes store slug and supports png/pdf', () => {
  assert.equal(
    buildSimpleQrFilename({ appName: 'Duklo', storeSlug: 'deep-dairy-farm', ext: 'png' }),
    'duklo-deep-dairy-farm-qr.png'
  );
  assert.equal(
    buildSimpleQrFilename({ appName: 'Duklo', storeName: 'Royal Tandoor & Cafe!', ext: 'pdf' }),
    'duklo-royal-tandoor-cafe-qr.pdf'
  );
});
