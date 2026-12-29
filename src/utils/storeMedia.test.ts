import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveStrictStoreMedia } from './storeMedia';

test('resolveStrictStoreMedia keeps logoUrl and bannerUrl strictly separated', () => {
  const clean = resolveStrictStoreMedia({
    logoUrl: 'https://example.supabase.co/storage/v1/object/public/snaporder-media/logos/s1/a.png',
    bannerUrl: 'https://example.supabase.co/storage/v1/object/public/snaporder-media/banners/s1/b.jpg',
    themeConfig: {},
  });
  assert.equal(
    clean.logoUrl,
    'https://example.supabase.co/storage/v1/object/public/snaporder-media/logos/s1/a.png'
  );
  assert.equal(
    clean.bannerUrl,
    'https://example.supabase.co/storage/v1/object/public/snaporder-media/banners/s1/b.jpg'
  );
});

test('resolveStrictStoreMedia refuses to render banner in logo slot or logo in banner slot', () => {
  const swapped = resolveStrictStoreMedia({
    logoUrl: 'https://example.supabase.co/storage/v1/object/public/snaporder-media/banners/s1/b.jpg',
    bannerUrl: 'https://example.supabase.co/storage/v1/object/public/snaporder-media/logos/s1/a.png',
    themeConfig: {},
  });
  assert.equal(swapped.logoUrl, '');
  assert.equal(swapped.bannerUrl, '');
});

test('resolveStrictStoreMedia never falls back from missing logo to banner or vice versa', () => {
  const onlyBanner = resolveStrictStoreMedia({
    bannerUrl: 'https://cdn.example.com/shop-cover.jpg',
    themeConfig: {},
  });
  assert.equal(onlyBanner.logoUrl, '');
  assert.equal(onlyBanner.bannerUrl, 'https://cdn.example.com/shop-cover.jpg');

  const onlyLogo = resolveStrictStoreMedia({
    logoUrl: 'https://cdn.example.com/shop-logo.png',
    themeConfig: {},
  });
  assert.equal(onlyLogo.logoUrl, 'https://cdn.example.com/shop-logo.png');
  assert.equal(onlyLogo.bannerUrl, '');
});

test('resolveStrictStoreMedia blocks unsafe URLs', () => {
  const bad = resolveStrictStoreMedia({
    logoUrl: 'javascript:alert(1)',
    bannerUrl: 'data:image/svg+xml,<svg/>',
    themeConfig: {},
  });
  assert.equal(bad.logoUrl, '');
  assert.equal(bad.bannerUrl, '');
});
