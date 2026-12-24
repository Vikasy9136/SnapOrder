import test from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../types';
import {
  detectProductCategory,
  extractUnitFromProductName,
  filterAndSortInventoryProducts,
  generateProductDescription,
  getStockStatus,
} from './productHelpers';

test('auto-detects store-type categories accurately', () => {
  assert.equal(detectProductCategory('Taaza Milk 500ml', 'Amul', 'retail'), 'Dairy & Milk');
  assert.equal(detectProductCategory('Parle-G Gold', 'Parle', 'retail'), 'Snacks & Biscuits');
  assert.equal(detectProductCategory('Fresh Paneer', undefined, 'retail'), 'Dairy & Milk');
  assert.equal(detectProductCategory('Chicken Dum Biryani', undefined, 'restaurant'), 'Biryani & Rice');
  assert.equal(detectProductCategory('Butter Garlic Naan', undefined, 'restaurant'), 'Breads');
  assert.equal(detectProductCategory('Cold Coffee', undefined, 'restaurant'), 'Beverages');
});

test('extracts normalized unit/pack size from product name', () => {
  assert.equal(extractUnitFromProductName('Amul Taaza Milk 500ml'), '500 ml');
  assert.equal(extractUnitFromProductName('Aashirvaad Atta 5 kg'), '5 kg');
  assert.equal(extractUnitFromProductName('Fortune Oil 1ltr'), '1 L');
  assert.equal(extractUnitFromProductName('Paneer Tikka Half Plate'), 'Half Plate');
  assert.equal(extractUnitFromProductName('Farm Eggs 1 dozen'), '1 Dozen');
  assert.equal(extractUnitFromProductName('Paneer Butter Masala'), null);
});

test('generates crisp descriptions tailored to brand, category, unit, and business type', () => {
  const retailDesc = generateProductDescription({
    name: 'Taaza Milk 500ml',
    brand: 'Amul',
    category: 'Dairy & Milk',
    unit: '500 ml',
    businessType: 'retail',
  });
  assert.match(retailDesc, /Amul Taaza Milk 500ml/);
  assert.match(retailDesc, /500 ml/);

  const restDesc = generateProductDescription({
    name: 'Hyderabadi Biryani',
    category: 'Biryani & Rice',
    unit: 'Full Plate',
    businessType: 'restaurant',
  });
  assert.match(restDesc, /Freshly prepared Hyderabadi Biryani/);
  assert.match(restDesc, /Biryani & Rice/);
});

test('evaluates live stock status, filters, and urgency sorting properly', () => {
  const base: Omit<Product, 'id' | 'name' | 'category' | 'stockQty' | 'inStock' | 'isAvailable'> = {
    shopId: 'shop-1',
    description: '',
    price: 50,
    unit: '500 ml',
    dietary: 'veg',
    trackStock: true,
    lowStockThreshold: 5,
  };

  const pIn: Product = { ...base, id: '1', name: 'Milk', category: 'Dairy & Milk', stockQty: 24, inStock: true, isAvailable: true };
  const pLow: Product = { ...base, id: '2', name: 'Butter', category: 'Dairy & Milk', stockQty: 3, inStock: true, isAvailable: true };
  const pOut: Product = { ...base, id: '3', name: 'Bread', category: 'Bakery & Bread', stockQty: 0, inStock: false, isAvailable: false };

  assert.equal(getStockStatus(pIn).label, 'In Stock: 24');
  assert.equal(getStockStatus(pLow).label, 'Low Stock: 3 left');
  assert.equal(getStockStatus(pOut).label, 'Out of Stock (0)');

  assert.deepEqual(
    filterAndSortInventoryProducts([pIn, pOut, pLow], { stockFilter: 'all', sortBy: 'low_first' }).map((p) => p.id),
    ['2', '3', '1']
  );
  assert.deepEqual(
    filterAndSortInventoryProducts([pIn, pOut, pLow], { stockFilter: 'all', sortBy: 'out_first' }).map((p) => p.id),
    ['3', '2', '1']
  );
  assert.deepEqual(
    filterAndSortInventoryProducts([pIn, pOut, pLow], { stockFilter: 'low_stock', sortBy: 'default' }).map((p) => p.id),
    ['2']
  );
  assert.deepEqual(
    filterAndSortInventoryProducts([pIn, pOut, pLow], { stockFilter: 'out_of_stock', sortBy: 'default' }).map((p) => p.id),
    ['3']
  );
});
