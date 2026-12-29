import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../types';
import {
  computeStockAnalytics,
  computeStockProgressPercent,
  foodTypeToDietary,
  formatStockWithUnit,
  getAvailableSellableUnits,
  getQuickAddStepsForProduct,
  inferUnitFromLabel,
  normalizeFoodType,
  normalizeUnitType,
} from './unitStock';

const baseProduct = (overrides: Partial<Product>): Product => ({
  id: 'p1',
  shopId: 's1',
  category: 'Dairy',
  name: 'Milk',
  description: '',
  price: 32,
  unit: '500 ml',
  dietary: 'na',
  inStock: true,
  ...overrides,
});

test('inferUnitFromLabel parses weight, volume, pack, plate, dozen, and box accurately', () => {
  assert.deepEqual(inferUnitFromLabel('500 ml'), { unitType: 'ml', unitValue: 500 });
  assert.deepEqual(inferUnitFromLabel('1.5 kg'), { unitType: 'kg', unitValue: 1.5 });
  assert.deepEqual(inferUnitFromLabel('1 L'), { unitType: 'litre', unitValue: 1 });
  assert.deepEqual(inferUnitFromLabel('250 g'), { unitType: 'g', unitValue: 250 });
  assert.deepEqual(inferUnitFromLabel('Full Plate'), { unitType: 'plate', unitValue: 1 });
  assert.deepEqual(inferUnitFromLabel('1 Dozen'), { unitType: 'dozen', unitValue: 1 });
  assert.deepEqual(inferUnitFromLabel('1 Box'), { unitType: 'box', unitValue: 1 });
  assert.deepEqual(inferUnitFromLabel('2 Packs'), { unitType: 'pack', unitValue: 2 });
  assert.deepEqual(inferUnitFromLabel('1 pc'), { unitType: 'piece', unitValue: 1 });
});

test('formatStockWithUnit handles decimals and singular/plural unit labels', () => {
  assert.equal(formatStockWithUnit(24.5, 'litre'), '24.5 L');
  assert.equal(formatStockWithUnit(500, 'ml'), '500 ml');
  assert.equal(formatStockWithUnit(12.25, 'kg'), '12.25 kg');
  assert.equal(formatStockWithUnit(1, 'pack'), '1 pack');
  assert.equal(formatStockWithUnit(18, 'pack'), '18 packs');
  assert.equal(formatStockWithUnit(1, 'piece'), '1 pc');
  assert.equal(formatStockWithUnit(30, 'piece'), '30 pcs');
  assert.equal(formatStockWithUnit(2, 'box'), '2 boxes');
  assert.equal(formatStockWithUnit(1, 'plate'), '1 plate');
  assert.equal(formatStockWithUnit(6, 'plate'), '6 plates');
});

test('getAvailableSellableUnits calculates pack availability using unit_value', () => {
  assert.equal(
    getAvailableSellableUnits(
      baseProduct({ trackStock: true, unitType: 'ml', unitValue: 500, stockQuantity: 2300 })
    ),
    4
  );
  assert.equal(
    getAvailableSellableUnits(
      baseProduct({ trackStock: true, unitType: 'kg', unitValue: 1, stockQuantity: 12.5 })
    ),
    12
  );
  assert.equal(
    getAvailableSellableUnits(baseProduct({ trackStock: false, stockQuantity: 0 })),
    Number.POSITIVE_INFINITY
  );
});

test('getQuickAddStepsForProduct offers decimal steps for kg/litre and pack-aligned steps for ml/g', () => {
  const kgSteps = getQuickAddStepsForProduct({ unitType: 'kg', unitValue: 1, unit: '1 kg' });
  assert.equal(kgSteps[0].delta, 0.5);
  assert.equal(kgSteps[1].delta, 1);

  const mlSteps = getQuickAddStepsForProduct({ unitType: 'ml', unitValue: 500, unit: '500 ml' });
  assert.equal(mlSteps[0].delta, 500);
  assert.equal(mlSteps[1].delta, 2500);
  assert.equal(mlSteps[2].label, '+5L');
});

test('normalizeFoodType and foodTypeToDietary handle egg cleanly', () => {
  assert.equal(normalizeFoodType('egg', 'non_veg'), 'egg');
  assert.equal(normalizeFoodType(undefined, 'veg'), 'veg');
  assert.equal(normalizeFoodType(undefined, 'na'), 'none');
  assert.equal(foodTypeToDietary('egg'), 'egg');
  assert.equal(foodTypeToDietary('none'), 'na');
  assert.equal(normalizeUnitType('L'), 'litre');
  assert.equal(normalizeUnitType('pcs'), 'piece');
});

test('computeStockAnalytics computes accurate status counts and unit breakdowns', () => {
  const summary = computeStockAnalytics([
    baseProduct({ id: 'a', category: 'Dairy', unitType: 'litre', unitValue: 1, trackStock: true, stockQuantity: 24.5, lowStockThreshold: 5 }),
    baseProduct({ id: 'b', category: 'Staples', unitType: 'kg', unitValue: 1, trackStock: true, stockQuantity: 3, lowStockThreshold: 5 }),
    baseProduct({ id: 'c', category: 'Snacks', unitType: 'pack', unitValue: 1, trackStock: true, stockQuantity: 0, lowStockThreshold: 5, inStock: false, isInStock: false }),
    baseProduct({ id: 'd', category: 'Main Course', unitType: 'plate', unitValue: 1, trackStock: false, inStock: true, isInStock: true }),
  ]);

  assert.equal(summary.totalProducts, 4);
  assert.equal(summary.inStockCount, 2);
  assert.equal(summary.lowStockCount, 1);
  assert.equal(summary.outOfStockCount, 1);
  assert.equal(summary.trackedCount, 3);
  assert.equal(summary.untrackedCount, 1);
  assert.equal(summary.unitBreakdown.length, 4);
  assert.ok(computeStockProgressPercent(3, 5) > 0 && computeStockProgressPercent(3, 5) < 100);
  assert.equal(computeStockProgressPercent(0, 5), 0);
});
