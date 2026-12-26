import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildQrCsvContent,
  buildQrRedirectUrl,
  buildQrTargetStorePath,
  canModifyQrRecord,
  extractQrCodeFromScan,
  filterQrCodes,
  generateRandomQrCode,
  generateRandomQrRecords,
  isRandomAlphanumericQrCode,
  isValidQrShortCode,
  normalizeQrCode,
  QR_ALREADY_ACTIVE_ERROR,
  QR_CODE_ALPHABET,
} from './qrInventory';
import { isReservedSlug } from './commerce';

test('reserves /q route so store slugs cannot collide with QR redirects', () => {
  assert.equal(isReservedSlug('q'), true);
});

test('alphabet excludes ambiguous characters (0, O, o, l, 1, I)', () => {
  for (const banned of ['0', 'O', 'o', 'l', '1', 'I']) {
    assert.equal(QR_CODE_ALPHABET.includes(banned), false, `Alphabet must not include ${banned}`);
  }
  assert.equal(QR_CODE_ALPHABET.length, 56);
});

test('normalizes mixed-case QR codes without uppercasing and keeps legacy codes valid', () => {
  assert.equal(normalizeQrCode(' aB7k9mQ2 '), 'aB7k9mQ2');
  assert.equal(normalizeQrCode('xP4nR8vL'), 'xP4nR8vL');
  assert.equal(normalizeQrCode('SO-0042'), 'SO-0042');
  assert.equal(isValidQrShortCode('aB7k9mQ2'), true);
  assert.equal(isValidQrShortCode('SO-0001'), true);
  assert.equal(isValidQrShortCode('x'), false);
});

test('generateRandomQrCode produces 8-char mixed-case unambiguous codes', () => {
  for (let i = 0; i < 40; i += 1) {
    const code = generateRandomQrCode(8);
    assert.equal(code.length, 8);
    assert.equal(isRandomAlphanumericQrCode(code), true, `Invalid code: ${code}`);
    assert.equal(/[0Ool1I]/.test(code), false);
    assert.equal(code.includes('SO-'), false);
  }
});

test('generateRandomQrRecords guarantees uniqueness and skips colliding codes case-insensitively', () => {
  const sequence = ['aB7k9mQ2', 'ab7k9mq2', 'xP4nR8vL', 'dK3tY6wZ', 'mN5pQ8rT'];
  let idx = 0;
  const created = generateRandomQrRecords({
    existingCodes: ['aB7k9mQ2'],
    quantity: 3,
    batchName: 'Batch-Dec-2026',
    nowIso: '2026-12-25T00:00:00.000Z',
    codeGenerator: () => sequence[idx++],
  });
  assert.deepEqual(
    created.map((r) => r.code),
    ['xP4nR8vL', 'dK3tY6wZ', 'mN5pQ8rT']
  );
  assert.ok(created.every((r) => r.status === 'unassigned' && r.batchName === 'Batch-Dec-2026'));
});

test('extractQrCodeFromScan parses both mixed-case codes and full /q/:code URLs preserving case', () => {
  assert.equal(extractQrCodeFromScan('aB7k9mQ2'), 'aB7k9mQ2');
  assert.equal(extractQrCodeFromScan('xP4nR8vL'), 'xP4nR8vL');
  assert.equal(extractQrCodeFromScan('https://snaporder.ai.studio/q/dK3tY6wZ'), 'dK3tY6wZ');
  assert.equal(extractQrCodeFromScan('http://localhost:3000/q/aB7k9mQ2?ref=print'), 'aB7k9mQ2');
  assert.equal(extractQrCodeFromScan('SO-0019'), 'SO-0019');
  assert.equal(extractQrCodeFromScan('not valid!'), null);
});

test('builds canonical redirect URLs preserving mixed case and store target paths', () => {
  assert.equal(
    buildQrRedirectUrl('aB7k9mQ2', 'https://snaporder.ai.studio/'),
    'https://snaporder.ai.studio/q/aB7k9mQ2'
  );
  assert.equal(buildQrTargetStorePath('gupta-store'), '/gupta-store');
  assert.equal(buildQrTargetStorePath('spice-hub', 'Table 4'), '/spice-hub?table=Table%204');
});

test('buildQrCsvContent emits exact vendor columns and quotes safely', () => {
  const csv = buildQrCsvContent(
    [
      {
        id: '1',
        code: 'aB7k9mQ2',
        status: 'unassigned',
        batchName: 'Dec, 2026',
        createdAt: '2026-12-25T00:00:00.000Z',
      },
      {
        id: '2',
        code: 'xP4nR8vL',
        status: 'active',
        batchName: '=SUM(A1)',
        createdAt: '2026-12-25T00:00:00.000Z',
      },
    ],
    'https://snaporder.ai.studio'
  );
  const lines = csv.split('\n');
  assert.equal(lines[0], 'code,url,status,batch_name');
  assert.equal(lines[1], 'aB7k9mQ2,https://snaporder.ai.studio/q/aB7k9mQ2,unassigned,"Dec, 2026"');
  assert.equal(lines[2], "xP4nR8vL,https://snaporder.ai.studio/q/xP4nR8vL,active,'=SUM(A1)");
});

test('canModifyQrRecord blocks Resellers from editing active or blocked QR codes', () => {
  assert.equal(canModifyQrRecord({ status: 'unassigned' }, 'reseller').allowed, true);
  const activeReseller = canModifyQrRecord({ status: 'active' }, 'reseller');
  assert.equal(activeReseller.allowed, false);
  assert.equal(activeReseller.reason, QR_ALREADY_ACTIVE_ERROR);
  assert.equal(canModifyQrRecord({ status: 'blocked' }, 'reseller').allowed, false);

  assert.equal(canModifyQrRecord({ status: 'active' }, 'admin').allowed, true);
  assert.equal(canModifyQrRecord({ status: 'blocked' }, 'admin').allowed, true);
});

test('filterQrCodes filters by status, batch, and case-insensitive search query', () => {
  const items = [
    {
      id: '1',
      code: 'aB7k9mQ2',
      status: 'active' as const,
      batchName: 'Batch-A',
      storeName: 'Gupta Store',
      storeSlug: 'gupta-store',
      tableNumber: 'Table 2',
      createdAt: '2026-12-25T00:00:00.000Z',
    },
    {
      id: '2',
      code: 'xP4nR8vL',
      status: 'unassigned' as const,
      batchName: 'Batch-B',
      createdAt: '2026-12-25T00:00:00.000Z',
    },
  ];
  assert.equal(filterQrCodes(items, { status: 'active' }).length, 1);
  assert.equal(filterQrCodes(items, { batch: 'Batch-B' })[0].code, 'xP4nR8vL');
  assert.equal(filterQrCodes(items, { query: 'ab7k' })[0].code, 'aB7k9mQ2');
  assert.equal(filterQrCodes(items, { query: 'gupta' })[0].code, 'aB7k9mQ2');
  assert.equal(filterQrCodes(items, { query: 'table 2' })[0].code, 'aB7k9mQ2');
});

test('filterShopsForQrLink matches store name, slug, city, and owner email', async () => {
  const { filterShopsForQrLink } = await import('./qrInventory');
  const stores = [
    { id: '1', name: 'Gupta Kirana', slug: 'gupta-kirana', city: 'Patna', ownerEmail: 'gupta@example.com' },
    { id: '2', name: 'Spice Hub Cafe', slug: 'spice-hub', city: 'Pune', ownerEmail: 'spice@example.com' },
  ];
  assert.equal(filterShopsForQrLink(stores, '').length, 2);
  assert.equal(filterShopsForQrLink(stores, 'patna')[0].id, '1');
  assert.equal(filterShopsForQrLink(stores, 'spice-hub')[0].id, '2');
  assert.equal(filterShopsForQrLink(stores, 'gupta@')[0].id, '1');
  assert.equal(filterShopsForQrLink(stores, 'nonexistent').length, 0);
});

test('describeQrAssignment distinguishes Admin vs Reseller accurately', async () => {
  const { describeQrAssignment } = await import('./qrInventory');
  assert.equal(describeQrAssignment({ status: 'unassigned', assignedRole: 'admin' }), null);
  assert.equal(describeQrAssignment({ status: 'active', assignedRole: 'admin' }), 'Admin');
  assert.equal(describeQrAssignment({ status: 'active', assignedRole: 'reseller' }), 'Reseller');
  assert.equal(describeQrAssignment({ status: 'active', assignedByAgentId: 'agent-1' }), 'Reseller');
  assert.equal(describeQrAssignment({ status: 'active', assignedBy: 'admin-uuid' }), 'Admin');
});

