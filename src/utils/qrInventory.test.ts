import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildQrCsvContent,
  buildQrRedirectUrl,
  buildQrTargetStorePath,
  canModifyQrRecord,
  extractQrCodeFromScan,
  filterQrCodes,
  generateSequentialQrRecords,
  isValidQrShortCode,
  normalizeQrCode,
  normalizeQrPrefix,
  QR_ALREADY_ACTIVE_ERROR,
} from './qrInventory';
import { isReservedSlug } from './commerce';

test('reserves /q route so store slugs cannot collide with QR redirects', () => {
  assert.equal(isReservedSlug('q'), true);
});

test('normalizes QR prefixes and short codes cleanly', () => {
  assert.equal(normalizeQrPrefix('so!'), 'SO');
  assert.equal(normalizeQrPrefix('a'), 'SO');
  assert.equal(normalizeQrPrefix('standee-2026'), 'STANDEE2');
  assert.equal(normalizeQrCode(' so 0042 '), 'SO-0042');
  assert.equal(isValidQrShortCode('SO-0001'), true);
  assert.equal(isValidQrShortCode('x'), false);
});

test('extractQrCodeFromScan parses both bare codes and full /q/:code URLs', () => {
  assert.equal(extractQrCodeFromScan('SO-0019'), 'SO-0019');
  assert.equal(extractQrCodeFromScan('so-0007'), 'SO-0007');
  assert.equal(extractQrCodeFromScan('https://snaporder.ai.studio/q/SO-0102'), 'SO-0102');
  assert.equal(extractQrCodeFromScan('http://localhost:3000/q/bl-0005?ref=print'), 'BL-0005');
  assert.equal(extractQrCodeFromScan('not valid!'), null);
});

test('builds canonical redirect URLs and store target paths', () => {
  assert.equal(
    buildQrRedirectUrl('so-0001', 'https://snaporder.ai.studio/'),
    'https://snaporder.ai.studio/q/SO-0001'
  );
  assert.equal(buildQrTargetStorePath('gupta-store'), '/gupta-store');
  assert.equal(buildQrTargetStorePath('spice-hub', 'Table 4'), '/spice-hub?table=Table%204');
});

test('generateSequentialQrRecords skips existing codes and pads sequentially', () => {
  const created = generateSequentialQrRecords({
    existingCodes: ['SO-0001', 'SO-0003', 'BL-0010'],
    prefix: 'SO',
    quantity: 3,
    batchName: 'Batch-Dec-2026',
    nowIso: '2026-12-24T00:00:00.000Z',
  });
  assert.deepEqual(
    created.map((r) => r.code),
    ['SO-0004', 'SO-0005', 'SO-0006']
  );
  assert.ok(created.every((r) => r.status === 'unassigned' && r.batchName === 'Batch-Dec-2026'));
});

test('buildQrCsvContent emits exact vendor columns and quotes safely', () => {
  const csv = buildQrCsvContent(
    [
      {
        id: '1',
        code: 'SO-0001',
        status: 'unassigned',
        batchName: 'Dec, 2026',
        createdAt: '2026-12-24T00:00:00.000Z',
      },
      {
        id: '2',
        code: 'SO-0002',
        status: 'active',
        batchName: '=SUM(A1)',
        createdAt: '2026-12-24T00:00:00.000Z',
      },
    ],
    'https://snaporder.ai.studio'
  );
  const lines = csv.split('\n');
  assert.equal(lines[0], 'code,url,status,batch_name');
  assert.equal(lines[1], 'SO-0001,https://snaporder.ai.studio/q/SO-0001,unassigned,"Dec, 2026"');
  assert.equal(lines[2], "SO-0002,https://snaporder.ai.studio/q/SO-0002,active,'=SUM(A1)");
});

test('canModifyQrRecord blocks Resellers from editing active or blocked QR codes', () => {
  assert.equal(canModifyQrRecord({ status: 'unassigned' }, 'reseller').allowed, true);
  const activeReseller = canModifyQrRecord({ status: 'active' }, 'reseller');
  assert.equal(activeReseller.allowed, false);
  assert.equal(activeReseller.reason, QR_ALREADY_ACTIVE_ERROR);
  assert.equal(canModifyQrRecord({ status: 'blocked' }, 'reseller').allowed, false);

  // Admin can modify any status
  assert.equal(canModifyQrRecord({ status: 'active' }, 'admin').allowed, true);
  assert.equal(canModifyQrRecord({ status: 'blocked' }, 'admin').allowed, true);
});

test('filterQrCodes filters by status, batch, and search query', () => {
  const items = [
    {
      id: '1',
      code: 'SO-0001',
      status: 'active' as const,
      batchName: 'Batch-A',
      storeName: 'Gupta Store',
      storeSlug: 'gupta-store',
      tableNumber: 'Table 2',
      createdAt: '2026-12-24T00:00:00.000Z',
    },
    {
      id: '2',
      code: 'SO-0002',
      status: 'unassigned' as const,
      batchName: 'Batch-B',
      createdAt: '2026-12-24T00:00:00.000Z',
    },
  ];
  assert.equal(filterQrCodes(items, { status: 'active' }).length, 1);
  assert.equal(filterQrCodes(items, { batch: 'Batch-B' })[0].code, 'SO-0002');
  assert.equal(filterQrCodes(items, { query: 'gupta' })[0].code, 'SO-0001');
  assert.equal(filterQrCodes(items, { query: 'table 2' })[0].code, 'SO-0001');
});
