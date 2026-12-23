import type { DayKey, DayOperatingHours, OperatingHours, Shop } from '../types';

export const DAY_KEYS: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const DAY_LABELS: Record<DayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export const DAY_SHORT_LABELS: Record<DayKey, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

export function createDefaultOperatingHours(
  open = '09:00',
  close = '22:00'
): OperatingHours {
  return {
    mon: { open, close, isClosed: false },
    tue: { open, close, isClosed: false },
    wed: { open, close, isClosed: false },
    thu: { open, close, isClosed: false },
    fri: { open, close, isClosed: false },
    sat: { open, close, isClosed: false },
    sun: { open, close, isClosed: false },
  };
}

export const DEFAULT_OPERATING_HOURS: OperatingHours = createDefaultOperatingHours();

export function normalizeOperatingHours(raw?: Partial<OperatingHours> | null): OperatingHours {
  const base = createDefaultOperatingHours();
  if (!raw || typeof raw !== 'object') return base;
  for (const key of DAY_KEYS) {
    const entry = raw[key];
    if (!entry || typeof entry !== 'object') continue;
    base[key] = {
      open: typeof entry.open === 'string' && /^\d{2}:\d{2}$/.test(entry.open) ? entry.open : '09:00',
      close: typeof entry.close === 'string' && /^\d{2}:\d{2}$/.test(entry.close) ? entry.close : '22:00',
      isClosed: Boolean(entry.isClosed),
      shifts: Array.isArray(entry.shifts)
        ? entry.shifts.filter(
            (s) =>
              s &&
              typeof s.open === 'string' &&
              typeof s.close === 'string' &&
              /^\d{2}:\d{2}$/.test(s.open) &&
              /^\d{2}:\d{2}$/.test(s.close)
          )
        : undefined,
    };
  }
  return base;
}

export function copyMondayHoursToAll(hours: OperatingHours): OperatingHours {
  const mon: DayOperatingHours = hours.mon;
  const next = {} as OperatingHours;
  for (const key of DAY_KEYS) {
    next[key] = {
      open: mon.open,
      close: mon.close,
      isClosed: mon.isClosed,
      ...(mon.shifts ? { shifts: mon.shifts.map((s) => ({ ...s })) } : {}),
    };
  }
  return next;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(1439, Math.floor(h) * 60 + Math.floor(m)));
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const paddedMin = String(Math.floor(m)).padStart(2, '0');
  return `${hour12}:${paddedMin} ${period}`;
}

export interface IstDateParts {
  dayKey: DayKey;
  dateStr: string; // YYYY-MM-DD in IST
  minutesSinceMidnight: number;
}

const WEEKDAY_TO_KEY: Record<string, DayKey> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
};

/**
 * Computes current date/time parts in IST (Asia/Kolkata) on the client
 * so stores open and close automatically with zero DB writes.
 */
export function getIstDateParts(now: Date = new Date()): IstDateParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const lookup = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = lookup('year') || String(now.getUTCFullYear());
  const month = lookup('month') || '01';
  const day = lookup('day') || '01';
  const weekday = lookup('weekday') || 'Mon';
  let hour = Number(lookup('hour') || '0');
  if (hour === 24) hour = 0;
  const minute = Number(lookup('minute') || '0');

  return {
    dayKey: WEEKDAY_TO_KEY[weekday] || 'mon',
    dateStr: `${year}-${month}-${day}`,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDateShort(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  });
}

export type StoreOpenState =
  | 'open'
  | 'opening_later'
  | 'closed_today'
  | 'closed_holiday'
  | 'paused';

export interface StoreOpenStatus {
  isOpenNow: boolean;
  state: StoreOpenState;
  badgeLabel: string;
  shortLabel: string;
  bannerText: string;
  reopenNote?: string;
  reason?: string;
  badgeClasses: string;
  dotClass: string;
}

function findNextOpenLabel(hours: OperatingHours, todayKey: DayKey, todayMinutes: number): string {
  const todayIdx = DAY_KEYS.indexOf(todayKey);
  for (let offset = 0; offset < 7; offset++) {
    const key = DAY_KEYS[(todayIdx + offset) % 7];
    const cfg = hours[key];
    if (!cfg || cfg.isClosed) continue;
    const shifts =
      cfg.shifts && cfg.shifts.length > 0
        ? cfg.shifts
        : [{ open: cfg.open, close: cfg.close }];
    const sorted = [...shifts].sort(
      (a, b) => parseTimeToMinutes(a.open) - parseTimeToMinutes(b.open)
    );
    for (const s of sorted) {
      const start = parseTimeToMinutes(s.open);
      if (offset === 0) {
        if (start > todayMinutes) {
          return `today at ${formatTime12h(s.open)}`;
        }
      } else if (offset === 1) {
        return `tomorrow at ${formatTime12h(s.open)}`;
      } else {
        return `${DAY_SHORT_LABELS[key]} at ${formatTime12h(s.open)}`;
      }
    }
  }
  return '';
}

function isWithinShift(
  minutesNow: number,
  openStr: string,
  closeStr: string
): { active: boolean; closesAt: string } {
  const start = parseTimeToMinutes(openStr);
  const end = parseTimeToMinutes(closeStr);
  if (start === end) return { active: true, closesAt: closeStr };
  if (end > start) {
    return { active: minutesNow >= start && minutesNow < end, closesAt: closeStr };
  }
  // Overnight shift (e.g. 18:00 -> 02:00)
  return { active: minutesNow >= start || minutesNow < end, closesAt: closeStr };
}

export function getStoreOpenStatus(
  shop: Pick<
    Shop,
    | 'status'
    | 'isOpen'
    | 'operatingHours'
    | 'isTemporarilyClosed'
    | 'closureStartDate'
    | 'closureEndDate'
    | 'closureReason'
    | 'reopenTimeNote'
  >,
  now: Date = new Date()
): StoreOpenStatus {
  const reason = shop.closureReason?.trim() || undefined;
  const reopenTimeNote = shop.reopenTimeNote?.trim() || undefined;

  if (shop.status === 'paused') {
    return {
      isOpenNow: false,
      state: 'paused',
      badgeLabel: 'Paused',
      shortLabel: 'Paused',
      bannerText: 'This store is temporarily paused and not accepting orders right now.',
      reason,
      badgeClasses: 'bg-amber-50 border-amber-200 text-amber-800',
      dotClass: 'bg-amber-500',
    };
  }

  const ist = getIstDateParts(now);

  // Scheduled holiday / multi-day or tomorrow closure
  if (shop.closureStartDate && shop.closureEndDate) {
    if (ist.dateStr >= shop.closureStartDate && ist.dateStr <= shop.closureEndDate) {
      const endLabel = formatDateShort(shop.closureEndDate);
      const isSingleDay = shop.closureStartDate === shop.closureEndDate;
      const baseLabel = isSingleDay ? `Closed Today` : `Closed until ${endLabel}`;
      const reopenDate = formatDateShort(addDaysToDateStr(shop.closureEndDate, 1));
      const reopenText = reopenTimeNote || `Reopens on ${reopenDate}`;
      return {
        isOpenNow: false,
        state: 'closed_holiday',
        badgeLabel: reason ? `${baseLabel} — ${reason}` : baseLabel,
        shortLabel: baseLabel,
        bannerText: reason
          ? `Store is currently closed (${reason}). ${reopenText}.`
          : `Store is currently closed. ${reopenText}.`,
        reopenNote: reopenText,
        reason,
        badgeClasses: 'bg-red-50 border-red-200 text-red-700',
        dotClass: 'bg-red-500',
      };
    }
  }

  // Instant 1-tap "Today Closed / Pause Orders" toggle
  if (shop.isTemporarilyClosed) {
    const reopenText = reopenTimeNote || 'Back soon';
    return {
      isOpenNow: false,
      state: 'closed_today',
      badgeLabel: reason ? `Closed Today — ${reason}` : 'Closed Today',
      shortLabel: 'Closed Today',
      bannerText: reason
        ? `Store is closed today (${reason}). ${reopenText}.`
        : `Store is temporarily closed today. ${reopenText}.`,
      reopenNote: reopenText,
      reason,
      badgeClasses: 'bg-red-50 border-red-200 text-red-700',
      dotClass: 'bg-red-500',
    };
  }

  // Legacy stores without operatingHours configured fall back to boolean isOpen
  if (!shop.operatingHours) {
    if (shop.isOpen) {
      return {
        isOpenNow: true,
        state: 'open',
        badgeLabel: 'Open Now',
        shortLabel: 'Open Now',
        bannerText: 'Accepting orders now',
        badgeClasses: 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]',
        dotClass: 'bg-[#0C831F]',
      };
    }
    return {
      isOpenNow: false,
      state: 'closed_today',
      badgeLabel: 'Closed',
      shortLabel: 'Closed',
      bannerText: reason
        ? `Store is currently closed (${reason}).`
        : 'Store is currently closed. You can browse items and order when it reopens.',
      reason,
      badgeClasses: 'bg-red-50 border-red-200 text-red-700',
      dotClass: 'bg-red-500',
    };
  }

  const hours = normalizeOperatingHours(shop.operatingHours);
  const todayCfg = hours[ist.dayKey];
  const shifts =
    todayCfg && !todayCfg.isClosed
      ? todayCfg.shifts && todayCfg.shifts.length > 0
        ? todayCfg.shifts
        : [{ open: todayCfg.open, close: todayCfg.close }]
      : [];

  for (const s of shifts) {
    const check = isWithinShift(ist.minutesSinceMidnight, s.open, s.close);
    if (check.active) {
      const closeLabel = formatTime12h(check.closesAt);
      return {
        isOpenNow: true,
        state: 'open',
        badgeLabel: `Open Now · Closes at ${closeLabel}`,
        shortLabel: `Open · until ${closeLabel}`,
        bannerText: `Open now · Closes at ${closeLabel}`,
        badgeClasses: 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]',
        dotClass: 'bg-[#0C831F]',
      };
    }
  }

  // Also check yesterday's overnight shift
  const yesterdayIdx = (DAY_KEYS.indexOf(ist.dayKey) + 6) % 7;
  const yCfg = hours[DAY_KEYS[yesterdayIdx]];
  if (yCfg && !yCfg.isClosed) {
    const yShifts =
      yCfg.shifts && yCfg.shifts.length > 0
        ? yCfg.shifts
        : [{ open: yCfg.open, close: yCfg.close }];
    for (const s of yShifts) {
      const start = parseTimeToMinutes(s.open);
      const end = parseTimeToMinutes(s.close);
      if (end < start && ist.minutesSinceMidnight < end) {
        const closeLabel = formatTime12h(s.close);
        return {
          isOpenNow: true,
          state: 'open',
          badgeLabel: `Open Now · Closes at ${closeLabel}`,
          shortLabel: `Open · until ${closeLabel}`,
          bannerText: `Open now · Closes at ${closeLabel}`,
          badgeClasses: 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]',
          dotClass: 'bg-[#0C831F]',
        };
      }
    }
  }

  const nextOpenLabel = findNextOpenLabel(hours, ist.dayKey, ist.minutesSinceMidnight);
  const opensToday = nextOpenLabel.startsWith('today at ');
  if (opensToday) {
    const timePart = nextOpenLabel.replace('today at ', '');
    return {
      isOpenNow: false,
      state: 'opening_later',
      badgeLabel: `Opens at ${timePart}`,
      shortLabel: `Opens ${timePart}`,
      bannerText: `Store is currently closed. Reopens today at ${timePart}.`,
      reopenNote: `Today at ${timePart}`,
      badgeClasses: 'bg-amber-50 border-amber-200 text-amber-800',
      dotClass: 'bg-amber-500',
    };
  }

  const reopenText = reopenTimeNote || (nextOpenLabel ? `Reopens ${nextOpenLabel}` : 'Closed today');
  return {
    isOpenNow: false,
    state: 'closed_today',
    badgeLabel: nextOpenLabel ? `Closed · ${reopenText}` : 'Closed Today',
    shortLabel: 'Closed Today',
    bannerText: `Store is currently closed. ${reopenText}.`,
    reopenNote: reopenText,
    reason,
    badgeClasses: 'bg-red-50 border-red-200 text-red-700',
    dotClass: 'bg-red-500',
  };
}
