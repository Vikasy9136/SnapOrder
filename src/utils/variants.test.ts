import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOrderItemDisplayName,
  getCartItemKey,
  getCartItemUnitPrice,
  getDefaultVariant,
  getProductPriceRange,
  normalizeProductVariants,
  syncProductBaseFromVariants,
} from './variants';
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
