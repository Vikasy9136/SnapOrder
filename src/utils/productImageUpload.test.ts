import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildStoreProductImagePath,
  computeCompressedDimensions,
  formatBytesCompact,
  shouldDefaultShareToMaster,
  slugifyProductImageName,
  validateRawProductImageFile,
} from './productImageUpload';

test('slugifyProductImageName normalizes names into safe Storage slugs', () => {
  assert.equal(slugifyProductImageName('Amul Taaza Milk 500ml!'), 'amul-taaza-milk-500ml');
  assert.equal(slugifyProductImageName('   Paneer / Butter_Masala  '), 'paneer-butter-masala');
  assert.equal(slugifyProductImageName('***'), 'product');
  assert.ok(slugifyProductImageName('a'.repeat(120)).length <= 48);
});

test('buildStoreProductImagePath creates canonical stores/{storeId}/{timestamp}-{slug}.jpg paths', () => {
  const path = buildStoreProductImagePath(
    '5e3f3e0e-c25e-4f11-8215-5a88139fb126',
    'Britannia Good Day 200g',
    1766564040000
  );
  assert.equal(
    path,
    'stores/5e3f3e0e-c25e-4f11-8215-5a88139fb126/1766564040000-britannia-good-day-200g.jpg'
  );

  const sanitized = buildStoreProductImagePath('../evil/id!', 'Test Item', 100);
  assert.equal(sanitized, 'stores/evilid/100-test-item.jpg');
});

test('computeCompressedDimensions scales down to 800px max without upscaling', () => {
  assert.deepEqual(computeCompressedDimensions(4000, 3000, 800), { width: 800, height: 600 });
  assert.deepEqual(computeCompressedDimensions(3000, 4000, 800), { width: 600, height: 800 });
  assert.deepEqual(computeCompressedDimensions(2000, 2000, 800), { width: 800, height: 800 });
  assert.deepEqual(computeCompressedDimensions(500, 350, 800), { width: 500, height: 350 });
});

test('validateRawProductImageFile allows large camera photos up to 25MB and rejects non-images', () => {
  assert.equal(
    validateRawProductImageFile({ name: 'IMG_1024.jpg', type: 'image/jpeg', size: 10 * 1024 * 1024 }),
    null
  );
  assert.equal(
    validateRawProductImageFile({ name: 'photo.HEIC', type: '', size: 4 * 1024 * 1024 }),
    null
  );
  assert.match(
    validateRawProductImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1024 }) || '',
    /valid image/i
  );
  assert.match(
    validateRawProductImageFile({ name: 'huge.jpg', type: 'image/jpeg', size: 30 * 1024 * 1024 }) || '',
    /too large/i
  );
  assert.match(
    validateRawProductImageFile({ name: 'empty.jpg', type: 'image/jpeg', size: 0 }) || '',
    /empty/i
  );
});

test('shouldDefaultShareToMaster checks packaged retail items and unchecks custom dishes', () => {
  assert.equal(shouldDefaultShareToMaster('retail', 'Dairy & Milk'), true);
  assert.equal(shouldDefaultShareToMaster('retail', 'Snacks & Biscuits'), true);
  assert.equal(shouldDefaultShareToMaster('retail', 'Staples & Grains'), true);
  assert.equal(shouldDefaultShareToMaster('retail', 'Fruits & Vegetables'), false);
  assert.equal(shouldDefaultShareToMaster('restaurant', 'Main Course'), false);
  assert.equal(shouldDefaultShareToMaster('restaurant', 'Starters'), false);
  assert.equal(shouldDefaultShareToMaster('restaurant', 'Beverages'), true);
});

test('formatBytesCompact formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatBytesCompact(512), '512 B');
  assert.equal(formatBytesCompact(118 * 1024), '118 KB');
  assert.equal(formatBytesCompact(4.2 * 1024 * 1024), '4.2 MB');
});
