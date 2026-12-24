import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSetupGuideWhatsAppMessage,
  buildSetupGuideWhatsAppUrl,
  CHROME_KIOSK_FLAG,
  CHROME_TARGET_EXAMPLE,
  computeChecklistProgress,
  RESTAURANT_CHECKLIST_STEPS,
  RETAIL_CHECKLIST_STEPS,
  THERMAL_PRINTER_STEPS,
} from './setupGuide';

test('setup guide exposes expected step counts for all 3 categories', () => {
  assert.equal(RESTAURANT_CHECKLIST_STEPS.length, 8);
  assert.equal(RETAIL_CHECKLIST_STEPS.length, 6);
  assert.equal(THERMAL_PRINTER_STEPS.length, 5);
  assert.equal(CHROME_KIOSK_FLAG, '--kiosk-printing');
  assert.ok(CHROME_TARGET_EXAMPLE.endsWith(' --kiosk-printing'));
});

test('computeChecklistProgress calculates exact completed count and percentage', () => {
  const empty = computeChecklistProgress(RESTAURANT_CHECKLIST_STEPS, {});
  assert.equal(empty.completed, 0);
  assert.equal(empty.total, 8);
  assert.equal(empty.percent, 0);

  const half = computeChecklistProgress(RESTAURANT_CHECKLIST_STEPS, {
    'rest-1': true,
    'rest-2': true,
    'rest-3': true,
    'rest-4': true,
  });
  assert.equal(half.completed, 4);
  assert.equal(half.percent, 50);

  const retailAll = computeChecklistProgress(
    RETAIL_CHECKLIST_STEPS,
    Object.fromEntries(RETAIL_CHECKLIST_STEPS.map((s) => [s.id, true]))
  );
  assert.equal(retailAll.completed, 6);
  assert.equal(retailAll.percent, 100);
});

test('buildSetupGuideWhatsAppMessage includes shop slug, --kiosk-printing flag, and URL-safe wa.me link', () => {
  const printerMsg = buildSetupGuideWhatsAppMessage('printer', {
    shopName: 'Spice Hub',
    shopSlug: 'spice-hub',
    origin: 'https://snaporder.in',
  });
  assert.ok(printerMsg.includes('--kiosk-printing'));
  assert.ok(printerMsg.includes('https://snaporder.in/spice-hub/chef'));
  assert.ok(printerMsg.includes('Spice Hub'));

  const urlWithPhone = buildSetupGuideWhatsAppUrl('9876543210', 'printer', {
    shopSlug: 'spice-hub',
  });
  assert.ok(urlWithPhone.startsWith('https://wa.me/919876543210?text='));

  const urlNoPhone = buildSetupGuideWhatsAppUrl('', 'retail', { shopSlug: 'kirana-1' });
  assert.ok(urlNoPhone.startsWith('https://wa.me/?text='));

  const restMsg = buildSetupGuideWhatsAppMessage('restaurant', {
    shopSlug: 'spice-hub',
    origin: 'https://snaporder.in',
  });
  assert.ok(restMsg.includes('Call Waiter'));
  assert.ok(restMsg.includes('?table=1..N'));
});
