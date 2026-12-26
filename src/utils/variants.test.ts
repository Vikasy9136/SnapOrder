import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOrderItemDisplayName,
  getCartItemKey,
  getCartItemUnitPrice,
  getDefaultVariant,
  getProductPriceRange,
  getVariantPresetsForBusinessType,
  moveVariantInList,
  normalizeProductVariants,
  syncProductBaseFromVariants,
} from './variants';
import { detectDietaryType, getUnitPresetsForBusinessType } from './productHelpers';
import type { Product } from '../types';

const sampleProduct: Product = {
  id: 'p-1',
  shopId: 's-1',
  category: 'Main Course',
  name: 'Paneer Butter Masala',
  description: 'Creamy cottage cheese curry',
  price: 160,
  unit: 'Half Plate',
  dietary: 'veg',
  inStock: true,
  variants: [
    { id: 'v-half', label: 'Half Plate', price: 160, inStock: true, isDefault: true, stockQty: 8 },
    { id: 'v-full', label: 'Full Plate', price: 280, inStock: true, isDefault: false, stockQty: 5 },
  ],
};

test('normalizeProductVariants strips invalid entries and ensures a single default', () => {
  const result = normalizeProductVariants([
    { id: '', label: '250 g', price: 65, inStock: true, isDefault: false },
    { id: 'dup', label: '', price: 100, inStock: true },
    { id: 'dup', label: '500 g', price: 0, inStock: true },
    { id: 'v-1kg', label: '1 kg', price: 240, mrp: 280, inStock: true, isDefault: false },
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].label, '250 g');
  assert.equal(result[0].isDefault, true);
  assert.equal(result[1].mrp, 280);
  assert.equal(result[1].isDefault, false);
});

test('getCartItemKey separates different variants of the same product', () => {
  const halfKey = getCartItemKey('p-1', 'v-half');
  const fullKey = getCartItemKey('p-1', 'v-full');
  const plainKey = getCartItemKey('p-1');
  assert.notEqual(halfKey, fullKey);
  assert.equal(halfKey, 'p-1::v-half');
  assert.equal(plainKey, 'p-1');
});

test('price range, default variant, and effective cart item price', () => {
  const range = getProductPriceRange(sampleProduct);
  assert.equal(range.min, 160);
  assert.equal(range.max, 280);
  assert.equal(range.hasRange, true);

  const def = getDefaultVariant(sampleProduct);
  assert.equal(def?.id, 'v-half');

  assert.equal(getCartItemUnitPrice({ product: sampleProduct, variantId: 'v-full' }), 280);
  assert.equal(getCartItemUnitPrice({ product: sampleProduct, variantId: 'v-half' }), 160);
});

test('formatOrderItemDisplayName appends variant label cleanly', () => {
  assert.equal(
    formatOrderItemDisplayName({ name: 'Basmati Rice', variantLabel: '500 g' }),
    'Basmati Rice (500 g)'
  );
  assert.equal(
    formatOrderItemDisplayName({ name: 'Paneer Tikka Full Plate', variantLabel: 'Full Plate' }),
    'Paneer Tikka Full Plate'
  );
});

test('syncProductBaseFromVariants derives base price, unit, availability, and total stock', () => {
  const synced = syncProductBaseFromVariants(sampleProduct.variants!, true);
  assert.equal(synced.price, 160);
  assert.equal(synced.unit, 'Half Plate');
  assert.equal(synced.inStock, true);
  assert.equal(synced.stockQty, 13);

  const allOut = syncProductBaseFromVariants(
    [{ id: 'v1', label: '250 g', price: 50, inStock: true, stockQty: 0 }],
    true
  );
  assert.equal(allOut.inStock, false);
  assert.equal(allOut.stockQty, 0);
});

test('moveVariantInList reorders items immutably and guards out-of-bounds moves', () => {
  const original = ['Quarter Plate', 'Half Plate', 'Full Plate'];
  assert.deepEqual(moveVariantInList(original, 0, 'up'), original);
  assert.deepEqual(moveVariantInList(original, 2, 'down'), original);
  assert.deepEqual(moveVariantInList(original, 2, 'up'), ['Quarter Plate', 'Full Plate', 'Half Plate']);
  assert.deepEqual(moveVariantInList(original, 0, 'down'), ['Half Plate', 'Quarter Plate', 'Full Plate']);
  // original stays untouched
  assert.deepEqual(original, ['Quarter Plate', 'Half Plate', 'Full Plate']);
});

test('business-type presets prioritize restaurant portions first for restaurants', () => {
  const restPresets = getVariantPresetsForBusinessType('restaurant');
  assert.equal(restPresets[0].id, 'half-full');
  assert.deepEqual(restPresets[0].labels, ['Half Plate', 'Full Plate']);

  const retailPresets = getVariantPresetsForBusinessType('retail');
  assert.equal(retailPresets[0].id, 'wt-250');

  const restUnits = getUnitPresetsForBusinessType('restaurant');
  assert.equal(restUnits[0], 'Half Plate');
  assert.ok(restUnits.includes('Full Plate'));
  assert.ok(restUnits.includes('Bowl'));

  const retailUnits = getUnitPresetsForBusinessType('retail');
  assert.equal(retailUnits[0], '1 pc');
});

test('detectDietaryType identifies non-veg dishes and keeps veg/paneer dishes veg', () => {
  assert.equal(detectDietaryType('Chicken Biryani'), 'non_veg');
  assert.equal(detectDietaryType('Butter Chicken'), 'non_veg');
  assert.equal(detectDietaryType('Egg Roll'), 'non_veg');
  assert.equal(detectDietaryType('Mutton Keema'), 'non_veg');
  assert.equal(detectDietaryType('Paneer Butter Masala'), 'veg');
  assert.equal(detectDietaryType('Veg Biryani'), 'veg');
  assert.equal(detectDietaryType('Dal Makhani'), 'veg');
});

