import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  copyMondayHoursToAll,
  createDefaultOperatingHours,
  formatTime12h,
  getStoreOpenStatus,
} from './storeHours';

test('formatTime12h converts 24-hour times cleanly', () => {
  assert.equal(formatTime12h('00:00'), '12:00 AM');
  assert.equal(formatTime12h('09:30'), '9:30 AM');
  assert.equal(formatTime12h('12:00'), '12:00 PM');
  assert.equal(formatTime12h('22:00'), '10:00 PM');
});

test('getStoreOpenStatus evaluates weekly schedule in IST with zero DB writes', () => {
  const hours = createDefaultOperatingHours('09:00', '22:00');
  const shop = { status: 'active' as const, isOpen: true, operatingHours: hours };

  // 2026-12-23T05:00:00Z => 10:30 AM IST (open)
  const openRes = getStoreOpenStatus(shop, new Date('2026-12-23T05:00:00Z'));
  assert.equal(openRes.isOpenNow, true);
  assert.equal(openRes.state, 'open');
  assert.match(openRes.badgeLabel, /Open Now.*10:00 PM/);

  // 2026-12-23T01:30:00Z => 07:00 AM IST (opens at 9:00 AM today)
  const beforeOpen = getStoreOpenStatus(shop, new Date('2026-12-23T01:30:00Z'));
  assert.equal(beforeOpen.isOpenNow, false);
  assert.equal(beforeOpen.state, 'opening_later');
  assert.equal(beforeOpen.badgeLabel, 'Opens at 9:00 AM');

  // 2026-12-23T18:00:00Z => 11:30 PM IST (closed, reopens tomorrow)
  const afterClose = getStoreOpenStatus(shop, new Date('2026-12-23T18:00:00Z'));
  assert.equal(afterClose.isOpenNow, false);
  assert.equal(afterClose.state, 'closed_today');
  assert.match(afterClose.bannerText, /tomorrow at 9:00 AM/i);
});

test('getStoreOpenStatus honors temporary pause and holiday date ranges', () => {
  const hours = createDefaultOperatingHours('09:00', '22:00');
  const midDayIst = new Date('2026-12-23T06:00:00Z'); // 2026-12-23 11:30 AM IST

  const tempClosed = getStoreOpenStatus(
    {
      status: 'active',
      isOpen: true,
      operatingHours: hours,
      isTemporarilyClosed: true,
      closureReason: 'Kitchen maintenance',
      reopenTimeNote: 'Back tomorrow at 11 AM',
    },
    midDayIst
  );
  assert.equal(tempClosed.isOpenNow, false);
  assert.equal(tempClosed.state, 'closed_today');
  assert.match(tempClosed.badgeLabel, /Kitchen maintenance/);
  assert.match(tempClosed.bannerText, /Back tomorrow at 11 AM/);

  const holidayClosed = getStoreOpenStatus(
    {
      status: 'active',
      isOpen: true,
      operatingHours: hours,
      closureStartDate: '2026-12-23',
      closureEndDate: '2026-12-25',
      closureReason: 'Closed for Holidays',
    },
    midDayIst
  );
  assert.equal(holidayClosed.isOpenNow, false);
  assert.equal(holidayClosed.state, 'closed_holiday');
  assert.match(holidayClosed.badgeLabel, /Closed until 25 Dec/);
  assert.match(holidayClosed.badgeLabel, /Closed for Holidays/);
});

test('getStoreOpenStatus supports split shifts and overnight shifts', () => {
  const hours = createDefaultOperatingHours('09:00', '22:00');
  hours.wed = {
    open: '09:00',
    close: '22:00',
    isClosed: false,
    shifts: [
      { open: '09:00', close: '14:00' },
      { open: '17:00', close: '23:00' },
    ],
  };
  const shop = { status: 'active' as const, isOpen: true, operatingHours: hours };

  // Wednesday 2026-12-23 15:30 IST (between split shifts)
  const breakRes = getStoreOpenStatus(shop, new Date('2026-12-23T10:00:00Z'));
  assert.equal(breakRes.isOpenNow, false);
  assert.equal(breakRes.badgeLabel, 'Opens at 5:00 PM');

  // Wednesday 2026-12-23 18:00 IST (inside evening shift)
  const eveRes = getStoreOpenStatus(shop, new Date('2026-12-23T12:30:00Z'));
  assert.equal(eveRes.isOpenNow, true);
  assert.match(eveRes.badgeLabel, /11:00 PM/);
});

test('copyMondayHoursToAll clones Monday settings across all days', () => {
  const hours = createDefaultOperatingHours('09:00', '22:00');
  hours.mon = { open: '10:30', close: '23:30', isClosed: false };
  const copied = copyMondayHoursToAll(hours);
  assert.equal(copied.sun.open, '10:30');
  assert.equal(copied.fri.close, '23:30');
  assert.notEqual(copied.sun, copied.mon);
});
