import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTableList,
  formatCustomTableLabels,
  formatTableBadgeLabel,
  isTableOrder,
  parseCustomTableLabels,
  resolveEnableTableOrdering,
  sanitizeTableNumber,
} from './tableOrdering';

test('resolveEnableTableOrdering defaults by businessType and honors explicit overrides', () => {
  assert.equal(resolveEnableTableOrdering({ businessType: 'restaurant' }), true);
  assert.equal(resolveEnableTableOrdering({ businessType: 'retail' }), false);
  assert.equal(
    resolveEnableTableOrdering({ businessType: 'restaurant', enableTableOrdering: false }),
    false
  );
  assert.equal(
    resolveEnableTableOrdering({ businessType: 'retail', enableTableOrdering: true }),
    true
  );
});

test('sanitizeTableNumber removes unsafe characters, leading hashes, and caps length', () => {
  assert.equal(sanitizeTableNumber('  #5  '), '5');
  assert.equal(sanitizeTableNumber('AC-2 <script>alert(1)</script>'), 'AC-2 scriptalert');
  assert.equal(sanitizeTableNumber('Roof_1!@#$'), 'Roof_1');
  assert.equal(sanitizeTableNumber(''), '');
  assert.equal(sanitizeTableNumber(null), '');
});

test('parseCustomTableLabels deduplicates, sanitizes, and caps at 24 labels', () => {
  const parsed = parseCustomTableLabels('T1, AC-2, t1, #Roof-1, , Patio 3');
  assert.deepEqual(parsed, ['T1', 'AC-2', 'Roof-1', 'Patio 3']);
  assert.equal(formatCustomTableLabels(parsed), 'T1, AC-2, Roof-1, Patio 3');

  const many = Array.from({ length: 30 }, (_, i) => `T${i + 1}`).join(', ');
  assert.equal(parseCustomTableLabels(many).length, 24);
});

test('buildTableList prefers custom labels and falls back to numeric 1..N list', () => {
  assert.deepEqual(buildTableList(4), ['1', '2', '3', '4']);
  assert.deepEqual(buildTableList(8, ['T1', 'AC-2', 'Roof-1']), ['T1', 'AC-2', 'Roof-1']);
  assert.deepEqual(buildTableList(0), []);
  assert.equal(buildTableList(99).length, 24);
});

test('isTableOrder and formatTableBadgeLabel require a real non-empty tableNumber', () => {
  assert.equal(isTableOrder({ fulfillmentType: 'dine_in', tableNumber: '5' }), true);
  assert.equal(isTableOrder({ fulfillmentType: 'dine_in', tableNumber: '   ' }), false);
  assert.equal(isTableOrder({ fulfillmentType: 'dine_in', tableNumber: undefined }), false);
  assert.equal(isTableOrder({ fulfillmentType: 'home_delivery', tableNumber: undefined }), false);
  assert.equal(isTableOrder({ fulfillmentType: 'home_delivery', tableNumber: '4' }), false);
  assert.equal(isTableOrder({ fulfillmentType: 'self_pickup', tableNumber: '' }), false);
  assert.equal(isTableOrder({ fulfillmentType: 'self_pickup', tableNumber: '4' }), false);
  assert.equal(formatTableBadgeLabel('#AC-2'), 'Table #AC-2');
});
