import assert from 'node:assert/strict';
import test from 'node:test';
import type { Shop, TableQrRecord } from '../types';
import {
  buildDirectTableOrderUrl,
  buildTableQrFilename,
  buildTableQrRedirectUrl,
  canActivatePrePrintedTableQr,
  canGenerateCustomTableQr,
  canGeneratePrePrintedTableQr,
  canModifyOrDeleteTableQr,
  extractTableQrCodeFromScan,
  filterRestaurantStores,
  filterTableQrRecords,
  generateTableQrCodeBatch,
  isValidTableQrCode,
  parseTableLabelsInput,
} from './tableQr';

const makeShop = (id: string, businessType: 'restaurant' | 'retail'): Shop => ({
  id,
  slug: `shop-${id}`,
  name: `Shop ${id}`,
  tagline: '',
  businessType,
  themeColor: '#FF6B00',
  phoneWhatsApp: '9876543210',
  upiId: 'test@upi',
  address: 'Main Rd',
  isOpen: true,
  status: 'active',
  plan: 'monthly',
  tableCount: 6,
  deliverySettings: {
    minOrderAmount: 0,
    freeDeliveryAbove: 500,
    deliveryFeeBelowThreshold: 30,
    homeDeliveryEnabled: true,
    selfPickupEnabled: true,
    dineInEnabled: true,
    estimatedTimeMinutes: 20,
  },
  loyaltySettings: {
    enabled: false,
    pointsPer100: 5,
    pointValueInr: 1,
    minPointsToRedeem: 20,
    maxRedeemPercent: 25,
  },
  createdAt: '',
});

test('generateTableQrCodeBatch creates unique 8-char mixed-case alphanumeric IDs', () => {
  const batch = generateTableQrCodeBatch(25, ['AbCd1234']);
  assert.equal(batch.length, 25);
  assert.equal(new Set(batch).size, 25);
  assert.ok(!batch.includes('AbCd1234'));
  for (const code of batch) {
    assert.equal(isValidTableQrCode(code), true);
    assert.equal(code.length, 8);
  }
});

test('extractTableQrCodeFromScan preserves mixed case from URLs and raw input', () => {
  assert.equal(
    extractTableQrCodeFromScan('https://snaporder.ai.studio/q/aB3dEf9G'),
    'aB3dEf9G'
  );
  assert.equal(extractTableQrCodeFromScan('  xY7kLm2P  '), 'xY7kLm2P');
  assert.equal(extractTableQrCodeFromScan(''), '');
});

test('filterRestaurantStores excludes retail/kirana shops strictly', () => {
  const stores = [makeShop('1', 'restaurant'), makeShop('2', 'retail'), makeShop('3', 'restaurant')];
  assert.deepEqual(
    filterRestaurantStores(stores).map((s) => s.id),
    ['1', '3']
  );
});

test('parseTableLabelsInput handles sequential count and comma-separated deduplication', () => {
  assert.deepEqual(parseTableLabelsInput('', 3), ['Table 1', 'Table 2', 'Table 3']);
  assert.deepEqual(parseTableLabelsInput('T-01, AC-2, t-01, Rooftop 4', 5), [
    'T-01',
    'AC-2',
    'Rooftop 4',
  ]);
});

test('table QR role-based permissions matrix matches specification strictly', () => {
  // Pre-printed generate/print: Super Admin ONLY
  assert.equal(canGeneratePrePrintedTableQr('admin'), true);
  assert.equal(canGeneratePrePrintedTableQr('sales_partner'), false);
  assert.equal(canGeneratePrePrintedTableQr('owner'), false);

  // Pre-printed activate/link: Super Admin AND Sales Partner
  assert.equal(canActivatePrePrintedTableQr('admin'), true);
  assert.equal(canActivatePrePrintedTableQr('sales_partner'), true);
  assert.equal(canActivatePrePrintedTableQr('owner'), false);

  // Custom generate/print: Super Admin, Sales Partner, AND Restaurant Owner
  assert.equal(canGenerateCustomTableQr('admin'), true);
  assert.equal(canGenerateCustomTableQr('sales_partner'), true);
  assert.equal(canGenerateCustomTableQr('owner'), true);

  // Change / reassign / delete: Super Admin ONLY
  assert.equal(canModifyOrDeleteTableQr('admin'), true);
  assert.equal(canModifyOrDeleteTableQr('sales_partner'), false);
  assert.equal(canModifyOrDeleteTableQr('owner'), false);
});

test('redirect URL builders, filterTableQrRecords, and filename helper work cleanly', () => {
  assert.equal(
    buildTableQrRedirectUrl('aB3dEf9G', 'https://duklo.in/'),
    'https://duklo.in/q/aB3dEf9G'
  );
  assert.equal(
    buildDirectTableOrderUrl('spice-hub', 'AC-2', 'https://duklo.in'),
    'https://duklo.in/spice-hub?table=AC-2'
  );
  assert.equal(
    buildTableQrFilename(['Spice Hub', 'Table 1']),
    'duklo-table-qr-spice-hub-table-1.pdf'
  );

  const records: TableQrRecord[] = [
    { id: '1', qrCode: 'Ab12Cd34', storeId: 's1', storeName: 'Spice Hub', tableNumber: 'T-1', qrType: 'custom', status: 'active', createdAt: '' },
    { id: '2', qrCode: 'Xy98Zw76', storeId: null, qrType: 'pre_printed', status: 'unassigned', createdAt: '' },
  ];
  assert.equal(filterTableQrRecords(records, { qrType: 'pre_printed' }).length, 1);
  assert.equal(filterTableQrRecords(records, { status: 'active', search: 'spice' }).length, 1);
  assert.equal(filterTableQrRecords(records, { search: 'xy98' }).length, 1);
});
